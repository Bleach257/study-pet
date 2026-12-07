/* Render promo-video frames (1920x1080 PNG, 30fps, ~110s) using ffmpeg's rawvideo pipe.
 * Reuses sprites + pixel font. Scenes keyed to the music timeline:
 *   0-8   intro: pixel paw logo + title reveal
 *   8-24  A: app demo - pick pet, start studying
 *   24-40 A': pet eating, fullness up, stats tiles
 *   40-56  B: the "hunger" story - skip a day, pet gets sad
 *   56-72  A'': tasks + countdown + reminders
 *   72-88  C: stats charts montage
 *   88-92  big chord: logo scene
 *   92-110 outro: URL card + credits
 * Usage: node tools/gen-frames.js | ffmpeg -y -f rawvideo -pix_fmt rgb24 -s 1920x1080 -r 30 -i - ...
 */
"use strict";
const fs = require("fs");
const path = require("path");

/* --- sprite data --- */
global.window = {};
new Function(fs.readFileSync(path.join(__dirname, "..", "js", "sprites.js"), "utf8"))();
const { SPRITES } = global.window.Sprites;

/* --- pixel font --- */
const FONT = JSON.parse(fs.readFileSync(path.join(__dirname, "font.json"), "utf8"));

/* --- canvas --- */
const W = 1920, H = 1080;
const FPS = 30;
const DUR = 110;
const TOTAL = DUR * FPS;

const C = {
  bg: [30, 30, 46], bgSoft: [42, 42, 60], panel: [49, 49, 74], line: [86, 86, 119],
  grid: [61, 61, 92], text: [232, 232, 240], dim: [154, 154, 181], accent: [255, 209, 102],
  green: [107, 203, 119], red: [255, 107, 107], yellow: [249, 199, 79], chart: [78, 168, 222],
  sky: [26, 26, 40], shadow: [15, 15, 24], white: [255, 255, 255],
};

const frame = new Uint8Array(W * H * 3);
/* row template cache: color -> one row of a 1920-wide strip (for fast memcpy) */
const rowTplCache = new Map();
function rowTpl(color) {
  const key = color.join(",");
  let tpl = rowTplCache.get(key);
  if (!tpl) {
    tpl = new Uint8Array(W * 3);
    for (let x = 0; x < W; x++) {
      const i = x * 3;
      tpl[i] = color[0]; tpl[i + 1] = color[1]; tpl[i + 2] = color[2];
    }
    rowTplCache.set(key, tpl);
  }
  return tpl;
}
function fill(x0, y0, w, h, color) {
  x0 = Math.round(x0); y0 = Math.round(y0); w = Math.round(w); h = Math.round(h);
  const x1 = x0 + w, y1 = y0 + h;
  if (x1 <= 0 || y1 <= 0 || x0 >= W || y0 >= H) return;
  const cx0 = Math.max(0, x0), cy0 = Math.max(0, y0);
  const cx1 = Math.min(W, x1), cy1 = Math.min(H, y1);
  const rowBytes = (cx1 - cx0) * 3;
  const tpl = rowTpl(color);
  const srcOff = cx0 * 3;
  for (let y = cy0; y < cy1; y++) {
    frame.set(tpl.subarray(srcOff, srcOff + rowBytes), y * W * 3 + srcOff);
  }
}
function hexToRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function drawSprite(rows, spritePal, x0, y0, scale) {
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const ch = rows[r][c];
      if (ch === ".") continue;
      const hex = ch === "d" ? null : spritePal[ch];
      if (ch !== "d" && !hex) continue;
      const color = ch === "d" ? C.shadow : hexToRgb(hex);
      fill(x0 + c * scale, y0 + r * scale, scale, scale, color);
    }
  }
}
function drawText(str, x0, y0, scale, color) {
  let x = x0;
  for (const chRaw of str.toUpperCase()) {
    const glyph = FONT[chRaw];
    if (glyph) {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 5; c++) {
          if (glyph[r][c] === "1") fill(x + c * scale, y0 + r * scale, scale, scale, color);
        }
      }
    }
    x += 6 * scale;
  }
}
function textWidth(str, scale) { return str.length * 6 * scale - scale; }
/* largest scale (<= maxScale) whose rendered width fits maxW */
function fitScale(str, maxW, maxScale) {
  let s = maxScale;
  while (s > 2 && textWidth(str, s) > maxW) s -= 1;
  return s;
}
function drawTextCenter(str, y, scale, color, cx = W / 2) {
  drawText(str, Math.round(cx - textWidth(str, scale) / 2), Math.round(y), scale, color);
}
function heart(x0, y0, s, color) {
  fill(x0, y0, s, s, color); fill(x0 + 2 * s, y0, s, s, color);
  fill(x0, y0 + s, 3 * s, s, color);
  fill(x0 + s, y0 + 2 * s, s, s, color);
}

/* --- helpers --- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
/* 0..1 in/out easing */
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeIn = t => t * t * t;
/* beat pulse: 120BPM -> beat = 0.5s */
const BEAT = 0.5;
function beatPulse(t, strength = 1) {
  const phase = (t % BEAT) / BEAT;
  return 1 + strength * 0.06 * Math.exp(-phase * 6);
}

/* --- background: STATIC, calm, no scrolling, no strong checker ---
 * The old scrolling high-contrast checkerboard strobed in compressed video.
 * New background: flat dark base + very low contrast large-grid seams,
 * drawn once into a cache and blitted per frame. */
const BG_CACHE = new Uint8Array(W * H * 3);
(function buildBg() {
  const base = [30, 30, 46];       // #1e1e2e
  const seam = [36, 36, 53];       // barely-lighter grid line
  BG_CACHE.fill(0);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      BG_CACHE[i] = base[0]; BG_CACHE[i + 1] = base[1]; BG_CACHE[i + 2] = base[2];
    }
  }
  // faint 120px grid seams (thin 2px lines)
  for (let y = 0; y < H; y += 120) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      BG_CACHE[i] = seam[0]; BG_CACHE[i + 1] = seam[1]; BG_CACHE[i + 2] = seam[2];
      if (y + 1 < H) {
        const i2 = ((y + 1) * W + x) * 3;
        BG_CACHE[i2] = seam[0]; BG_CACHE[i2 + 1] = seam[1]; BG_CACHE[i2 + 2] = seam[2];
      }
    }
  }
  for (let x = 0; x < W; x += 120) {
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 3;
      BG_CACHE[i] = seam[0]; BG_CACHE[i + 1] = seam[1]; BG_CACHE[i + 2] = seam[2];
      if (x + 1 < W) {
        const i2 = (y * W + x + 1) * 3;
        BG_CACHE[i2] = seam[0]; BG_CACHE[i2 + 1] = seam[1]; BG_CACHE[i2 + 2] = seam[2];
      }
    }
  }
})();

function bg(scrollPx = 0) {
  // scrollPx ignored: static background, no strobing
  frame.set(BG_CACHE);
}

/* corner stars: constant size, gentle brightness-only breathing (no flicker) */
function stars(t, scroll = 0) {
  const pts = [[80, 90], [300, 160], [520, 60], [760, 130], [1000, 80], [1240, 150], [1480, 70], [1720, 120], [180, 850], [1700, 880], [420, 950], [1500, 960]];
  for (let i = 0; i < pts.length; i++) {
    const tw = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.7);
    const v = Math.round(lerp(120, 181, tw));   // dim gray, never off/on
    fill(pts[i][0], pts[i][1], 5, 5, [v, v, v + 8]);
  }
}

/* ================= SCENES ================= */

/* --- narrator subtitle bar (explanatory captions, pixel dialog box) --- */
/* Each line: [start, end, text]. One at a time, typed on, sits at the bottom. */
const NARRATION = [
  [1.0, 4.0, "MEET YOUR NEW STUDY COMPANION"],
  [5.6, 8.0, "A PIXEL PET THAT LIVES IN YOUR BROWSER"],
  [8.5, 11.5, "STEP 1: PICK A PET - CAT, DOG, HAMSTER OR DINO"],
  [11.5, 13.0, "EACH ONE HAS ITS OWN PERSONALITY"],
  [13.2, 15.0, "STEP 2: HIT START STUDYING"],
  [15.3, 18.5, "EVERY MINUTE YOU STUDY FEEDS YOUR PET"],
  [18.5, 21.5, "WATCH THE FULLNESS BAR CLIMB"],
  [21.5, 24.0, "AND FOOD RAINS DOWN AS YOU FOCUS"],
  [24.5, 27.5, "STEP 3: CHECK YOUR STATS"],
  [27.5, 30.5, "TOTAL, DAILY AVERAGE AND BEST DAY"],
  [30.5, 33.5, "A LINE CHART OF YOUR WHOLE JOURNEY"],
  [33.5, 36.5, "DAILY, WEEKLY OR MONTHLY VIEWS"],
  [36.5, 39.8, "EVERY SESSION MAKES THE LINE GROW"],
  [40.5, 43.5, "BUT BEWARE: STUDY IS FOOD"],
  [43.5, 47.5, "SKIP A DAY AND THE BAR DROPS..."],
  [47.5, 51.5, "YOUR PET GOES FROM HAPPY..."],
  [51.5, 55.8, "...TO HUNGRY. REAL TIME. NO MERCY."],
  [56.5, 59.5, "STEP 4: ADD TASKS WITH DEADLINES"],
  [59.5, 62.0, "COUNTDOWN COLORS: 48H YELLOW, 24H RED"],
  [62.3, 65.5, "REMINDERS FIRE BEFORE ITS TOO LATE"],
  [65.8, 69.0, "CHECK OFF TASKS TO KEEP YOUR STREAK"],
  [69.0, 72.0, "YOUR PET CELEBRATES EVERY WIN"],
  [72.5, 75.5, "TRACK STREAKS ACROSS WEEKS"],
  [75.5, 79.0, "SEE YOUR BEST DAYS AT A GLANCE"],
  [79.0, 83.0, "FOUR FRIENDS, ONE STUDY HABIT"],
  [83.0, 87.8, "ALL FREE. NO ACCOUNT. NO SERVER."],
  [88.5, 92.0, "STUDYPET. STUDY TOGETHER."],
  [92.5, 95.5, "GET STARTED IN SECONDS"],
  [95.5, 99.5, "OPEN SOURCE, FOREVER FREE"],
  [100.0, 104.0, "DATA STAYS IN YOUR BROWSER"],
  [104.5, 108.5, "YOUR PET IS WAITING FOR YOU"],
];

function narrationBar(t) {
  const line = NARRATION.find(([s, e]) => t >= s && t < e);
  if (!line) return;
  const [start, end, text] = line;
  /* typewriter reveal: first 40% of duration types on, min 1.2s */
  const typeDur = Math.min(1.2, (end - start) * 0.4);
  const p = clamp((t - start) / typeDur, 0, 1);
  const nChars = Math.max(1, Math.ceil(text.length * p));
  const shown = text.slice(0, nChars);

  const scale = 6;
  const h = 96;
  const w = Math.min(W - 160, textWidth(text, scale) + 80);
  const x0 = Math.round(W / 2 - w / 2);
  const y0 = H - h - 36;

  /* panel: dialog box look */
  fill(x0, y0, w, h, C.panel);
  fill(x0, y0, w, 6, C.line);
  fill(x0, y0 + h - 6, w, 6, C.line);
  fill(x0, y0, 6, h, C.line);
  fill(x0 + w - 6, y0, 6, h, C.line);
  /* typing caret */
  const caretOn = Math.floor(t * 3) % 2 === 0;
  const shownW = textWidth(shown, scale);
  if (caretOn && p < 1) {
    fill(x0 + 40 + shownW + 8, y0 + 28, 12, 40, C.accent);
  }
  drawText(shown, x0 + 40, y0 + 30, scale, C.text);
}

function sceneIntro(t) {
  // 0-8s: black -> title with paw, letters pop in one by one
  bg(t * 4);
  stars(t);
  const title = "STUDYPET";
  // letters appear on beats 4-7.5 (t 2-3.75s), each 0.22s apart
  const titleScale = 20;
  const totalW = textWidth(title, titleScale);
  let x = W / 2 - totalW / 2;
  for (let i = 0; i < title.length; i++) {
    const appear = 2.0 + i * 0.22;
    const p = clamp((t - appear) / 0.18, 0, 1);
    if (p <= 0) { x += 6 * titleScale; continue; }
    const pop = easeOut(p);
    const dy = Math.round((1 - pop) * 60);
    const glyph = title[i];
    // draw glyph at fixed slot scale (no per-letter rescale -> no drift),
    // pop conveyed by vertical drop + shadow fade instead
    const gs = FONT[glyph];
    if (gs) {
      const gy = 300 + dy;
      // shadow during drop
      if (p < 1) {
        for (let r = 0; r < 7; r++) for (let c2 = 0; c2 < 5; c2++) {
          if (gs[r][c2] === "1") fill(x + c2 * titleScale + 6, gy + r * titleScale + 6, titleScale, titleScale, C.shadow);
        }
      }
      for (let r = 0; r < 7; r++) {
        for (let c2 = 0; c2 < 5; c2++) {
          if (gs[r][c2] === "1") {
            fill(x + c2 * titleScale, gy + r * titleScale, titleScale, titleScale, C.accent);
          }
        }
      }
    }
    x += 6 * titleScale;
  }
  // subtitle fades in at 4.5s
  if (t > 4.5) {
    const p = clamp((t - 4.5) / 0.5, 0, 1);
    drawTextCenter("A PIXEL PET STUDY COMPANION", 480, 7, p > 0.5 ? C.text : C.dim);
  }
  // cat walks in from left at 5.5s
  if (t > 5.5) {
    const p = clamp((t - 5.5) / 2.0, 0, 1);
    const px = lerp(-200, W / 2 - 160, easeOut(p));
    const bounce = Math.abs(Math.sin(t * 6)) * 14 * (1 - p * 0.5);
    drawSprite(SPRITES.cat.rows, SPRITES.cat.palette, Math.round(px), Math.round(640 - bounce), 20);
  }
}

/* app frame helper: draws a browser-like window */
function appWindow(x, y, w, h) {
  fill(x - 10, y - 10, w + 20, h + 20, C.panel);
  fill(x - 10, y - 10, w + 20, 8, C.line);
  fill(x - 10, y + h + 2, w + 20, 8, C.line);
  fill(x - 10, y - 10, 8, h + 20, C.line);
  fill(x + w + 2, y - 10, 8, h + 20, C.line);
  fill(x, y, w, h, C.sky);
  // title strip (calm, recessive — replaces the loud traffic lights)
  fill(x, y, w, 44, C.bg);
  fill(x, y + 44, w, 4, C.line);
  // small muted window dots inside the strip
  fill(x + 20, y + 18, 10, 10, C.line);
  fill(x + 40, y + 18, 10, 10, C.line);
  fill(x + 60, y + 18, 10, 10, C.line);
}

function scenePick(t) {
  // 8-24: demo pick pet + start studying
  bg(t * 6);
  stars(t);
  const winX = 360, winY = 120, winW = 1200, winH = 760;
  appWindow(winX, winY, winW, winH);

  // "Choose your pet" modal pops in 8-12s
  if (t < 13) {
    const p = clamp((t - 8.5) / 0.4, 0, 1);
    const s = lerp(0.7, 1, easeOut(p));
    const mw = 900 * s, mh = 420 * s;
    const mx = W / 2 - mw / 2, my = 300;
    fill(mx, my, mw, mh, C.panel);
    fill(mx, my, mw, 8, C.line); fill(mx, my + mh - 8, mw, 8, C.line);
    fill(mx, my, 8, mh, C.line); fill(mx + mw - 8, my, 8, mh, C.line);
    if (p > 0.8) {
      drawTextCenter("CHOOSE YOUR PET", my + 40, 10, C.accent, W / 2);
      // 4 pet cards, highlight cycles
      const pets = ["cat", "dog", "hamster", "dino"];
      const selected = Math.min(3, Math.floor((t - 10) / 0.7));
      pets.forEach((key, i) => {
        const cw = 190, gap = 20;
        const cx0 = W / 2 - (4 * cw + 3 * gap) / 2 + i * (cw + gap);
        const cy0 = my + 100;
        const isSel = i === selected;
        fill(cx0, cy0, cw, 220, isSel ? C.bg : C.sky);
        const bcol = isSel ? C.accent : C.line;
        fill(cx0, cy0, cw, 6, bcol); fill(cx0, cy0 + 214, cw, 6, bcol);
        fill(cx0, cy0, 6, 220, bcol); fill(cx0 + cw - 6, cy0, 6, 220, bcol);
        const spr = SPRITES[key];
        const sprScale = isSel ? 11 : 10;
        drawSprite(spr.rows, spr.palette, cx0 + (cw - 16 * sprScale) / 2, cy0 + 40 + (isSel ? -6 : 0), sprScale);
        const petLabel = spr.name.toUpperCase();
        const pScale = fitScale(petLabel, cw - 16, 5);
        drawText(petLabel, Math.round(cx0 + (cw - textWidth(petLabel, pScale)) / 2), cy0 + 185, pScale, isSel ? C.accent : C.dim);
      });
    }
  } else {
    // 13-24: main app screen, pet center, start studying at 15s
    const petScale = 26;
    const px = winX + 260 - 16 * petScale / 2, py = winY + 160;
    // fullness bar fills after start
    const started = t > 15;
    fill(winX + 40, winY + 60, 440, 28, C.bg);
    const frac = started ? clamp((t - 15) / 6, 0, 1) * 0.75 + 0.2 : 0.2;
    for (let bx = 0; bx + 12 <= 440 * frac; bx += 14) fill(winX + 40 + bx, winY + 60, 12, 28, C.green);

    const spr = SPRITES.cat;
    const state = started ? "happy" : "normal";
    const grid = spr.rows.slice();
    const patch = spr.patches[state] || {};
    for (const r of Object.keys(patch)) grid[+r] = patch[r];
    const bounce = started ? Math.abs(Math.sin(t * 5)) * 12 : 0;
    drawSprite(grid, spr.palette, px, py - bounce, petScale);

    // start button pulses; pressed at 15s (label auto-fits the button)
    const bw = 440, bh = 90;
    const bx = winX + 40, by = winY + 560;
    const press = started ? clamp((t - 15) / 0.15, 0, 1) : 0;
    const pcol = started ? C.red : C.green;
    fill(bx, by + press * 8, bw, bh, C.bg);
    fill(bx, by + press * 8, bw, 8, pcol); fill(bx, by + bh - 8 + press * 8, bw, 8, pcol);
    fill(bx, by + press * 8, 8, bh, pcol); fill(bx + bw - 8, by + press * 8, 8, bh, pcol);
    const label = started ? "STOP STUDYING" : "START STUDYING";
    const lScale = fitScale(label, bw - 48, 8);
    drawText(label, Math.round(bx + (bw - textWidth(label, lScale)) / 2), Math.round(by + (bh - 7 * lScale) / 2 + press * 8), lScale, C.text);

    // timer counts from 15s
    if (started) {
      const el = t - 15;
      const mm = String(Math.floor(el / 60)).padStart(2, "0");
      const ss = String(Math.floor(el % 60)).padStart(2, "0");
      drawTextCenter(mm + ":" + ss, winY + 420, 16, C.accent, winX + 260);
    }

    // right side: food particles fall while studying
    if (started) {
      for (let i = 0; i < 5; i++) {
        const seed = i * 0.37 + Math.floor(t * 2) * 0.11;
        const fx = winX + 540 + (i * 97) % 160;
        const fy = winY + 100 + ((t * 120 + i * 173) % 480);
        drawSprite(SPRITES.cat.food.rows, SPRITES.cat.food.palette, fx, Math.round(fy), 4);
      }
    }

    // caption
  }
}

function sceneStats(t) {
  // 24-40: stats tiles + growing line chart
  bg(t * 8);
  stars(t);
  const winX = 360, winY = 140, winW = 1200, winH = 700;
  appWindow(winX, winY, winW, winH);
  drawTextCenter("STUDY STATS", winY + 40, 12, C.accent);

  // 3 tiles (labels auto-fit: scale chosen so text stays inside the 340px card)
  const tiles = [
    { label: "TOTAL", val: "5H 0M" },
    { label: "AVG / DAY", val: "1H 15M" },
    { label: "BEST DAY", val: "2H 0M" },
  ];
  tiles.forEach((tile, i) => {
    const p = clamp((t - 24.5 - i * 0.4) / 0.35, 0, 1);
    if (p <= 0) return;
    const pop = easeOut(p);
    const tw = 340 * pop, th = 150 * pop;
    const tx = winX + 60 + i * 380 + (340 - tw) / 2;
    const ty = winY + 120 + (150 - th) / 2;
    fill(tx, ty, tw, th, C.bgSoft);
    if (p > 0.9) {
      // fit label & value inside 340 - 2*24 padding
      const labelScale = fitScale(tile.label, 340 - 48, 5);
      const valScale = fitScale(tile.val, 340 - 48, 12);
      drawText(tile.label, Math.round(winX + 60 + i * 380 + 24), winY + 140, labelScale, C.dim);
      drawText(tile.val, Math.round(winX + 60 + i * 380 + 24), winY + 190, valScale, C.text);
    }
  });

  // line chart draws itself 27-34s
  const cx0 = winX + 60, cy0 = winY + 340, cw = 1080, ch = 280;
  fill(cx0, cy0, cw, ch, C.sky);
  for (let gy = 0; gy <= ch; gy += 70) fill(cx0, cy0 + gy, cw, 3, C.grid);
  const pts = [[0, 0.85], [0.14, 0.55], [0.28, 0.68], [0.42, 0.35], [0.56, 0.5], [0.7, 0.22], [0.84, 0.3], [1, 0.05]];
  const drawP = clamp((t - 27) / 6, 0, 1);
  const nSeg = (pts.length - 1) * drawP;
  for (let i = 0; i < Math.floor(nSeg); i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const steps = 30;
    for (let s = 0; s <= steps; s++) {
      const p = s / steps;
      fill(Math.round(cx0 + lerp(x1, x2, p) * cw), Math.round(cy0 + lerp(y1, y2, p) * ch), 8, 8, C.chart);
    }
  }
  // dots
  for (let i = 0; i <= Math.floor(nSeg) && i < pts.length; i++) {
    fill(Math.round(cx0 + pts[i][0] * cw) - 2, Math.round(cy0 + pts[i][1] * ch) - 2, 12, 12, C.chart);
    fill(Math.round(cx0 + pts[i][0] * cw), Math.round(cy0 + pts[i][1] * ch), 8, 8, C.sky);
  }

  // pet celebrating at bottom right
  if (t > 30) {
    const bounce = Math.abs(Math.sin(t * 4)) * 16;
    drawSprite(SPRITES.cat.rows, SPRITES.cat.palette, winX + winW - 220, Math.round(winY + winH - 210 - bounce), 12);
  }

}

function sceneHunger(t) {
  // 40-56: the sad story - day passes, pet gets hungry
  bg(t * 2);   // slower scroll
  stars(t, 0);
  const winX = 360, winY = 140, winW = 1200, winH = 700;
  appWindow(winX, winY, winW, winH);

  // day/night cycle: sky darkens 40-48
  const dayP = clamp((t - 40) / 8, 0, 1);
  // moon/sun
  const sunX = lerp(300, 1600, dayP);
  fill(Math.round(sunX), winY + 80, 50, 50, dayP > 0.5 ? C.dim : C.accent);

  // fullness drops 48-52
  const hunger = clamp((t - 48) / 4, 0, 1);
  const frac = 0.9 - hunger * 0.75;
  fill(winX + 40, winY + 60, 600, 28, C.bg);
  for (let bx = 0; bx + 12 <= 600 * frac; bx += 14) {
    fill(winX + 40 + bx, winY + 60, 12, 28, hunger > 0.7 ? C.red : C.yellow);
  }

  // pet mood follows
  const spr = SPRITES.cat;
  let state = "normal";
  if (hunger > 0.75) state = "starving";
  else if (hunger > 0.45) state = "hungry";
  const grid = spr.rows.slice();
  const patch = spr.patches[state] || {};
  for (const r of Object.keys(patch)) grid[+r] = patch[r];
  const droop = hunger * 40;
  drawSprite(grid, spr.palette, winX + 200, winY + 200 + Math.round(droop), 26);

  // Zzz / sweat marks: fade in once, no hard blink
  if (hunger > 0.4) {
    const p = clamp((hunger - 0.4) / 0.3, 0, 1);
    const v = Math.round(lerp(100, 181, p));
    drawText("...", winX + 560, winY + 220, 12, [v, v, v + 8]);
  }

  // calendar page flipping
  const calX = winX + 700, calY = winY + 150;
  fill(calX, calY, 320, 300, C.bgSoft);
  fill(calX, calY, 320, 8, C.line); fill(calX, calY + 292, 320, 8, C.line);
  drawText("DAY", Math.round(calX + (320 - textWidth("DAY", 8)) / 2), calY + 40, 8, C.dim);
  const dayN = 1 + Math.floor(clamp((t - 41) / 12, 0, 1) * 3);
  drawText(String(dayN), Math.round(calX + (320 - textWidth(String(dayN), 30)) / 2), calY + 100, 30, C.text);
}

function sceneTasks(t) {
  // 56-72: task board, countdown, reminder notification
  bg(t * 6);
  stars(t);
  const winX = 360, winY = 120, winW = 1200, winH = 760;
  appWindow(winX, winY, winW, winH);
  drawTextCenter("TASKS", winY + 40, 12, C.accent);

  // task cards pop in
  const tasks = [
    { title: "SUBMIT ESSAY DRAFT", due: "DUE IN 5H", color: C.red },
    { title: "MATH HOMEWORK", due: "DUE IN 31H", color: C.yellow },
    { title: "READ PAPER", due: "DUE IN 3D", color: C.green },
  ];
  tasks.forEach((task, i) => {
    const p = clamp((t - 56.5 - i * 0.35) / 0.3, 0, 1);
    if (p <= 0) return;
    const slide = (1 - easeOut(p)) * 300;
    const ty = winY + 120 + i * 140;
    const tx = winX + 60;
    fill(tx, ty, 1080, 110, C.bgSoft);
    fill(tx, ty, 14, 110, task.color);
    if (p > 0.9) {
      // title must fit between the color bar and the checkbox (~860px)
      const titleScale = fitScale(task.title, 860, 7);
      drawText(task.title, tx + 50, ty + 20, titleScale, C.text);
      drawText(task.due, tx + 50, ty + 64, 6, task.color);
      // checkbox
      fill(tx + 940, ty + 30, 50, 50, C.bg);
      fill(tx + 946, ty + 36, 38, 38, C.sky);
    }
  });

  // notification slides in at 62s (title fits between left pad and the pet icon)
  if (t > 62) {
    const p = clamp((t - 62) / 0.4, 0, 1);
    const nx = lerp(W, W - 760, easeOut(p));
    const ny = 120;
    fill(nx, ny, 740, 160, C.panel);
    fill(nx, ny, 740, 8, C.red);
    const ntTitle = "24H REMINDER!";
    const ntScale = fitScale(ntTitle, 460, 8);
    drawText(ntTitle, nx + 40, ny + 30, ntScale, C.red);
    const ntBody = "SUBMIT ESSAY DRAFT";
    const nbScale = fitScale(ntBody, 460, 6);
    drawText(ntBody, nx + 40, ny + 80, nbScale, C.text);
    drawSprite(SPRITES.cat.rows, SPRITES.cat.palette, nx + 580, ny + 40, 7);
  }

  // first task gets checked off at 66s
  if (t > 66) {
    const p = clamp((t - 66) / 0.25, 0, 1);
    const ty = winY + 120;
    const tx = winX + 60;
    if (p > 0.5) {
      drawText("V", tx + 950, ty + 34, 8, C.green);
      drawText("DONE", tx + 300, ty + 40, 7, C.dim);
    }
  }

}

function sceneCharts(t) {
  // 72-88: montage - week/month charts, streak, rapid beats
  bg(t * 12);   // fast scroll for climax
  const phase = Math.floor((t - 72) / 4) % 4;

  if (phase === 0 || phase === 2) {
    // bar chart week view
    drawTextCenter("WEEKLY VIEW", 160, 10, C.accent);
    const bars = [0.4, 0.7, 0.5, 0.9, 0.65, 0.3, 0.55];
    const labels = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
    bars.forEach((v, i) => {
      const grow = clamp((t - 72 - phase * 4 - i * 0.08) / 0.3, 0, 1);
      const bw = 120, gap = 60;
      const bx = W / 2 - (7 * bw + 6 * gap) / 2 + i * (bw + gap);
      const bh = Math.round(600 * v * easeOut(grow));
      fill(bx, 880 - bh, bw, bh, i === 3 ? C.accent : C.chart);
      drawText(labels[i], bx + 20, 900, 5, C.dim);
    });
  } else if (phase === 1) {
    // streak counter
    drawTextCenter("STREAK", 200, 12, C.dim);
    const days = Math.floor(clamp((t - 76) * 12, 0, 30));
    const s = String(days);
    drawTextCenter(s, 340, 40, C.accent);
    drawTextCenter("DAYS IN A ROW", 700, 8, C.text);
    // fire icons row
    for (let i = 0; i < Math.min(10, Math.floor(days / 3)); i++) {
      fill(660 + i * 64, 800, 40, 40, C.red);
      fill(668 + i * 64, 812, 24, 16, C.yellow);
    }
  } else {
    // all four pets parade
    drawTextCenter("FOUR FRIENDS TO CHOOSE", 160, 10, C.accent);
    const pets = ["cat", "dog", "hamster", "dino"];
    pets.forEach((key, i) => {
      const bounce = Math.abs(Math.sin(t * 4 + i)) * 24;
      const spr = SPRITES[key];
      const px = W / 2 - (4 * 300) / 2 + i * 300;
      drawSprite(spr.rows, spr.palette, px, Math.round(560 - bounce), 17);
      drawText(spr.name.toUpperCase(), px + 20, 880, 7, C.text);
    });
  }
}

function sceneLogo(t) {
  // 88-92: big chord - logo slam
  bg(0);
  stars(t);
  // zoom-in slam
  const p = clamp((t - 88) / 0.3, 0, 1);
  const scale = Math.round(lerp(8, 20, easeOut(p)));
  const titleScale = scale;
  const totalW = textWidth("STUDYPET", titleScale);
  let x = W / 2 - totalW / 2;
  for (const glyph of "STUDYPET") {
    const g = FONT[glyph];
    if (g) for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) {
      if (g[r][c] === "1") fill(x + c * titleScale, 400 + r * titleScale, titleScale, titleScale, C.accent);
    }
    x += 6 * titleScale;
  }
  // cat + friends lineup
  const pets = ["cat", "dog", "hamster", "dino"];
  pets.forEach((key, i) => {
    const spr = SPRITES[key];
    drawSprite(spr.rows, spr.palette, W / 2 - 2 * 220 + i * 220 - 16 * 6, 720, 12);
  });
  drawTextCenter("STUDY TOGETHER", 640, 10, C.text);
}

function sceneOutro(t) {
  // 92-110: URL card + credits (content kept above the narration bar, y < 948)
  bg(t * 1);
  stars(t);
  // URL text: fixed size, brightness breathes with the beat (no size jitter)
  const pulse = beatPulse(t, 1.4);
  const glow = clamp((pulse - 1) / 0.09, 0, 1);   // 0..1
  const col = [Math.round(lerp(200, 255, glow)), Math.round(lerp(160, 209, glow)), Math.round(lerp(80, 102, glow))];
  drawTextCenter("BLEACH257.GITHUB.IO/STUDY-PET", 300, 9, col);
  drawTextCenter("FREE - OPEN SOURCE - NO ACCOUNT NEEDED", 430, 6, C.dim);
  // pet waving
  drawSprite(SPRITES.cat.rows, SPRITES.cat.palette, W / 2 - 120, 500, 15);
  // credits
  if (t > 96) {
    drawTextCenter("MADE WITH CLAUDE CODE", 740, 6, C.dim);
    drawTextCenter("MUSIC: PURE-NODE CHIPTUNE", 790, 6, C.dim);
  }
  // final line lives in the narration bar ("YOUR PET IS WAITING FOR YOU")
}

/* ================= main loop ================= */
const SCENES = { sceneIntro, scenePick, sceneStats, sceneHunger, sceneTasks, sceneCharts, sceneLogo, sceneOutro };
const SCENE_MID = { sceneIntro: 6, scenePick: 20, sceneStats: 32, sceneHunger: 50, sceneTasks: 64, sceneCharts: 80, sceneLogo: 90, sceneOutro: 102 };

if (process.argv.includes("--bench")) {
  for (const [name, fn] of Object.entries(SCENES)) {
    const t0 = performance.now();
    const mid = SCENE_MID[name];
    for (let i = 0; i < 30; i++) fn(mid + i / FPS);
    const ms = (performance.now() - t0) / 30;
    console.log(name.padEnd(14), ms.toFixed(1) + "ms/frame");
  }
  process.exit(0);
}

process.stderr.write("rendering " + TOTAL + " frames...\n");
const frameBuf = Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength);
const writeFrame = () => {
  const ok = process.stdout.write(frameBuf);
  if (!ok) {
    return new Promise(resolve => process.stdout.once("drain", resolve));
  }
  return null;
};
let lastPct = -1;
let pending = null;
(async () => {
  for (let f = 0; f < TOTAL; f++) {
    const t = f / FPS;
    if (t < 8) sceneIntro(t);
    else if (t < 24) scenePick(t);
    else if (t < 40) sceneStats(t);
    else if (t < 56) sceneHunger(t);
    else if (t < 72) sceneTasks(t);
    else if (t < 88) sceneCharts(t);
    else if (t < 92) sceneLogo(t);
    else sceneOutro(t);

    narrationBar(t);
    const p = writeFrame();
    if (p) await p;
    const pct = Math.floor(f / TOTAL * 100);
    if (pct !== lastPct && pct % 10 === 0) {
      process.stderr.write(pct + "%\n");
      lastPct = pct;
    }
  }
  process.stderr.write("done\n");
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
