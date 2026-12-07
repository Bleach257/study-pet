/* 8-bit chiptune track for the promo video (pure Node, writes a WAV).
 * 120 BPM, ~112s, structure: intro (8s) -> A theme (16s) -> A' (16s)
 * -> B bridge (16s) -> A'' with counter-melody (16s) -> C climax (16s)
 * -> outro (12s). Square lead + square harmony + triangle bass + noise drums.
 * Usage: node tools/gen-music.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

const SR = 44100;
const BPM = 120;
const BEAT = 60 / BPM;            // 0.5s per beat
const BAR = BEAT * 4;             // 2s per bar

/* note helper: name -> frequency */
const NOTES = {};
(function () {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  for (let octave = 1; octave <= 7; octave++) {
    for (let i = 0; i < 12; i++) {
      const midi = (octave + 1) * 12 + i;
      NOTES[names[i] + octave] = 440 * Math.pow(2, (midi - 69) / 12);
    }
  }
})();

/* total length in seconds */
const TOTAL = 112;

/* ---- build the note tracks ----
 * Each event: { t: startSec, dur: seconds, freq, vel: 0..1 }
 */
const lead = [];
const harm = [];
const bass = [];
const drums = [];   // { t, kind: 'kick'|'snare'|'hat' }

function pushNote(track, t, dur, note, vel = 1) {
  if (typeof note === "number") track.push({ t, dur, freq: note, vel });
  else track.push({ t, dur, freq: NOTES[note] || 0, vel });
}

/* --- patterns (in bars from section start) --- */

/* A theme melody (C major, catchy). Each entry: [beatOffset, length(beats), note] */
const A_MELODY = [
  // bar 1
  [0, 0.5, "E5"], [0.5, 0.5, "G5"], [1, 1, "C6"], [2, 0.5, "B5"], [2.5, 0.5, "G5"], [3, 1, "A5"],
  // bar 2
  [4, 0.5, "G5"], [4.5, 0.5, "E5"], [5, 1, "F5"], [6, 0.5, "D5"], [6.5, 0.5, "E5"], [7, 1, "C5"],
  // bar 3
  [8, 0.5, "E5"], [8.5, 0.5, "G5"], [9, 1, "C6"], [10, 0.5, "D6"], [10.5, 0.5, "E6"], [11, 1, "D6"],
  // bar 4
  [12, 0.5, "C6"], [12.5, 0.5, "A5"], [13, 1.5, "G5"], [14.5, 0.5, "A5"], [15, 1, "B5"],
  // bar 5-8: answer phrase
  [16, 0.5, "C6"], [16.5, 0.5, "E6"], [17, 1, "G6"], [18, 0.5, "E6"], [18.5, 0.5, "C6"], [19, 1, "D6"],
  [20, 0.5, "B5"], [20.5, 0.5, "G5"], [21, 1, "A5"], [22, 0.5, "F5"], [22.5, 0.5, "G5"], [23, 1, "E5"],
  [24, 0.5, "D5"], [24.5, 0.5, "E5"], [25, 1, "F5"], [26, 0.5, "E5"], [26.5, 0.5, "D5"], [27, 1, "C5"],
  [28, 1, "G4"], [29, 1, "B4"], [30, 2, "C5"],
];

/* harmony: chord arpeggios following the melody */
const A_HARMONY = [
  [0, 2, "C4"], [2, 2, "E4"], [4, 2, "F4"], [6, 2, "G4"],
  [8, 2, "C4"], [10, 2, "G4"], [12, 2, "A4"], [14, 2, "G4"],
  [16, 2, "E4"], [18, 2, "C4"], [20, 2, "G4"], [22, 2, "C4"],
  [24, 2, "F4"], [26, 2, "G4"], [28, 4, "C4"],
];

/* A bassline (root notes, 8th-note pump) */
const A_BASS_ROOTS = ["C3", "C3", "F3", "G3", "C3", "G3", "A3", "G3", "E3", "C3", "G3", "C3", "F3", "G3", "C3", "C3"];

/* B bridge melody (Am, moodier) */
const B_MELODY = [
  [0, 1, "A4"], [1, 0.5, "C5"], [1.5, 0.5, "E5"], [2, 1, "D5"], [3, 1, "C5"],
  [4, 1, "B4"], [5, 0.5, "D5"], [5.5, 0.5, "F5"], [6, 1, "E5"], [7, 1, "D5"],
  [8, 1, "A4"], [9, 0.5, "C5"], [9.5, 0.5, "E5"], [10, 1, "G5"], [11, 1, "F5"],
  [12, 0.5, "E5"], [12.5, 0.5, "D5"], [13, 1, "E5"], [14, 2, "A4"],
];
const B_BASS_ROOTS = ["A2", "A2", "G2", "G2", "F2", "F2", "E2", "E2", "A2", "A2", "F2", "G2", "E2", "E2", "A2", "A2"];

/* C climax: fast arpeggio run */
const C_MELODY = [
  [0, 0.25, "C5"], [0.25, 0.25, "E5"], [0.5, 0.25, "G5"], [0.75, 0.25, "C6"],
  [1, 0.25, "E6"], [1.25, 0.25, "C6"], [1.5, 0.25, "G5"], [1.75, 0.25, "E5"],
  [2, 0.25, "D5"], [2.25, 0.25, "F5"], [2.5, 0.25, "A5"], [2.75, 0.25, "D6"],
  [3, 0.25, "F6"], [3.25, 0.25, "D6"], [3.5, 0.25, "A5"], [3.75, 0.25, "F5"],
];
const C_BASS_ROOTS = ["C3", "C3", "D3", "D3", "C3", "C3", "G2", "G2", "C3", "C3", "F2", "F2", "G2", "G2", "C3", "C3"];

/* ---- assemble the timeline ---- */
let t = 0;

/* intro 0-8s: sparse, kick on beat 1, bass pickup, rising arp into A */
for (let i = 0; i < 8; i++) {
  if (i % 4 === 0) drums.push({ t: t + i * BEAT, kind: "kick" });
  if (i >= 4 && i % 2 === 1) drums.push({ t: t + i * BEAT, kind: "hat" });
}
pushNote(bass, t + 4 * BEAT, BEAT, "C3");
pushNote(bass, t + 5 * BEAT, BEAT, "E3");
pushNote(bass, t + 6 * BEAT, BEAT, "G3");
pushNote(bass, t + 7 * BEAT, BEAT, "B3");
// rising arp lead-in
["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6"].forEach((n, i) => {
  pushNote(lead, t + (6 + i * 0.125) * BEAT, 0.12 * BEAT, n, 0.8);
});
t += 8;

/* helper: add a 16-beat section from melody patterns */
function addPattern(melody, harmony, bassRoots, opts = {}) {
  const sectionStart = t;
  for (const [beat, len, note] of melody) {
    pushNote(lead, sectionStart + beat * BEAT, len * BEAT * 0.92, note, 1);
  }
  if (harmony) {
    for (const [beat, len, note] of harmony) {
      pushNote(harm, sectionStart + beat * BEAT, len * BEAT * 0.9, note, 0.7);
    }
  }
  // bass: 8th-note pump on roots
  bassRoots.forEach((root, bar) => {
    for (let e = 0; e < 8; e++) {
      const beatOff = bar * 4 + e * 0.5;
      pushNote(bass, sectionStart + beatOff * BEAT, 0.42 * BEAT, root, 0.9);
    }
  });
  // drums: four-on-floor + snare 2/4 + hats
  const beatsTotal = bassRoots.length * 4;
  for (let b = 0; b < beatsTotal; b++) {
    const bt = sectionStart + b * BEAT;
    drums.push({ t: bt, kind: "kick" });
    if (b % 2 === 1) drums.push({ t: bt, kind: "snare" });
    if (opts.hats !== false && b % 1 === 0) drums.push({ t: bt + BEAT / 2, kind: "hat" });
  }
  t += beatsTotal * BEAT;
}

/* A (8-24s) */
addPattern(A_MELODY, A_HARMONY, A_BASS_ROOTS);
/* A' (24-40s): same, no harmony */
addPattern(A_MELODY, null, A_BASS_ROOTS);
/* B bridge (40-56s): hats off, moodier */
addPattern(B_MELODY, null, B_BASS_ROOTS, { hats: false });
/* A'' (56-72s): full */
addPattern(A_MELODY, A_HARMONY, A_BASS_ROOTS);
/* C climax (72-88s): fast run x2 */
addPattern(C_MELODY, null, C_BASS_ROOTS);
addPattern(C_MELODY, null, C_BASS_ROOTS);
/* C tail: big chord (88-92s) */
pushNote(lead, t, 3.5, "C6", 1);
pushNote(harm, t, 3.5, "G5", 0.8);
pushNote(harm, t, 3.5, "E5", 0.8);
pushNote(bass, t, 3.5, "C3", 0.9);
t += 4;

/* outro (92-112s): fade arps, heartbeat kick slowing */
for (let i = 0; i < 20; i++) {
  const nt = t + i * BEAT;
  if (i % 4 === 0) drums.push({ t: nt, kind: "kick" });
  const arp = ["C5", "E5", "G5", "C6"][i % 4];
  const vel = Math.max(0.15, 1 - i / 22);
  pushNote(harm, nt, 0.45 * BEAT, arp, vel * 0.6);
}
t += 20 * BEAT;

console.log("timeline ends at", t.toFixed(1), "s");

/* ---- synthesize ---- */
const totalSamples = Math.ceil(TOTAL * SR);
const out = new Float32Array(totalSamples);

function square(freq, phase) {
  return ((phase * freq) % 1) < 0.5 ? 1 : -1;
}
function triangle(freq, phase) {
  const p = (phase * freq) % 1;
  return 4 * Math.abs(p - 0.5) - 1;
}

/* envelope: quick attack, decay to sustain, release */
function env(tRel, dur, vel) {
  if (tRel < 0 || tRel > dur) return 0;
  const a = 0.008;
  const r = Math.min(0.05, dur * 0.3);
  if (tRel < a) return vel * (tRel / a);
  if (tRel > dur - r) return vel * Math.max(0, (dur - tRel) / r);
  return vel * 0.8 + vel * 0.2 * Math.exp(-(tRel - a) * 2);
}

function renderNotes(track, waveFn, gain) {
  for (const n of track) {
    const start = Math.floor(n.t * SR);
    const len = Math.floor(n.dur * SR);
    for (let i = 0; i < len; i++) {
      const idx = start + i;
      if (idx >= totalSamples) break;
      const tRel = i / SR;
      // slight vibrato on the lead
      const vib = waveFn === square ? 1 + 0.004 * Math.sin(2 * Math.PI * 6 * tRel) : 1;
      out[idx] += waveFn(n.freq * vib, (start + i) / SR) * env(tRel, n.dur, n.vel) * gain;
    }
  }
}

renderNotes(lead, square, 0.16);
renderNotes(harm, square, 0.09);
renderNotes(bass, triangle, 0.22);

/* drums */
function noiseAt(t0, dur, gain, decay) {
  const start = Math.floor(t0 * SR);
  const len = Math.floor(dur * SR);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx >= totalSamples) break;
    phase = (phase * 1103515245 + 12345) % 2147483648;
    const n = (phase / 1073741824) - 1;
    out[idx] += n * gain * Math.exp(-i / SR / decay);
  }
}
function kickAt(t0) {
  const start = Math.floor(t0 * SR);
  const dur = 0.18;
  const len = Math.floor(dur * SR);
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx >= totalSamples) break;
    const tt = i / SR;
    const f = 150 * Math.exp(-tt * 18) + 45;
    out[idx] += Math.sin(2 * Math.PI * f * tt) * Math.exp(-tt * 12) * 0.5;
  }
}
for (const d of drums) {
  if (d.kind === "kick") kickAt(d.t);
  else if (d.kind === "snare") noiseAt(d.t, 0.16, 0.18, 0.03);
  else if (d.kind === "hat") noiseAt(d.t, 0.05, 0.09, 0.008);
}

/* normalize + soft clip */
let peak = 0;
for (let i = 0; i < totalSamples; i++) peak = Math.max(peak, Math.abs(out[i]));
const g = 0.85 / (peak || 1);
for (let i = 0; i < totalSamples; i++) out[i] = Math.tanh(out[i] * g * 1.2);

/* global fade in/out */
for (let i = 0; i < SR * 0.5 && i < totalSamples; i++) out[i] *= i / (SR * 0.5);
const fadeStart = totalSamples - SR * 3;
for (let i = fadeStart; i < totalSamples; i++) out[i] *= Math.max(0, (totalSamples - i) / (SR * 3));

/* write WAV (16-bit stereo, duplicate channel) */
const buf = Buffer.alloc(44 + totalSamples * 4);
buf.write("RIFF", 0);
buf.writeUInt32LE(36 + totalSamples * 4, 4);
buf.write("WAVE", 8);
buf.write("fmt ", 12);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);       // PCM
buf.writeUInt16LE(2, 22);       // stereo
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write("data", 36);
buf.writeUInt32LE(totalSamples * 4, 40);
for (let i = 0; i < totalSamples; i++) {
  const v = Math.max(-1, Math.min(1, out[i]));
  const s = Math.round(v * 32767);
  buf.writeInt16LE(s, 44 + i * 4);
  buf.writeInt16LE(s, 44 + i * 4 + 2);
}
const outPath = path.join(__dirname, "..", "assets", "promo", "music.wav");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, buf);
console.log("wrote", outPath, (buf.length / 1024 / 1024).toFixed(1), "MB");
