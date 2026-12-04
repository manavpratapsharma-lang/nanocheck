const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("api", {
  loadConfig:    ()  => ipcRenderer.invoke("load-config"),
  libraryRead:   ()  => ipcRenderer.invoke("library-read"),
  libraryWrite:  r   => ipcRenderer.invoke("library-write", r),
  exportRecords: a   => ipcRenderer.invoke("export", a),
  exportPdf:     p   => ipcRenderer.invoke("export-pdf", p),
  importRecords: ()  => ipcRenderer.invoke("import"),
  openExternal:  u   => ipcRenderer.invoke("open-external", u)
});
