const { app, BrowserWindow, ipcMain, dialog, shell, session, safeStorage } = require("electron");
const projectCrypto = require("./project-crypto.js");
const claude = require("./claude.js");
const path = require("path");
const fs = require("fs");

const ROOT = path.join(__dirname, "..");
const userFile = () => path.join(app.getPath("userData"), "library.json");

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fallback; }
}

function loadClasses() {
  const dir = path.join(ROOT, "classes");
  return fs.readdirSync(dir).filter(f => f.endsWith(".json"))
    .map(f => readJson(path.join(dir, f), null)).filter(Boolean)
    .sort((a, b) => (a.status === b.status ? a.label.localeCompare(b.label)
                     : a.status === "populated" ? -1 : b.status === "populated" ? 1
                     : a.status === "partial" ? -1 : 1));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1240, height: 880, minWidth: 940, minHeight: 640,
    backgroundColor: "#f6f5f1",
    title: "NanoCheck",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      disableBlinkFeatures: "Auxclick",
      spellcheck: false
    }
  });
  lockDown(win.webContents);
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, "index.html"));
  return win;
}

// Security: the app only ever shows its own bundled pages. Any attempt to
// navigate away, open a new window, attach a webview or ask for a browser
// permission (camera, location, notifications) is refused.
function lockDown(contents) {
  contents.on("will-navigate", (e, url) => { if (!url.startsWith("file://")) e.preventDefault(); });
  contents.on("will-redirect", (e) => e.preventDefault());
  contents.on("will-attach-webview", (e) => e.preventDefault());
  contents.setWindowOpenHandler(({ url }) => { openSafe(url); return { action: "deny" }; });
}

// Only web links to known reference sites are handed to the system browser.
const EXTERNAL_HOSTS = new Set(["doi.org", "www.ebi.ac.uk", "github.com", "pubmed.ncbi.nlm.nih.gov",
  "console.anthropic.com", "www.anthropic.com", "docs.claude.com"]);
function isSafeExternal(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && EXTERNAL_HOSTS.has(u.hostname) && !u.username && !u.password;
  } catch { return false; }
}
function openSafe(url) { if (isSafeExternal(url)) shell.openExternal(url); }

app.on("web-contents-created", (_e, contents) => lockDown(contents));

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

ipcMain.handle("load-config", () => ({
  // best-evidenced classes first, so the default selection is the one that
  // can actually fail a recipe rather than whichever file sorts first
  classes: loadClasses().sort((a, b) => {
    const rank = { validated: 0, provisional: 1, partial: 2, "awaiting-data": 3 };
    const d = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
    return d !== 0 ? d : String(a.label).localeCompare(String(b.label));
  }),
  // Materials the user added themselves sit on top of the shipped table, so a
  // recipe is never blocked just because an excipient is not one of ours.
  // They are marked user:true so the app can show where a value came from.
  materials: { ...readJson(path.join(ROOT, "data", "materials.json"), { materials: {} }).materials,
               ...readUserMaterials() },
  rules: readJson(path.join(ROOT, "data", "rules.json"), { rules: [] }),
  drugs: readJson(path.join(ROOT, "data", "drugs.json"), { drugs: {} }),
  version: readJson(path.join(ROOT, "package.json"), {}).version || "0.0.0"
}));

ipcMain.handle("export-pdf", async (_e, { html, suggested }) => {
  const { dialog, BrowserWindow } = require("electron");
  const res = await dialog.showSaveDialog({
    title: "Save report",
    defaultPath: suggested || "nanocheck-report.pdf",
    filters: [{ name: "PDF", extensions: ["pdf"] }]
  });
  if (res.canceled || !res.filePath) return { ok: false, cancelled: true };

  // Render in a hidden window so the report is laid out for paper rather than
  // being a screenshot of the app.
  const win = new BrowserWindow({ show: false, webPreferences: {
    offscreen: true, javascript: false, contextIsolation: true, nodeIntegration: false,
    sandbox: true, disableBlinkFeatures: "Auxclick"
  } });
  try {
    await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
    const pdf = await win.webContents.printToPDF({
      pageSize: "A4",
      printBackground: true,
      margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 }
    });
    fs.writeFileSync(res.filePath, pdf);
    return { ok: true, filePath: res.filePath };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  } finally {
    win.destroy();
  }
});

/* ---------- materials the user adds ---------- */
function userMaterialsFile() { return path.join(app.getPath("userData"), "materials.json"); }

function readUserMaterials() {
  const raw = readJson(userMaterialsFile(), {});
  const out = {};
  for (const [name, m] of Object.entries(raw)) {
    if (!name || typeof m !== "object" || m === null) continue;
    out[name] = {
      hlb: Number.isFinite(m.hlb) ? m.hlb : null,
      density: Number.isFinite(m.density) && m.density > 0 ? m.density : null,
      tc_c: Number.isFinite(m.tc_c) ? m.tc_c : null,
      mp_c: Number.isFinite(m.mp_c) ? m.mp_c : null,
      state: ["solid", "liquid", "semisolid"].includes(m.state) ? m.state : "solid",
      aliases: Array.isArray(m.aliases) ? m.aliases.filter(x => typeof x === "string").slice(0, 8) : [],
      source: typeof m.source === "string" ? m.source.slice(0, 300) : "",
      user: true
    };
  }
  return out;
}

ipcMain.handle("materials-read", () => readUserMaterials());

ipcMain.handle("materials-save", (_e, { name, material }) => {
  const clean = String(name || "").trim();
  if (clean.length < 2 || clean.length > 80) {
    return { ok: false, error: "Give the material a name between 2 and 80 characters." };
  }
  const shipped = readJson(path.join(ROOT, "data", "materials.json"), { materials: {} }).materials;
  if (shipped[clean]) {
    return { ok: false, error: clean + " is already on the built-in list, so it cannot be redefined here." };
  }
  const all = readUserMaterials();
  all[clean] = material;
  fs.mkdirSync(path.dirname(userMaterialsFile()), { recursive: true });
  fs.writeFileSync(userMaterialsFile(), JSON.stringify(all, null, 1));
  return { ok: true, materials: readUserMaterials() };
});

ipcMain.handle("materials-remove", (_e, { name }) => {
  const all = readUserMaterials();
  if (!(name in all)) return { ok: false, error: "That material was not one you added." };
  delete all[name];
  fs.writeFileSync(userMaterialsFile(), JSON.stringify(all, null, 1));
  return { ok: true, materials: readUserMaterials() };
});

ipcMain.handle("library-read", () => readJson(userFile(), []));
ipcMain.handle("library-write", (_e, records) => {
  fs.mkdirSync(path.dirname(userFile()), { recursive: true });
  fs.writeFileSync(userFile(), JSON.stringify(records, null, 1));
  return true;
});

ipcMain.handle("export", async (_e, { records, suggested }) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    defaultPath: suggested,
    filters: [{ name: "JSON", extensions: ["json"] }, { name: "CSV", extensions: ["csv"] }]
  });
  if (canceled || !filePath) return { ok: false };
  const isCsv = filePath.toLowerCase().endsWith(".csv");
  if (isCsv) {
    const cols = ["saved_at","carrier_class","outcome","size_nm","pdi","zeta_mv","ee_pct","verdict","recipe_json","notes"];
    const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [cols.join(",")].concat(records.map(r => cols.map(c =>
      esc(c === "recipe_json" ? JSON.stringify(r.recipe) : r[c])).join(",")));
    fs.writeFileSync(filePath, lines.join("\n"));
  } else {
    fs.writeFileSync(filePath, JSON.stringify({
      schema: "nanocheck-submission/1",
      licence: "CC0-1.0",
      exported_at: new Date().toISOString(),
      records
    }, null, 1));
  }
  return { ok: true, filePath };
});

ipcMain.handle("import", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ["openFile"], filters: [{ name: "JSON", extensions: ["json"] }]
  });
  if (canceled || !filePaths[0]) return { ok: false };
  const d = readJson(filePaths[0], null);
  if (!d) return { ok: false, error: "could not parse that file" };
  return { ok: true, records: Array.isArray(d) ? d : (d.records || []) };
});

ipcMain.handle("open-external", (_e, url) => {
  if (!isSafeExternal(url)) return { ok: false, error: "Blocked a link to an unrecognised site." };
  shell.openExternal(url);
  return { ok: true };
});

/* ---------- project files (.nanocheck), optionally password protected ---------- */
const PROJECT_FILTERS = [{ name: "NanoCheck project", extensions: ["nanocheck"] }];

ipcMain.handle("project-save", async (_e, { project, password, suggested }) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: "Save project", defaultPath: suggested || "recipe.nanocheck", filters: PROJECT_FILTERS
  });
  if (canceled || !filePath) return { ok: false, cancelled: true };
  try {
    const text = await projectCrypto.seal({ ...project, app_version: app.getVersion() }, password || null);
    fs.writeFileSync(filePath, text, { mode: 0o600 });
    return { ok: true, filePath, locked: !!password };
  } catch (err) {
    return { ok: false, error: "Could not save the project: " + String(err && err.message || err) };
  }
});

// Opening is two steps so the password is only asked for when the file needs one.
let pendingProject = null;
ipcMain.handle("project-pick", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({ properties: ["openFile"], filters: PROJECT_FILTERS });
  if (canceled || !filePaths[0]) return { ok: false, cancelled: true };
  try {
    const stat = fs.statSync(filePaths[0]);
    if (stat.size > 5 * 1024 * 1024) return { ok: false, error: "That file is too large to be a NanoCheck project." };
    const text = fs.readFileSync(filePaths[0], "utf8");
    const locked = projectCrypto.isLocked(text);
    pendingProject = { text, name: path.basename(filePaths[0]) };
    return { ok: true, locked, name: pendingProject.name };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("project-open", async (_e, { password }) => {
  if (!pendingProject) return { ok: false, error: "Choose a project file first." };
  try {
    const project = await projectCrypto.open(pendingProject.text, password || null);
    const name = pendingProject.name;
    pendingProject = null;
    return { ok: true, project, name };
  } catch (err) {
    return { ok: false, wrongPassword: err.code === "WRONG_PASSWORD", error: err.message };
  }
});

/* ---------- optional Ask Claude ---------- */
ipcMain.handle("claude-status", () => claude.status(app, safeStorage));
ipcMain.handle("claude-save", (_e, opts) => claude.save(app, safeStorage, opts || {}));
ipcMain.handle("claude-ask", (_e, { ctx, question }) => claude.ask(app, safeStorage, ctx, question));
