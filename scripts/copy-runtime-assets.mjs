#!/usr/bin/env node
/**
 * Makes dist/ self-contained: TypeScript only emits .js files, but the server
 * also needs the SQL migrations and the Arabic fonts at runtime.
 */

import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const copies = [
  {
    from: path.join(root, "src", "db", "migrations"),
    to: path.join(root, "dist", "src", "db", "migrations"),
  },
  {
    from: path.join(root, "assets", "fonts"),
    to: path.join(root, "dist", "assets", "fonts"),
  },
];

for (const { from, to } of copies) {
  if (!existsSync(from)) {
    console.error(`Missing runtime asset: ${from}`);
    process.exit(1);
  }
  mkdirSync(path.dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
  console.log(`Copied ${from} -> ${to}`);
}
