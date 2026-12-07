/* Render a short test clip (3s) through the frame pipeline. */
const path = require("path");
const cp = require("child_process");
const FPS = 30, W = 1920, H = 1080;
const frames = 90;
const proc = cp.spawn("node", [path.join(__dirname, "gen-frames.js")], { stdio: ["ignore", "pipe", "inherit"] });
const out = path.join("/Users/Apple/.claude/jobs/617c3dfd/tmp", "test-clip.mp4");
const ffmpeg = cp.spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", W + "x" + H, "-r", FPS, "-i", "-",
  "-frames:v", String(frames), "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p", out], { stdio: ["pipe", "inherit", "inherit"] });
let got = 0;
proc.stdout.on("data", chunk => {
  got += chunk.length;
  ffmpeg.stdin.write(chunk);
});
proc.stdout.on("end", () => ffmpeg.stdin.end());
proc.on("exit", code => { if (code !== 0) { console.error("renderer failed", code); process.exit(1); } });
ffmpeg.on("exit", code => {
  if (code === 0) console.log("test clip written:", out, "(" + (got / (W * H * 3)).toFixed(0) + " frames piped)");
  else process.exit(1);
});
