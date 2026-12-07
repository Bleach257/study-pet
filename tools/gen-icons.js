/* Generate PWA icons: render the 16x16 pixel cat to PNG in pure Node (no canvas library)
 * PNG hand-encoded: IHDR + IDAT(zlib) + IEND, zlib from Node builtins.
 * Usage: node tools/gen-icons.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

/* --- load the data from sprites.js (it attaches to window in the browser; shim it here)--- */
global.window = {};
const spritesSrc = fs.readFileSync(path.join(__dirname, "..", "js", "sprites.js"), "utf8");
// evaluate via Function (content is this repo's own source file)
new Function(spritesSrc)();
const { SPRITES } = global.window.Sprites;

function crc32(buf) {
  let c, table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

function hexToRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

/* render a pet into a size x size RGBA grid, centered and scaled */
function renderPet(petKey, state, size) {
  const pet = SPRITES[petKey];
  const rows = pet.rows.slice();
  const patch = state && pet.patches[state];
  if (patch) for (const r of Object.keys(patch)) rows[+r] = patch[r];

  const px = Math.floor(size / 16);
  const off = Math.floor((size - px * 16) / 2);
  const grid = new Uint8Array(size * size * 4);
  // fill the background with the theme color
  const bg = hexToRgb("#1e1e2e");
  for (let i = 0; i < size * size; i++) {
    grid[i * 4] = bg[0]; grid[i * 4 + 1] = bg[1]; grid[i * 4 + 2] = bg[2]; grid[i * 4 + 3] = 255;
  }
  for (let y = 0; y < 16; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      let color = null;
      let alpha = 255;
      if (ch === ".") continue;
      if (ch === "d") { color = [0, 0, 0]; alpha = 90; }
      else color = hexToRgb(pet.palette[ch]);
      if (!color) continue;
      for (let dy = 0; dy < px; dy++) {
        for (let dx = 0; dx < px; dx++) {
          const gx = off + x * px + dx;
          const gy = off + y * px + dy;
          if (gx < 0 || gy < 0 || gx >= size || gy >= size) continue;
          const idx = (gy * size + gx) * 4;
          grid[idx] = color[0]; grid[idx + 1] = color[1]; grid[idx + 2] = color[2]; grid[idx + 3] = alpha;
        }
      }
    }
  }
  return grid;
}

function writePNG(file, grid, size) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 6;   // color type RGBA
  // raw pixels: each row prefixed with filter byte 0
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    Buffer.from(grid.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const png = Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
  fs.writeFileSync(file, png);
  console.log("wrote", file, png.length, "bytes");
}

/* maskable icon: keep a safe margin (pet occupies only the middle ~80%) */
function renderMaskable(petKey, size) {
  const inner = Math.floor(size * 0.8 / 16) * 16;
  const grid = new Uint8Array(size * size * 4);
  const bg = hexToRgb("#1e1e2e");
  for (let i = 0; i < size * size; i++) {
    grid[i * 4] = bg[0]; grid[i * 4 + 1] = bg[1]; grid[i * 4 + 2] = bg[2]; grid[i * 4 + 3] = 255;
  }
  const px = inner / 16;
  const off = Math.floor((size - inner) / 2);
  const pet = SPRITES[petKey];
  const rows = pet.rows;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const ch = rows[y][x];
      if (ch === ".") continue;
      const color = ch === "d" ? [0, 0, 0] : hexToRgb(pet.palette[ch]);
      if (!color) continue;
      const alpha = ch === "d" ? 90 : 255;
      for (let dy = 0; dy < px; dy++) {
        for (let dx = 0; dx < px; dx++) {
          const idx = ((off + y * px + dy) * size + (off + x * px + dx)) * 4;
          grid[idx] = color[0]; grid[idx + 1] = color[1]; grid[idx + 2] = color[2]; grid[idx + 3] = alpha;
        }
      }
    }
  }
  return grid;
}

const outDir = path.join(__dirname, "..", "assets", "icons");
fs.mkdirSync(outDir, { recursive: true });

writePNG(path.join(outDir, "icon-192.png"), renderPet("cat", "happy", 192), 192);
writePNG(path.join(outDir, "icon-512.png"), renderPet("cat", "happy", 512), 512);
writePNG(path.join(outDir, "icon-512-maskable.png"), renderMaskable("cat", 512), 512);
console.log("done");
