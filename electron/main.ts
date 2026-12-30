import * as electron from "electron";
import path from "path";
import { registerIPC } from "./ipcHandlers";
const { app, BrowserWindow } = electron;

import { resolveProfile, saveLocation, validateDestination } from "./profile";
import fs from "fs";
const override = app.commandLine.getSwitchValue("user-data-dir");
const locationFile = path.join(
  override || app.getPath("appData"),
  "PMG-location.json",
);
try {
  const folder = resolveProfile(
    locationFile,
    override || app.getPath("userData"),
  );
  app.setPath("userData", folder);
  app.setPath("sessionData", folder);
} catch (error) {
  electron.dialog.showErrorBox(
    "PMG storage unavailable",
    String(error) +
      "\nCheck the drive and reopen PMG. The original profile is retained.",
  );
  app.exit(1);
}
if (!app.requestSingleInstanceLock()) app.quit();
electron.ipcMain.handle("profile:path", () => app.getPath("userData"));
electron.ipcMain.handle("profile:move", async () => {
  const result = await electron.dialog.showOpenDialog({
    title: "Copy PMG data and restart in an empty folder",
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled) return;
  const target = fs.realpathSync(result.filePaths[0]);
  const current = app.getPath("userData");
  validateDestination(current, target);
  saveLocation(locationFile, current, target);
  app.relaunch();
  app.quit();
});
const isDev = !app.isPackaged;

let mainWindow: Electron.BrowserWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: "hiddenInset",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  if (isDev) {
    const devPort = Number(process.env.VITE_PORT) || 5173;
    mainWindow.loadURL(`http://localhost:${devPort}`);
    mainWindow.webContents.openDevTools();
  } else {
    const indexPath = path.join(
      process.resourcesPath,
      "app",
      "dist-react",
      "index.html",
    );
    console.log("Loading index.html from:", indexPath);
    mainWindow.loadFile(indexPath);
  }
}

app.whenReady().then(() => {
  registerIPC();
  const {
    backupDatabase,
    autosaveWorkspace,
  } = require("../backend/services/workspaceService");
  const { getDB } = require("../backend/database/database");
  getDB();
  setInterval(autosaveWorkspace, 60000).unref();
  setInterval(() => {
    try {
      backupDatabase(true);
    } catch (error) {
      console.error(error);
    }
  }, 3600000).unref();
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
