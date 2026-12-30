import * as electron from "electron";
import path from "path";
import { registerIPC } from "./ipcHandlers";
const { app, BrowserWindow } = electron;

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
      webSecurity: false,
    },
  });

  if (isDev) {
    const devPort = Number(process.env.VITE_PORT) || 5173;
    mainWindow.loadURL(`http://localhost:${devPort}`);
    mainWindow.webContents.openDevTools();
  } else {
    const indexPath = path.join(process.resourcesPath, "app", "dist-react", "index.html");
    console.log("Loading index.html from:", indexPath);
    mainWindow.loadFile(indexPath);
  }
}

app.whenReady().then(() => {
  registerIPC();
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