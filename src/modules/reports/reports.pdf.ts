import { existsSync } from "node:fs";
import type { Browser } from "puppeteer-core";
import { env } from "../../config/env";

export interface PdfRenderer {
  render(html: string, footerTemplate: string): Promise<Buffer>;
  close?(): Promise<void>;
}

let browserPromise: Promise<Browser> | null = null;

function chromiumCandidates(): string[] {
  return [
    env.CHROMIUM_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/opt/google/chrome/chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter((value): value is string => Boolean(value));
}

function findChromium(): string {
  const executablePath = chromiumCandidates().find((candidate) => existsSync(candidate));
  if (!executablePath) {
    throw new Error(
      "Chromium/Chrome was not found for PDF export. Set CHROMIUM_PATH to a browser executable.",
    );
  }
  return executablePath;
}

async function launchBrowser(): Promise<Browser> {
  // Loaded lazily so the packaged desktop build (which injects its own
  // Electron renderer) never needs Puppeteer at runtime.
  const puppeteer: typeof import("puppeteer-core") = require("puppeteer-core");

  const browser = await puppeteer.launch({
    executablePath: findChromium(),
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--font-render-hinting=none",
      "--hide-scrollbars",
    ],
  });

  // Do not keep the Node process alive just because the browser is running.
  browser.process()?.unref();
  browser.on("disconnected", () => {
    browserPromise = null;
  });

  return browser;
}

async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = launchBrowser().catch((error: unknown) => {
      browserPromise = null;
      throw error;
    });
  }

  const browser = await browserPromise;
  if (!browser.connected) {
    browserPromise = null;
    return getBrowser();
  }
  return browser;
}

export async function renderHtmlToPdf(
  html: string,
  footerTemplate: string,
): Promise<Buffer> {
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
    await page.evaluate("document.fonts.ready");

    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: "<div></div>",
      footerTemplate,
      margin: {
        top: "16mm",
        right: "14mm",
        bottom: "20mm",
        left: "14mm",
      },
    });

    return Buffer.from(pdf);
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** Close the shared browser. Useful for tests and graceful shutdown. */
export async function closePdfBrowser(): Promise<void> {
  const pending = browserPromise;
  browserPromise = null;
  if (!pending) return;

  try {
    const browser = await pending;
    await browser.close();
  } catch {
    // The browser may already have exited; nothing to clean up.
  }
}

/**
 * Default renderer for server/Docker deployments. Desktop shells inject their
 * own implementation (Electron ships Chromium, so no system browser is needed).
 */
export const puppeteerPdfRenderer: PdfRenderer = {
  render: renderHtmlToPdf,
  close: closePdfBrowser,
};
