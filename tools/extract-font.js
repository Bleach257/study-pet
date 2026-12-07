const fs = require("fs");
const src = fs.readFileSync(require("path").join(__dirname, "gen-banner.js"), "utf8");
const m = src.match(/const FONT = (\{[\s\S]*?\});\s*\n/);
if (!m) { console.error("not found"); process.exit(1); }
const FONT = eval("(" + m[1] + ")");
fs.writeFileSync(require("path").join(__dirname, "font.json"), JSON.stringify(FONT));
console.log("font.json written, glyphs:", Object.keys(FONT).length);
