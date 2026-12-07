/* UI sound effects for the promo video (pure Node -> WAV files).
 * Usage: node tools/gen-sfx.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

const SR = 44100;

function writeWav(name, samples) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  const out = path.join(__dirname, "..", "assets", "promo", "sfx", name + ".wav");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, buf);
  console.log("wrote", name + ".wav", (buf.length / 1024).toFixed(0) + "KB");
}

/* blip: pitched square sweep */
function blip(f1, f2, dur, gain = 0.5, curve = "exp") {
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const p = i / n;
    const f = curve === "exp"
      ? f1 * Math.pow(f2 / f1, p)
      : f1 + (f2 - f1) * p;
    phase += f / SR;
    const sq = (phase % 1) < 0.5 ? 1 : -1;
    const env = Math.min(1, i / (SR * 0.004)) * Math.exp(-t * 6);
    out[i] = sq * env * gain;
  }
  return out;
}

/* ding: two sines with harmonic */
function ding(freq, dur, gain = 0.4) {
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.min(1, i / (SR * 0.002)) * Math.exp(-t * 5);
    out[i] = (Math.sin(2 * Math.PI * freq * t) + 0.4 * Math.sin(2 * Math.PI * freq * 2 * t)) * env * gain;
  }
  return out;
}

/* chord hit (success fanfare) */
function chord(freqs, dur, gain = 0.25) {
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.min(1, i / (SR * 0.003)) * Math.exp(-t * 3.5);
    let v = 0;
    for (const f of freqs) v += Math.sin(2 * Math.PI * f * t);
    out[i] = v * env * gain;
  }
  return out;
}

/* noise burst */
function noise(dur, gain, decay) {
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    phase = (phase * 1103515245 + 12345) % 2147483648;
    const v = (phase / 1073741824) - 1;
    out[i] = v * gain * Math.exp(-i / SR / decay);
  }
  return out;
}

/* rising arpeggio "power-up" */
function powerup(steps, stepDur, gain = 0.4) {
  const n = Math.floor(steps.length * stepDur * SR);
  const out = new Float32Array(n);
  steps.forEach((f, s) => {
    const start = Math.floor(s * stepDur * SR);
    const len = Math.floor(stepDur * 1.6 * SR);
    for (let i = 0; i < len; i++) {
      const idx = start + i;
      if (idx >= n) break;
      const t = i / SR;
      const env = Math.min(1, i / (SR * 0.003)) * Math.exp(-t * 7);
      out[idx] += Math.sin(2 * Math.PI * f * t) * env * gain;
    }
  });
  return out;
}

const N = {  // note freqs
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880, B5: 987.77,
  C6: 1046.5, E6: 1318.5, G6: 1568.0, C7: 2093.0,
  C4: 261.63, E4: 329.63, G4: 392.0, A4: 440,
};

writeWav("ding", ding(N.E6, 0.5));
writeWav("ding-soft", ding(N.C6, 0.35, 0.3));
writeWav("pop", blip(N.A5, N.C6, 0.09, 0.45));
writeWav("swoosh", (() => {
  const n = Math.floor(0.35 * SR);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    phase = (phase * 1103515245 + 12345) % 2147483648;
    const v = (phase / 1073741824) - 1;
    // band-pass-ish: sine LFO shapes the noise into a "whoosh"
    const shape = Math.sin(Math.PI * t / 0.35);
    out[i] = v * shape * 0.5 * Math.sin(2 * Math.PI * (300 + 2400 * (t / 0.35)) * 0) + Math.sin(2 * Math.PI * (200 + 1800 * (t / 0.35)) * t) * shape * 0.12;
  }
  return out;
})());
writeWav("whoosh", (() => {
  const dur = 0.4;
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    phase = (phase * 1103515245 + 12345) % 2147483648;
    const v = (phase / 1073741824) - 1;
    const shape = Math.sin(Math.PI * t / dur);
    out[i] = v * shape * 0.35;
  }
  return out;
})());
writeWav("success", chord([N.C5, N.E5, N.G5, N.C6], 0.9, 0.22));
writeWav("fanfare", (() => {
  const seq = [[N.C5, 0, 0.12], [N.E5, 0.12, 0.12], [N.G5, 0.24, 0.12], [N.C6, 0.36, 0.5]];
  const dur = 0.9;
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  for (const [f, start, len] of seq) {
    const s = Math.floor(start * SR);
    const l = Math.floor(len * SR);
    for (let i = 0; i < l; i++) {
      const idx = s + i;
      if (idx >= n) break;
      const t = i / SR;
      const env = Math.min(1, i / (SR * 0.004)) * Math.exp(-t * 4);
      out[idx] += (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 2 * t)) * env * 0.3;
    }
  }
  return out;
})());
writeWav("meow", (() => {
  // cat-like pitch bend
  const dur = 0.5;
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const t = i / SR;
    const f = 620 + 340 * Math.sin(Math.PI * p * 1.2) * (1 - p * 0.5);
    phase += f / SR;
    // soft saw
    const saw = 2 * (phase % 1) - 1;
    const env = Math.min(1, i / (SR * 0.02)) * Math.min(1, (n - i) / (SR * 0.08)) * Math.sin(Math.PI * Math.min(1, p * 1.1));
    out[i] = saw * env * 0.35;
  }
  return out;
})());
writeWav("stomach-growl", (() => {
  const dur = 0.6;
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 90 + 40 * Math.sin(2 * Math.PI * 5 * t);
    phase += f / SR;
    const env = Math.min(1, i / (SR * 0.05)) * Math.exp(-t * 2.2) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 7 * t));
    out[i] = Math.sin(2 * Math.PI * f * t + Math.sin(2 * Math.PI * 13 * t) * 2) * env * 0.5;
  }
  return out;
})());
writeWav("clock-tick", (() => {
  const out = blip(1800, 1400, 0.045, 0.3);
  return out;
})());
writeWav("alarm", (() => {
  const dur = 0.8;
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = t % 0.25 < 0.12 ? 1200 : 950;
    const env = Math.min(1, i / (SR * 0.005)) * (1 - t / dur * 0.4);
    out[i] = Math.sin(2 * Math.PI * f * t) * env * 0.35;
  }
  return out;
})());
writeWav("powerup", powerup([N.C5, N.E5, N.G5, N.C6, N.E6, N.G6], 0.09, 0.35));
writeWav("impact", (() => {
  const kick = noise(0.3, 0.6, 0.05);
  const n = Math.floor(0.35 * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n && i < kick.length; i++) {
    const t = i / SR;
    out[i] = kick[i] + Math.sin(2 * Math.PI * (120 * Math.exp(-t * 20) + 40) * t) * Math.exp(-t * 14) * 0.7;
  }
  return out;
})());
writeWav("typewriter", blip(2400, 2200, 0.03, 0.2));

console.log("all sfx done");
