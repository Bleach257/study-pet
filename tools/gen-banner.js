/* Generate the repo social-preview banner (1280x640, palette PNG, < 1MB).
 * Reuses the pet sprite data from js/sprites.js and the same hand-rolled PNG
 * encoder as tools/gen-icons.js. Usage: node tools/gen-banner.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

/* --- load sprite data (same shim as gen-icons) --- */
global.window = {};
const spritesSrc = fs.readFileSync(path.join(__dirname, "..", "js", "sprites.js"), "utf8");
new Function(spritesSrc)();
const { SPRITES } = global.window.Sprites;

/* --- PNG encoder (palette-based, tiny files) --- */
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

/* --- 5x7 pixel font (A-Z, 0-9, a few symbols) --- */
const FONT = {
  "A": ["01110","10001","10001","11111","10001","10001","10001"],
  "B": ["11110","10001","10001","11110","10001","10001","11110"],
  "C": ["01110","10001","10000","10000","10000","10001","01110"],
  "D": ["11100","10010","10001","10001","10001","10010","11100"],
  "E": ["11111","10000","10000","11110","10000","10000","11111"],
  "F": ["11111","10000","10000","11110","10000","10000","10000"],
  "G": ["01110","10001","10000","10111","10001","10001","01110"],
  "H": ["10001","10001","10001","11111","10001","10001","10001"],
  "I": ["01110","00100","00100","00100","00100","00100","01110"],
  "J": ["00111","00010","00010","00010","00010","10010","01100"],
  "K": ["10001","10010","10100","11000","10100","10010","10001"],
  "L": ["10000","10000","10000","10000","10000","10000","11111"],
  "M": ["10001","11011","10101","10101","10001","10001","10001"],
  "N": ["10001","11001","10101","10011","10001","10001","10001"],
  "O": ["01110","10001","10001","10001","10001","10001","01110"],
  "P": ["11110","10001","10001","11110","10000","10000","10000"],
  "Q": ["01110","10001","10001","10001","10101","10010","01101"],
  "R": ["11110","10001","10001","11110","10100","10010","10001"],
  "S": ["01111","10000","10000","01110","00001","00001","11110"],
  "T": ["11111","00100","00100","00100","00100","00100","00100"],
  "U": ["10001","10001","10001","10001","10001","10001","01110"],
  "V": ["10001","10001","10001","10001","10001","01010","00100"],
  "W": ["10001","10001","10001","10101","10101","11011","10001"],
  "X": ["10001","10001","01010","00100","01010","10001","10001"],
  "Y": ["10001","10001","01010","00100","00100","00100","00100"],
  "Z": ["11111","00001","00010","00100","01000","10000","11111"],
  "0": ["01110","10001","10011","10101","11001","10001","01110"],
  "1": ["00100","01100","00100","00100","00100","00100","01110"],
  "2": ["01110","10001","00001","00010","00100","01000","11111"],
  "3": ["11110","00001","00001","01110","00001","00001","11110"],
  "4": ["00010","00110","01010","10010","11111","00010","00010"],
  "5": ["11111","10000","11110","00001","00001","10001","01110"],
  "6": ["01110","10000","11110","10001","10001","10001","01110"],
  "7": ["11111","00001","00010","00100","01000","01000","01000"],
  "8": ["01110","10001","10001","01110","10001","10001","01110"],
  "9": ["01110","10001","10001","01111","00001","00001","01110"],
  "!": ["00100","00100","00100","00100","00100","00000","00100"],
  "·": ["00000","00000","00000","00100","00000","00000","00000"],
  "-": ["00000","00000","00000","11111","00000","00000","00000"],
  ":": ["00000","00100","00000","00000","00000","00100","00000"],
  " ": ["00000","00000","00000","00000","00000","00000","00000"],
};

/* --- canvas: RGB palette + pixel index map --- */
const W = 1280, H = 640;
const palette = [];            // [r,g,b]
const palIndex = new Map();
function pal(rgb) {
  const key = rgb.join(",");
  if (!palIndex.has(key)) { palIndex.set(key, palette.length); palette.push(rgb); }
  return palIndex.get(key);
}

const C = {
  bg:      pal([30, 30, 46]),    // #1e1e2e
  bgSoft:  pal([42, 42, 60]),    // #2a2a3c
  panel:   pal([49, 49, 74]),    // #31314a
  line:    pal([86, 86, 119]),   // #565677
  grid:    pal([61, 61, 92]),    // #3d3d5c
  text:    pal([232, 232, 240]), // #e8e8f0
  dim:     pal([154, 154, 181]), // #9a9ab5
  accent:  pal([255, 209, 102]), // #ffd166
  green:   pal([107, 203, 119]), // #6bcb77
  red:     pal([255, 107, 107]), // #ff6b6b
  yellow:  pal([249, 199, 79]),  // #f9c74f
  chart:   pal([78, 168, 222]),  // #4ea8de
  sky:     pal([26, 26, 40]),    // scene backdrop
};

const px = new Uint8Array(W * H);
function fill(x0, y0, w, h, ci) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      px[y * W + x] = ci;
    }
  }
}

/* --- helpers --- */
function hexToRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

/* draw a sprite grid (rows of chars, own palette) with transparency over ours */
function drawSprite(rows, spritePal, x0, y0, scale) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === ".") continue;
      if (ch === "d") { fill(x0 + c * scale, y0 + r * scale, scale, scale, pal([15, 15, 24])); continue; }
      const color = hexToRgb(spritePal[ch]);
      if (!color) continue;
      const ci = pal(color);
      fill(x0 + c * scale, y0 + r * scale, scale, scale, ci);
    }
  }
}

/* draw text with the 5x7 font, scale = pixel size; returns width */
function drawText(str, x0, y0, scale, ci) {
  let x = x0;
  for (const ch of str.toUpperCase()) {
    const glyph = FONT[ch];
    if (glyph) {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 5; c++) {
          if (glyph[r][c] === "1") fill(x + c * scale, y0 + r * scale, scale, scale, ci);
        }
      }
    }
    x += 6 * scale;   // 5 wide + 1 spacing
  }
  return x - x0 - scale;
}
function textWidth(str, scale) {
  return str.length * 6 * scale - scale;
}

/* --- background: subtle checker + dotted sky --- */
fill(0, 0, W, H, C.bg);
for (let y = 0; y < H; y += 40) {
  for (let x = 0; x < W; x += 40) {
    if (((x / 40) + (y / 40)) % 2 === 0) fill(x, y, 40, 40, C.bgSoft);
  }
}

/* --- right side: a mini "app scene" --- */
const sceneX = 760, sceneY = 80, sceneW = 440, sceneH = 480;
// scene panel
fill(sceneX - 8, sceneY - 8, sceneW + 16, sceneH + 16, C.panel);
fill(sceneX - 8, sceneY - 8, sceneW + 16, 4, C.line);
fill(sceneX - 8, sceneY + sceneH + 4, sceneW + 16, 4, C.line);
fill(sceneX - 8, sceneY - 8, 4, sceneH + 16, C.line);
fill(sceneX + sceneW + 4, sceneY - 8, 4, sceneH + 16, C.line);
// inner backdrop
fill(sceneX, sceneY, sceneW, sceneH, C.sky);

/* stars */
const starPos = [[40, 30], [120, 70], [200, 20], [300, 60], [380, 30], [90, 120], [350, 110], [250, 100], [30, 200], [410, 180]];
for (const [sx, sy] of starPos) fill(sceneX + sx, sceneY + sy, 4, 4, C.dim);

/* fullness bar above the pet */
const barX = sceneX + 40, barY = sceneY + 40, barW = sceneW - 80, barH = 24;
fill(barX - 4, barY - 4, barW + 8, barH + 8, C.panel);
fill(barX, barY, barW, barH, C.bg);
// 78% fill: green blocks with 2px gaps (pixel style)
const fillW = Math.floor(barW * 0.78);
for (let bx = 0; bx + 10 <= fillW; bx += 12) {
  fill(barX + bx, barY, 10, barH, C.green);
}

/* ground line */
fill(sceneX, sceneY + sceneH - 24, sceneW, 24, C.panel);
for (let gx = 0; gx < sceneW; gx += 12) fill(sceneX + gx, sceneY + sceneH - 24, 6, 24, C.bgSoft);

/* the star of the show: Mimi the cat, happy, big */
const cat = SPRITES.cat;
const catGrid = cat.rows.slice();
const patch = cat.patches.happy;
for (const r of Object.keys(patch)) catGrid[+r] = patch[r];
const catScale = 16;
const catW = 16 * catScale;
drawSprite(catGrid, cat.palette, sceneX + (sceneW - catW) / 2, sceneY + sceneH - 24 - 16 * catScale, catScale);

/* friends: dog + hamster + dino peeking at the bottom corners, small */
const small = (key, x, y, scale) => {
  const p = SPRITES[key];
  drawSprite(p.rows, p.palette, x, y, scale);
};
small("dog", sceneX + 20, sceneY + sceneH - 24 - 8 * 8, 8);
small("hamster", sceneX + sceneW - 20 - 8 * 8, sceneY + sceneH - 24 - 8 * 8, 8);
small("dino", sceneX + sceneW / 2 - 4 * 8, sceneY + 96, 8);

/* floating pixel food (little fish bones + hearts) */
function heart(x0, y0, s, ci) {
  fill(x0, y0, s, s, ci); fill(x0 + 2 * s, y0, s, s, ci);
  fill(x0, y0 + s, 3 * s, s, ci);
  fill(x0 + s, y0 + 2 * s, s, s, ci);
}
heart(sceneX + 60, sceneY + 200, 4, C.red);
heart(sceneX + sceneW - 90, sceneY + 160, 3, C.red);
heart(sceneX + sceneW - 60, sceneY + 240, 4, C.red);

/* mini line chart rising, on the scene floor */
const chartX = sceneX + 40, chartBase = sceneY + sceneH - 40;
const pts = [[0, 0], [70, -30], [140, -18], [210, -56], [280, -44], [350, -84]];
for (let i = 0; i < pts.length - 1; i++) {
  const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
  // stepped pixel line
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) / 4;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    fill(chartX + x1 + Math.round((x2 - x1) * t), chartBase + y1 + Math.round((y2 - y1) * t), 4, 4, C.chart);
  }
  // dot markers
}
for (const [dx, dy] of pts) fill(chartX + dx, chartBase + dy, 4, 4, C.chart);
// baseline
fill(chartX - 10, chartBase + 4, 380, 4, C.grid);

/* --- left side: title text --- */
const title = "STUDYPET";
const titleScale = 24;
const titleW = textWidth(title, titleScale);
const titleX = 100, titleY = 150;
// shadow + main
drawText(title, titleX + 8, titleY + 8, titleScale, C.bg);
drawText(title, titleX, titleY, titleScale, C.accent);

/* tagline */
const tag1 = "FEED YOUR PET BY STUDYING";
drawText(tag1, titleX, titleY + titleScale * 7 + 40, 6, C.text);
const tag2 = "SKIP A DAY - IT GOES HUNGRY";
drawText(tag2, titleX, titleY + titleScale * 7 + 40 + 70, 6, C.dim);

/* feature pills row */
const pills = [
  { icon: null, label: "TIMER", color: C.green },
  { icon: null, label: "TASKS", color: C.yellow },
  { icon: null, label: "REMINDERS", color: C.red },
  { icon: null, label: "STATS", color: C.chart },
];
let pillX = titleX;
const pillY = titleY + titleScale * 7 + 200;
for (const p of pills) {
  const w = textWidth(p.label, 5) + 40;
  // pill box
  fill(pillX, pillY, w, 44, C.panel);
  fill(pillX, pillY, w, 4, C.line);
  fill(pillX, pillY + 40, w, 4, C.line);
  fill(pillX, pillY, 4, 44, C.line);
  fill(pillX + w - 4, pillY, 4, 44, C.line);
  // color dot
  fill(pillX + 16, pillY + 18, 10, 10, p.color);
  drawText(p.label, pillX + 36, pillY + 13, 5, C.text);
  pillX += w + 16;
}

/* url at the bottom */
const url = "BLEACH257.GITHUB.IO/STUDY-PET";
drawText(url, titleX, H - 90, 5, C.dim);

/* --- encode palette PNG --- */
const bitDepth = 8;   // index per pixel
const raw = Buffer.alloc(H * (1 + W));
for (let y = 0; y < H; y++) {
  raw[y * (W + 1)] = 0;   // filter: none
  for (let x = 0; x < W; x++) raw[y * (W + 1) + 1 + x] = px[y * W + x];
}
const plte = Buffer.concat(palette.map(c => Buffer.from(c)));
const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = bitDepth;
ihdr[9] = 3;   // color type: palette
const idat = zlib.deflateSync(raw, { level: 9 });
const png = Buffer.concat([
  sig,
  chunk("IHDR", ihdr),
  chunk("PLTE", plte),
  chunk("IDAT", idat),
  chunk("IEND", Buffer.alloc(0)),
]);
const out = path.join(__dirname, "..", "assets", "banner.png");
fs.writeFileSync(out, png);
console.log(`wrote ${out} — ${png.length} bytes (${(png.length / 1024).toFixed(1)} KB), palette ${palette.length} colors`);
