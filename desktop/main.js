"use strict";

/**
 * Headless Electron host.
 *
 * The actual application is always used through a browser:
 *  - the host machine opens http://localhost:<port>
 *  - phones/other computers open http://<lan-ip>:<port>
 *
 * Electron exists only to ship Node + Chromium + native modules in one
 * double-clickable artifact and to provide a tray/control panel.
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  shell,
  Tray,
} = require("electron");
const QRCode = require("qrcode");

const ROOT = path.join(__dirname, "..");
const IS_PACKAGED = app.isPackaged;
const APP_ID = "dz.quranschool.app";
const DEFAULT_PORT = 3000;

let tray = null;
let controlWindow = null;
let runningServer = null;
let pdfRenderer = null;
let quitting = false;
let hostInfo = {
  port: DEFAULT_PORT,
  localUrl: `http://localhost:${DEFAULT_PORT}`,
  lanUrl: null,
  lanUrls: [],
  qrDataUrl: null,
  dataDir: "",
  autostart: false,
  version: "0.0.0",
};

app.setName("Quran School");
if (process.platform === "win32") app.setAppUserModelId(APP_ID);
app.commandLine.appendSwitch("disable-gpu");
app.disableHardwareAcceleration();

function paths() {
  if (IS_PACKAGED) {
    return {
      web: path.join(process.resourcesPath, "web"),
      migrations: path.join(process.resourcesPath, "migrations"),
      fonts: path.join(process.resourcesPath, "fonts"),
      backend: path.join(ROOT, "dist", "src", "server.js"),
    };
  }

  return {
    web: path.join(ROOT, "desktop", "web"),
    migrations: path.join(ROOT, "src", "db", "migrations"),
    fonts: path.join(ROOT, "assets", "fonts"),
    backend: path.join(ROOT, "dist", "src", "server.js"),
  };
}

function dataDir() {
  return path.join(app.getPath("userData"), "data");
}

function configPath() {
  return path.join(app.getPath("userData"), "config.json");
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), "utf8"));
  } catch {
    return {};
  }
}

function writeConfig(config) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
}

function isPrivateIPv4(address) {
  return (
    address.startsWith("10.") ||
    address.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(address)
  );
}

const VIRTUAL_INTERFACE =
  /^(docker|veth|br-|virbr|vmnet|vboxnet|tun|tap|wg|zt|tailscale|utun|lo)/i;

function lanAddresses() {
  const result = [];

  for (const [name, entries] of Object.entries(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      if (!isPrivateIPv4(entry.address)) continue;
      result.push({
        name,
        address: entry.address,
        virtual: VIRTUAL_INTERFACE.test(name),
      });
    }
  }

  // Real adapters first; keep the list deduplicated.
  const seen = new Set();
  return result
    .sort((a, b) => Number(a.virtual) - Number(b.virtual))
    .filter((entry) => {
      if (seen.has(entry.address)) return false;
      seen.add(entry.address);
      return true;
    });
}

async function refreshHostInfo() {
  const adapters = lanAddresses();
  const port = runningServer ? runningServer.port : DEFAULT_PORT;
  const localUrl = `http://localhost:${port}`;
  const lanUrls = adapters.map((entry) => `http://${entry.address}:${port}`);
  const lanUrl = lanUrls[0] || null;

  let qrDataUrl = null;
  if (lanUrl) {
    try {
      qrDataUrl = await QRCode.toDataURL(lanUrl, {
        margin: 1,
        width: 280,
        color: { dark: "#0E3D2B", light: "#FFFFFF" },
      });
    } catch {
      qrDataUrl = null;
    }
  }

  hostInfo = {
    port,
    localUrl,
    lanUrl,
    lanUrls,
    adapters,
    qrDataUrl,
    dataDir: dataDir(),
    autostart: isAutostartEnabled(),
    version: app.getVersion(),
    packaged: IS_PACKAGED,
  };

  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.webContents.send("host:info-changed", hostInfo);
  }

  updateTrayMenu();
  return hostInfo;
}

function iconPath(filename) {
  return path.join(__dirname, "icons", filename);
}

function createTray() {
  try {
    const image = nativeImage.createFromPath(iconPath("tray.png"));
    tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image);
    tray.setToolTip("Quran School — host running");
    tray.on("click", showControlWindow);
    updateTrayMenu();
  } catch (error) {
    // Some minimal Linux desktops have no system tray. Keep the control panel
    // as the fallback entry point.
    console.error("Tray unavailable:", error);
    showControlWindow();
  }
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;

  const lanLabel = hostInfo.lanUrl
    ? `LAN: ${hostInfo.lanUrl}`
    : "No LAN address detected";

  const menu = Menu.buildFromTemplate([
    {
      label: "Open in browser",
      click: () => shell.openExternal(hostInfo.localUrl),
    },
    { label: "Show control panel", click: showControlWindow },
    { type: "separator" },
    { label: lanLabel, enabled: false },
    {
      label: "Copy LAN address",
      enabled: Boolean(hostInfo.lanUrl),
      click: () => {
        if (hostInfo.lanUrl) clipboard.writeText(hostInfo.lanUrl);
      },
    },
    { type: "separator" },
    {
      label: "Create backup",
      click: async () => {
        try {
          const destination = await runningServer.backup();
          shell.showItemInFolder(destination);
        } catch (error) {
          dialog.showErrorBox("Backup failed", String(error));
        }
      },
    },
    {
      label: "Open data folder",
      click: () => shell.openPath(dataDir()),
    },
    {
      label: "Run at startup",
      type: "checkbox",
      checked: hostInfo.autostart,
      click: (item) => {
        setAutostart(item.checked);
        void refreshHostInfo();
      },
    },
    { type: "separator" },
    { label: "Quit", click: () => app.quit() },
  ]);

  tray.setContextMenu(menu);
}

function createControlWindow() {
  controlWindow = new BrowserWindow({
    width: 460,
    height: 720,
    minWidth: 420,
    minHeight: 620,
    title: "Quran School — Host",
    icon: iconPath("512x512.png"),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  controlWindow.loadFile(path.join(__dirname, "control-window.html"));
  controlWindow.once("ready-to-show", () => controlWindow.show());
  controlWindow.on("closed", () => {
    controlWindow = null;
    // Without a system tray there is no way to reopen the panel, so closing it
    // means stopping the host.
    if (!tray) app.quit();
  });
}

function showControlWindow() {
  if (!controlWindow || controlWindow.isDestroyed()) {
    createControlWindow();
    return;
  }
  if (controlWindow.isMinimized()) controlWindow.restore();
  controlWindow.show();
  controlWindow.focus();
}

function linuxAutostartFile() {
  return path.join(os.homedir(), ".config", "autostart", "quran-school.desktop");
}

function isAutostartEnabled() {
  if (process.platform === "win32") {
    return app.getLoginItemSettings().openAtLogin;
  }
  if (process.platform === "linux") {
    return fs.existsSync(linuxAutostartFile());
  }
  return false;
}

function setAutostart(enabled) {
  try {
    if (process.platform === "win32") {
      app.setLoginItemSettings({
        openAtLogin: enabled,
        path: process.execPath,
        args: ["--hidden"],
      });
      return;
    }

    if (process.platform === "linux") {
      const file = linuxAutostartFile();
      if (!enabled) {
        fs.rmSync(file, { force: true });
        return;
      }

      const executable = process.env.APPIMAGE || app.getPath("exe");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(
        file,
        [
          "[Desktop Entry]",
          "Type=Application",
          "Name=Quran School Host",
          `Exec="${executable}"`,
          "X-GNOME-Autostart-enabled=true",
          "Terminal=false",
          "",
        ].join("\n"),
      );
    }
  } catch (error) {
    dialog.showErrorBox("Could not update startup setting", String(error));
  }
}

function registerIpc() {
  ipcMain.handle("host:info", () => hostInfo);
  ipcMain.handle("host:open-browser", () => shell.openExternal(hostInfo.localUrl));
  ipcMain.handle("host:copy-url", () => {
    if (!hostInfo.lanUrl) return false;
    clipboard.writeText(hostInfo.lanUrl);
    return true;
  });
  ipcMain.handle("host:open-data", () => shell.openPath(dataDir()));
  ipcMain.handle("host:backup", async () => {
    const destination = await runningServer.backup();
    shell.showItemInFolder(destination);
    return destination;
  });
  ipcMain.handle("host:set-autostart", async (_event, enabled) => {
    setAutostart(Boolean(enabled));
    await refreshHostInfo();
    return hostInfo.autostart;
  });
  ipcMain.handle("host:quit", () => app.quit());
}

async function bootstrap() {
  const filePaths = paths();

  if (!fs.existsSync(filePaths.backend)) {
    throw new Error(
      `Backend build not found at ${filePaths.backend}. Run "npm run build" first.`,
    );
  }

  process.env.NODE_ENV = "production";
  process.env.HOST = "0.0.0.0";
  process.env.DATA_DIR = dataDir();
  // Ignore any developer .env DATABASE_PATH: desktop data must live in the
  // OS app-data folder so uninstall/reinstall keeps it.
  process.env.DATABASE_PATH = path.join(dataDir(), "quran-school.db");
  process.env.WEB_DIR = filePaths.web;
  process.env.MIGRATIONS_DIR = filePaths.migrations;
  process.env.REPORT_FONTS_DIR = filePaths.fonts;
  process.env.LOG_LEVEL = process.env.LOG_LEVEL || "info";
  delete process.env.CHROMIUM_PATH;

  const configuredPort = Number(readConfig().port);
  const savedPort =
    Number.isInteger(configuredPort) && configuredPort > 0 && configuredPort < 65536
      ? configuredPort
      : DEFAULT_PORT;
  process.env.PORT = String(savedPort);

  // Required only after the environment above is in place: config/env.ts
  // reads process.env at import time.
  const { startServer } = require(filePaths.backend);
  const { createElectronPdfRenderer } = require("./pdf-renderer");

  pdfRenderer = createElectronPdfRenderer();

  runningServer = await startServer({
    port: savedPort,
    portFallback: 10,
    pdfRenderer,
  });

  if (runningServer.port !== savedPort) {
    writeConfig({ ...readConfig(), port: runningServer.port });
  }

  await refreshHostInfo();
  registerIpc();
  createTray();

  if (process.argv.includes("--hidden")) {
    return;
  }

  // The app is browser-first: open the host URL immediately. A machine without
  // a default browser must not prevent the server from running.
  try {
    await shell.openExternal(hostInfo.localUrl);
  } catch (error) {
    console.error("Could not open the default browser:", error);
  }

  // Show the control panel on first launch so the LAN address is easy to find.
  if (!readConfig().onboarded) {
    writeConfig({ ...readConfig(), onboarded: true });
    showControlWindow();
  }
}

async function shutdown() {
  try {
    if (runningServer) await runningServer.close();
  } catch (error) {
    console.error("Error stopping the server:", error);
  }

  if (tray && !tray.isDestroyed()) {
    tray.destroy();
    tray = null;
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => showControlWindow());

  app.whenReady().then(bootstrap).catch((error) => {
    dialog.showErrorBox(
      "Quran School could not start",
      `${error && error.message ? error.message : String(error)}\n\nLogs: ${dataDir()}`,
    );
    app.exit(1);
  });

  // Keep running when the control panel is closed; the server must stay up.
  app.on("window-all-closed", () => {});

  app.on("before-quit", (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    void shutdown().finally(() => app.exit(0));
  });
}
