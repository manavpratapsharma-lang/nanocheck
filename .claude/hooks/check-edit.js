// Claude Code hook: after Claude edits a file, lint it, and if it touched the
// engine or the data, rerun the unit tests. A failure is sent back to Claude
// (exit code 2) so it fixes the problem before moving on.
const { execSync } = require("child_process");
const path = require("path");

let input = "";
process.stdin.on("data", d => { input += d; });
process.stdin.on("end", () => {
  let file;
  try { file = JSON.parse(input).tool_input.file_path; } catch { process.exit(0); }
  if (!file) process.exit(0);

  const root = path.join(__dirname, "..", "..");
  const rel = path.relative(root, file).split(path.sep).join("/");
  if (rel.startsWith("..") || rel.startsWith("node_modules/")) process.exit(0);

  const run = (cmd, label) => {
    try { execSync(cmd, { cwd: root, stdio: "pipe", timeout: 120000 }); }
    catch (e) {
      const out = String(e.stdout || "") + String(e.stderr || "");
      process.stderr.write(`${label} failed after editing ${rel}:\n${out.slice(-4000)}`);
      process.exit(2);
    }
  };

  if (/\.(js|mjs)$/.test(rel)) run(`npx eslint "${rel}"`, "Lint");
  if (/^(app\/engine\.js|app\/project-crypto\.js|app\/claude\.js|classes\/|data\/[^/]+\.json$|tests\/)/.test(rel)) {
    run("npx vitest run --reporter=dot", "Unit tests");
  }
  process.exit(0);
});
