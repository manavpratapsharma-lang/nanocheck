const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("api", {
  loadConfig:    ()  => ipcRenderer.invoke("load-config"),
  libraryRead:   ()  => ipcRenderer.invoke("library-read"),
  libraryWrite:  r   => ipcRenderer.invoke("library-write", r),
  exportRecords: a   => ipcRenderer.invoke("export", a),
  exportPdf:     p   => ipcRenderer.invoke("export-pdf", p),
  importRecords: ()  => ipcRenderer.invoke("import"),
  openExternal:  u   => ipcRenderer.invoke("open-external", u),
  materialsRead: ()  => ipcRenderer.invoke("materials-read"),
  materialsSave: a   => ipcRenderer.invoke("materials-save", a),
  materialsRemove: a => ipcRenderer.invoke("materials-remove", a),
  projectSave:   a   => ipcRenderer.invoke("project-save", a),
  projectPick:   ()  => ipcRenderer.invoke("project-pick"),
  projectOpen:   a   => ipcRenderer.invoke("project-open", a),
  claudeStatus:  ()  => ipcRenderer.invoke("claude-status"),
  claudeSave:    o   => ipcRenderer.invoke("claude-save", o),
  claudeAsk:     a   => ipcRenderer.invoke("claude-ask", a)
});
