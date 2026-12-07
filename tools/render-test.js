/* Render a short test clip (3s): frames -> raw file -> ffmpeg. */
const path = require("path");
const cp = require("child_process");
const fs = require("fs");
const FPS = 30, W = 1920, H = 1080;
const frames = 90;
const TMP = "/Users/Apple/.claude/jobs/617c3dfd/tmp";
const rawFile = path.join(TMP, "test-raw.yuv");
const out = path.join(TMP, "test-clip.mp4");

const stream = fs.createWriteStream(rawFile);
const proc = cp.spawn("node", [path.join(__dirname, "gen-frames.js")], { stdio: ["ignore", "pipe", "inherit"] });
proc.stdout.pipe(stream);
proc.on("exit", code => {
  if (code !== 0) { console.error("renderer failed:", code); process.exit(1); }
  const ff = cp.spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
    "-s", `${W}x${H}`, "-r", String(FPS), "-i", rawFile,
    "-frames:v", String(frames), "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p", out],
    { stdio: "inherit" });
  if (ff.status !== 0) process.exit(1);
  fs.unlinkSync(rawFile);
  console.log("test clip written:", out);
});
