"use strict";

const { app, BrowserWindow, Menu } = require("electron");
const path = require("node:path");

function createWindow() {
  Menu.setApplicationMenu(null);
  const window = new BrowserWindow({
    title: "В дороге",
    width: 1380,
    height: 860,
    minWidth: 720,
    minHeight: 480,
    backgroundColor: "#f5f0e2",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.loadFile(path.join(__dirname, "..", "index.html"));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(createWindow);
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
