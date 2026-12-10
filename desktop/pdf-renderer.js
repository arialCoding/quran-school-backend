"use strict";

const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { BrowserWindow } = require("electron");

const MM_TO_INCH = 1 / 25.4;

/**
 * Renders report HTML to PDF using the Chromium that Electron already ships.
 * This removes the "install Google Chrome / Chromium" dependency from the
 * packaged application (Docker/server builds keep using Puppeteer).
 */
function createElectronPdfRenderer() {
  let window = null;
  let tempDir = null;
  let queue = Promise.resolve();
  let fileCounter = 0;

  function ensureWindow() {
    if (window && !window.isDestroyed()) return window;

    window = new BrowserWindow({
      show: false,
      width: 1024,
      height: 768,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        javascript: true,
      },
    });

    window.on("closed", () => {
      window = null;
    });

    return window;
  }

  async function reportFile(html) {
    if (!tempDir) {
      tempDir = await fs.mkdtemp(
        path.join(os.tmpdir(), "quran-school-pdf-"),
      );
    }

    fileCounter += 1;
    const file = path.join(
      tempDir,
      `report-${Date.now()}-${fileCounter}.html`,
    );
    await fs.writeFile(file, html, "utf8");
    return file;
  }

  async function renderOnce(html, footerTemplate) {
    const browserWindow = ensureWindow();
    const file = await reportFile(html);

    try {
      await browserWindow.loadFile(file);
      await browserWindow.webContents.executeJavaScript(
        "document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true",
        true,
      );

      return await browserWindow.webContents.printToPDF({
        pageSize: "A4",
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: "<div></div>",
        footerTemplate,
        preferCSSPageSize: false,
        margins: {
          top: 16 * MM_TO_INCH,
          right: 14 * MM_TO_INCH,
          bottom: 20 * MM_TO_INCH,
          left: 14 * MM_TO_INCH,
        },
      });
    } finally {
      await fs.unlink(file).catch(() => undefined);
    }
  }

  return {
    render(html, footerTemplate) {
      // printToPDF must not run concurrently on the same webContents.
      const result = queue.then(() => renderOnce(html, footerTemplate));
      queue = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },

    async close() {
      if (window && !window.isDestroyed()) {
        window.destroy();
      }
      window = null;
      await queue.catch(() => undefined);

      if (tempDir) {
        await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
        tempDir = null;
      }
    },
  };
}

module.exports = { createElectronPdfRenderer };
