// Runs Electronegativity (Doyensec's Electron security scanner) and fails if it
// finds anything that has not been reviewed and accepted below.
// Run with: npm run security
const { execSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ELECTRON = require("electron/package.json").version;

// Findings that were looked at by a person and are fine as they are. Each one
// says why. Anything new fails the scan until it is fixed or added here.
const ACCEPTED = {
  AVAILABLE_SECURITY_FIXES_GLOBAL_CHECK: "Informational reminder. Dependabot keeps Electron current.",
  CSP_GLOBAL_CHECK: "The policy is default-src 'self' with connect-src, object-src, base-uri and form-action all 'none'. The scanner flags any CSP for manual review.",
  PRELOAD_JS_CHECK: "The preload exposes only named ipcRenderer.invoke calls through contextBridge, never ipcRenderer itself.",
  OPEN_EXTERNAL_JS_CHECK: "Every call goes through isSafeExternal in main.js: https only, fixed host allowlist, no credentials in the URL."
};

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "eneg-")), "report.csv");
execSync(`npx -y @doyensec/electronegativity -i app -e ${ELECTRON} -o "${out}"`, { stdio: "ignore", cwd: path.join(__dirname, "..") });

const rows = fs.readFileSync(out, "utf8").trim().split("\n").slice(1)
  .map(l => l.split(",")).map(c => ({ issue: c[0], severity: c[1].replace(/"/g, ""), file: c[3], at: c[4] }));

const unexpected = rows.filter(r => !ACCEPTED[r.issue]);
console.log(`Electronegativity on Electron ${ELECTRON}: ${rows.length} findings, ${rows.length - unexpected.length} reviewed and accepted.`);
for (const r of unexpected) console.log(`  NEW  ${r.severity}  ${r.issue}  ${r.file}:${r.at}`);
process.exit(unexpected.length ? 1 : 0);
