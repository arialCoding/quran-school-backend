"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hostApi", {
  getInfo: () => ipcRenderer.invoke("host:info"),
  openBrowser: () => ipcRenderer.invoke("host:open-browser"),
  copyLanUrl: () => ipcRenderer.invoke("host:copy-url"),
  openDataFolder: () => ipcRenderer.invoke("host:open-data"),
  createBackup: () => ipcRenderer.invoke("host:backup"),
  setAutostart: (enabled) => ipcRenderer.invoke("host:set-autostart", enabled),
  quit: () => ipcRenderer.invoke("host:quit"),
  onInfoChanged: (callback) => {
    const listener = (_event, info) => callback(info);
    ipcRenderer.on("host:info-changed", listener);
    return () => ipcRenderer.removeListener("host:info-changed", listener);
  },
});
