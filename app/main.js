const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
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
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, "index.html"));
  return win;
}

app.whenReady().then(() => {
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
  materials: readJson(path.join(ROOT, "data", "materials.json"), { materials: {} }).materials,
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
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true, javascript: false } });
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

ipcMain.handle("open-external", (_e, url) => shell.openExternal(url));
