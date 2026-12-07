/* Generate the repo banner (1920x1080, palette PNG, < 1MB).
 * Layout plan (all coordinates below are computed, not eyeballed):
 *   - Left column  (x  120..1000): title, taglines, feature pills, URL
 *   - Right column (x 1080..1840): app scene panel
 * Usage: node tools/gen-banner.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

/* --- load sprite data --- */
global.window = {};
const spritesSrc = fs.readFileSync(path.join(__dirname, "..", "js", "sprites.js"), "utf8");
new Function(spritesSrc)();
const { SPRITES } = global.window.Sprites;

/* --- PNG encoder (palette) --- */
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

/* --- 5x7 pixel font --- */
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
  ",": ["00000","00000","00000","00000","00100","00100","01000"],
  "-": ["00000","00000","00000","11111","00000","00000","00000"],
  ":": ["00000","00100","00000","00000","00000","00100","00000"],
  "/": ["00001","00010","00010","00100","01000","01000","10000"],
  ".": ["00000","00000","00000","00000","00000","00000","00100"],
  " ": ["00000","00000","00000","00000","00000","00000","00000"],
};

/* --- canvas --- */
const W = 1920, H = 1080;
const palette = [];
const palIndex = new Map();
function pal(rgb) {
  const key = rgb.join(",");
  if (!palIndex.has(key)) { palIndex.set(key, palette.length); palette.push(rgb); }
  return palIndex.get(key);
}
const C = {
  bg:      pal([30, 30, 46]),
  bgSoft:  pal([42, 42, 60]),
  panel:   pal([49, 49, 74]),
  line:    pal([86, 86, 119]),
  grid:    pal([61, 61, 92]),
  text:    pal([232, 232, 240]),
  dim:     pal([154, 154, 181]),
  accent:  pal([255, 209, 102]),
  green:   pal([107, 203, 119]),
  red:     pal([255, 107, 107]),
  yellow:  pal([249, 199, 79]),
  chart:   pal([78, 168, 222]),
  sky:     pal([26, 26, 40]),
  shadow:  pal([15, 15, 24]),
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

/* --- text --- */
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
    x += 6 * scale;
  }
}
function textWidth(str, scale) { return str.length * 6 * scale - scale; }

/* --- sprites --- */
function heart(x0, y0, s, ci) {
  fill(x0, y0, s, s, ci); fill(x0 + 2 * s, y0, s, s, ci);
  fill(x0, y0 + s, 3 * s, s, ci);
  fill(x0 + s, y0 + 2 * s, s, s, ci);
}
function hexToRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function drawSprite(rows, spritePal, x0, y0, scale) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === ".") continue;
      if (ch === "d") { fill(x0 + c * scale, y0 + r * scale, scale, scale, C.shadow); continue; }
      const color = hexToRgb(spritePal[ch]);
      if (!color) continue;
      fill(x0 + c * scale, y0 + r * scale, scale, scale, pal(color));
    }
  }
}

/* --- collisions self-check: report any left-column overflow --- */
const problems = [];
function checkFits(label, x0, w, limit) {
  if (x0 + w > limit) problems.push(`${label}: ends at ${x0 + w} > ${limit}`);
}

/* ================= layout ================= */

/* background checker */
fill(0, 0, W, H, C.bg);
for (let y = 0; y < H; y += 60) {
  for (let x = 0; x < W; x += 60) {
    if (((x / 60) + (y / 60)) % 2 === 0) fill(x, y, 60, 60, C.bgSoft);
  }
}

/* ---------- RIGHT: app scene (x 1080..1840, y 140..940) ---------- */
const sceneX = 1080, sceneY = 140, sceneW = 760, sceneH = 800;
// panel frame (8px border)
fill(sceneX - 12, sceneY - 12, sceneW + 24, sceneH + 24, C.panel);
fill(sceneX - 12, sceneY - 12, sceneW + 24, 8, C.line);
fill(sceneX - 12, sceneY + sceneH + 4, sceneW + 24, 8, C.line);
fill(sceneX - 12, sceneY - 12, 8, sceneH + 24, C.line);
fill(sceneX + sceneW + 4, sceneY - 12, 8, sceneH + 24, C.line);
fill(sceneX, sceneY, sceneW, sceneH, C.sky);

// stars
for (const [sx, sy] of [[60, 40], [180, 90], [300, 30], [480, 70], [620, 40], [140, 180], [560, 160], [400, 120], [50, 300], [700, 280]]) {
  fill(sceneX + sx, sceneY + sy, 6, 6, C.dim);
}

// fullness bar (top of scene)
const barX = sceneX + 60, barY = sceneY + 60, barW = sceneW - 120, barH = 32;
fill(barX - 6, barY - 6, barW + 12, barH + 12, C.panel);
fill(barX, barY, barW, barH, C.bg);
const fillW = Math.floor(barW * 0.78);
for (let bx = 0; bx + 14 <= fillW; bx += 16) fill(barX + bx, barY, 14, barH, C.green);
// heart indicators at right end of the track
heart(barX + barW - 40, barY - 2, 4, C.red);

// mini line chart (upper middle of scene, rising left->right)
const chartX = sceneX + 80, chartBase = sceneY + 320;
const pts = [[0, 0], [110, -40], [220, -24], [330, -72], [440, -56], [560, -110]];
for (let i = 0; i < pts.length - 1; i++) {
  const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) / 6;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    fill(chartX + x1 + Math.round((x2 - x1) * t), chartBase + y1 + Math.round((y2 - y1) * t), 6, 6, C.chart);
  }
}
for (const [dx, dy] of pts) fill(chartX + dx, chartBase + dy, 6, 6, C.chart);
fill(chartX - 16, chartBase + 12, 620, 6, C.grid);

// ground
const groundY = sceneY + sceneH - 100;
fill(sceneX, groundY, sceneW, 100, C.panel);
for (let gx = 0; gx < sceneW; gx += 18) fill(sceneX + gx, groundY, 9, 100, C.bgSoft);

// star of the show: Mimi the happy cat, big (16px sprite x 22 = 352px)
const cat = SPRITES.cat;
const catGrid = cat.rows.slice();
const catPatch = cat.patches.happy;
for (const r of Object.keys(catPatch)) catGrid[+r] = catPatch[r];
const catScale = 22;
drawSprite(catGrid, cat.palette, sceneX + (sceneW - 16 * catScale) / 2, groundY - 16 * catScale, catScale);

// friends: dog left, hamster right (8px sprite x 10 = 80px)
drawSprite(SPRITES.dog.rows, SPRITES.dog.palette, sceneX + 70, groundY - 80, 10);
drawSprite(SPRITES.hamster.rows, SPRITES.hamster.palette, sceneX + sceneW - 70 - 80, groundY - 80, 10);

// dino floating (asleep in the sky)
drawSprite(SPRITES.dino.rows, SPRITES.dino.palette, sceneX + sceneW - 220, sceneY + 380, 9);

// floating hearts
heart(sceneX + 120, sceneY + 240, 5, C.red);
heart(sceneX + sceneW - 150, sceneY + 200, 4, C.red);
heart(sceneX + sceneW - 100, sceneY + 480, 5, C.red);

/* ---------- LEFT: text (x 120..1000) ---------- */
const LEFT_X = 120;
const LEFT_LIMIT = sceneX - 60;   // 1020

// title: STUDYPET — 8 chars, scale 30 => 8*6*30-30 = 1410 too wide; scale 16 => 758. fits.
let titleScale = 16;
let titleW = textWidth("STUDYPET", titleScale);
checkFits("title", LEFT_X, titleW, LEFT_LIMIT);
const titleY = 200;
drawText("STUDYPET", LEFT_X + 6, titleY + 6, titleScale, C.shadow);
drawText("STUDYPET", LEFT_X, titleY, titleScale, C.accent);

// tagline 1: FEED YOUR PET BY STUDYING (27 chars)
const tag1 = "FEED YOUR PET BY STUDYING";
const tag1Scale = 5;
checkFits("tagline1", LEFT_X, textWidth(tag1, tag1Scale), LEFT_LIMIT);
drawText(tag1, LEFT_X, titleY + titleScale * 7 + 60, tag1Scale, C.text);

// tagline 2: SKIP A DAY - IT GOES HUNGRY
const tag2 = "SKIP A DAY, IT GOES HUNGRY";
const tag2Scale = 5;
checkFits("tagline2", LEFT_X, textWidth(tag2, tag2Scale), LEFT_LIMIT);
drawText(tag2, LEFT_X, titleY + titleScale * 7 + 60 + 90, tag2Scale, C.dim);

// feature pills: two rows of two (each pill max ~420 wide at scale 5)
const pills = [
  { label: "STUDY TIMER", color: C.green },
  { label: "TASK BOARD", color: C.yellow },
  { label: "REMINDERS", color: C.red },
  { label: "STATS", color: C.chart },
];
const pillRowY = [titleY + titleScale * 7 + 250, titleY + titleScale * 7 + 340];
const pillH = 60, pillPad = 24, pillGap = 24;
pills.forEach((p, i) => {
  const row = Math.floor(i / 2), col = i % 2;
  const w = textWidth(p.label, 5) + pillPad * 2 + 24;
  const x0 = LEFT_X + col * (420 + pillGap);
  const y0 = pillRowY[row];
  checkFits(`pill[${i}]`, x0, w, LEFT_LIMIT);
  fill(x0, y0, w, pillH, C.panel);
  fill(x0, y0, w, 6, C.line);
  fill(x0, y0 + pillH - 6, w, 6, C.line);
  fill(x0, y0, 6, pillH, C.line);
  fill(x0 + w - 6, y0, 6, pillH, C.line);
  fill(x0 + pillPad, y0 + 24, 14, 14, p.color);
  drawText(p.label, x0 + pillPad + 32, y0 + 18, 5, C.text);
});

// URL at the bottom
const url = "BLEACH257.GITHUB.IO/STUDY-PET";
checkFits("url", LEFT_X, textWidth(url, 5), LEFT_LIMIT);
drawText(url, LEFT_X, H - 120, 5, C.dim);

/* --- encode --- */
const raw = Buffer.alloc(H * (1 + W));
for (let y = 0; y < H; y++) {
  raw[y * (W + 1)] = 0;
  for (let x = 0; x < W; x++) raw[y * (W + 1) + 1 + x] = px[y * W + x];
}
const plte = Buffer.concat(palette.map(c => Buffer.from(c)));
const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 3;
const idat = zlib.deflateSync(raw, { level: 9 });
const png = Buffer.concat([sig, chunk("IHDR", ihdr), chunk("PLTE", plte), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
const out = path.join(__dirname, "..", "assets", "banner.png");
fs.writeFileSync(out, png);

if (problems.length) {
  console.error("LAYOUT PROBLEMS:");
  for (const p of problems) console.error("  -", p);
  process.exit(1);
}
console.log(`wrote ${out} — ${png.length} bytes (${(png.length / 1024).toFixed(1)} KB), ${W}x${H}, ${palette.length} colors`);
