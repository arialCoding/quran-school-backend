#!/usr/bin/env node
/**
 * Builds the frontend (separate repository) and copies its production build
 * into desktop/web so electron-builder can ship it as a resource.
 *
 * Usage:
 *   node scripts/prepare-web.mjs
 *   FRONTEND_DIR=/path/to/quran-school node scripts/prepare-web.mjs
 *   SKIP_WEB_BUILD=1 node scripts/prepare-web.mjs   # reuse an existing dist
 */

import { cpSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const candidates = [
  process.env.FRONTEND_DIR,
  path.resolve(root, "../quran-school"),
  path.resolve(root, "../../Desktop/dev/quran-school"),
].filter(Boolean);

const frontendDir = candidates.find((candidate) =>
  existsSync(path.join(candidate, "package.json")),
);

if (!frontendDir) {
  console.error(
    [
      "Frontend repository not found.",
      "Set FRONTEND_DIR to the quran-school frontend checkout, or build it",
      "manually and pass SKIP_WEB_BUILD=1 with an existing dist/ folder.",
      "",
      `Looked in:\n${candidates.map((candidate) => `  - ${candidate}`).join("\n")}`,
    ].join("\n"),
  );
  process.exit(1);
}

console.log(`Frontend: ${frontendDir}`);

if (!process.env.SKIP_WEB_BUILD) {
  if (!existsSync(path.join(frontendDir, "node_modules"))) {
    console.error(
      `Frontend dependencies are missing. Run "npm install" in ${frontendDir} first.`,
    );
    process.exit(1);
  }

  const result = spawnSync("npm", ["run", "build"], {
    cwd: frontendDir,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      // Production builds must use same-origin relative API URLs.
      VITE_API_BASE_URL: process.env.VITE_API_BASE_URL || "/api/v1",
    },
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const source = path.join(frontendDir, "dist");
if (!existsSync(path.join(source, "index.html"))) {
  console.error(`Frontend build missing at ${source}. Run "npm run build" there.`);
  process.exit(1);
}

const destination = path.join(root, "desktop", "web");
rmSync(destination, { recursive: true, force: true });
cpSync(source, destination, { recursive: true });
console.log(`Copied ${source} -> ${destination}`);
