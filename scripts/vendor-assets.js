// Copies the fonts and icons NanoCheck uses out of node_modules into app/,
// so the app looks the same on every computer with no internet connection.
// Run after changing font weights or adding an icon: npm run vendor
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const nm = p => path.join(ROOT, "node_modules", p);
const out = p => path.join(ROOT, "app", p);

const FONTS = [
  ["@fontsource/atkinson-hyperlegible-next", "atkinson-hyperlegible-next", [400, 600, 700]],
  ["@fontsource/atkinson-hyperlegible-mono", "atkinson-hyperlegible-mono", [400, 600]]
];
const ICONS = ["play", "bookmark-plus", "flask-conical", "file-down", "save", "folder-open",
  "eraser", "sparkles", "settings", "lock"];

fs.mkdirSync(out("fonts"), { recursive: true });
fs.mkdirSync(out("icons"), { recursive: true });

for (const [pkg, base, weights] of FONTS) {
  for (const w of weights) {
    const f = `${base}-latin-${w}-normal.woff2`;
    fs.copyFileSync(nm(`${pkg}/files/${f}`), out(`fonts/${f}`));
  }
  fs.copyFileSync(nm(`${pkg}/LICENSE`), out(`fonts/${base}-OFL.txt`));
}
for (const name of ICONS) fs.copyFileSync(nm(`lucide-static/icons/${name}.svg`), out(`icons/${name}.svg`));
fs.copyFileSync(nm("lucide-static/LICENSE"), out("icons/LUCIDE-LICENSE.txt"));
console.log(`vendored ${FONTS.reduce((a, f) => a + f[2].length, 0)} font files and ${ICONS.length} icons`);
