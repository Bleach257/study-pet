/* Final assembly: render all frames (pipe) + mix music + sfx into studypet-promo.mp4.
 * Audio event timeline is documented in gen-sfx.js's header comments.
 */
const path = require("path");
const cp = require("child_process");
const fs = require("fs");

const FPS = 30, W = 1920, H = 1080;
const OUT = path.join(__dirname, "..", "assets", "promo", "studypet-promo.mp4");
const TMP = "/Users/Apple/.claude/jobs/617c3dfd/tmp";

const sfxDir = path.join(__dirname, "..", "assets", "promo", "sfx");
const events = [
  ["pop", 0.5],
  ["pop", 2.0], ["pop", 2.22], ["pop", 2.44], ["pop", 2.66], ["pop", 2.88], ["pop", 3.1], ["pop", 3.32], ["pop", 3.54],
  ["swoosh", 4.5],
  ["meow", 5.5],
  ["pop", 8.5],
  ["pop", 10.2], ["pop", 10.9], ["pop", 11.6], ["pop", 12.3],
  ["ding-soft", 13],
  ["impact", 15],
  ["powerup", 15.5],
  ["ding", 24.5], ["ding", 24.9], ["ding", 25.3],
  ["swoosh", 27],
  ["meow", 30],
  ["clock-tick", 40], ["clock-tick", 41.5], ["clock-tick", 43], ["clock-tick", 44.5],
  ["stomach-growl", 48],
  ["alarm", 52],
  ["pop", 56.5], ["pop", 56.85], ["pop", 57.2],
  ["alarm", 62],
  ["fanfare", 66],
  ["powerup", 72],
  ["powerup", 76],
  ["success", 80],
  ["impact", 88], ["fanfare", 88.1],
  ["swoosh", 92],
  ["ding", 96],
  ["meow", 100],
];

console.log("step 1: rendering video frames...");
const frameProc = cp.spawn("node", [path.join(__dirname, "gen-frames.js")], { stdio: ["ignore", "pipe", "inherit"] });
const silentVid = path.join(TMP, "promo-silent.mp4");
const ffVid = cp.spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
  "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-",
  "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", silentVid],
  { stdio: ["pipe", "inherit", "inherit"] });

let ffmpegAlive = true;
ffVid.stdin.on("error", () => { ffmpegAlive = false; frameProc.kill("SIGKILL"); });
frameProc.stdout.on("data", c => {
  if (ffmpegAlive && ffVid.stdin.writable) ffVid.stdin.write(c);
});
frameProc.stdout.on("end", () => { if (ffmpegAlive) ffVid.stdin.end(); });
frameProc.on("exit", code => { if (code !== 0 && ffmpegAlive) { console.error("frame renderer failed:", code); process.exit(1); } });

ffVid.on("exit", code => {
  if (code !== 0) { console.error("silent video encode failed:", code); process.exit(1); }
  console.log("step 2: mixing audio...");

  const musicPath = path.join(__dirname, "..", "assets", "promo", "music.wav");
  const args = ["-y", "-loglevel", "error", "-i", silentVid, "-i", musicPath];
  for (const [name] of events) args.push("-i", path.join(sfxDir, name + ".wav"));

  const delays = events.map(([name, t], i) => {
    const ms = Math.round(t * 1000);
    return `[${i + 2}:a]adelay=${ms}|${ms}[d${i}]`;
  });
  const pads = events.map((_, i) => `[d${i}]`);
  /* music at -9dB (background bed), sfx at -3dB (punchy but not loud) */
  const graph = `${delays.join(";")};${pads.join("")}amix=inputs=${events.length}:normalize=0,volume=0.7[sfx];[1:a]volume=0.35[mus];[mus][sfx]amix=inputs=2:normalize=0,alimiter=limit=0.7[aud]`;

  args.push("-filter_complex", graph, "-map", "0:v", "-map", "[aud]", "-t", "110",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", OUT);

  const ff = cp.spawn("ffmpeg", args, { stdio: ["ignore", "inherit", "inherit"] });
  ff.on("exit", code => {
    if (code !== 0) { console.error("audio mix failed:", code); process.exit(1); }
    const size = fs.statSync(OUT).size;
    console.log(`done: ${OUT} (${(size / 1024 / 1024).toFixed(1)} MB)`);
  });
});
