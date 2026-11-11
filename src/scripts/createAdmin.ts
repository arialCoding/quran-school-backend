import readline from "node:readline";
import { Writable } from "node:stream";
import { ZodError } from "zod";
import { getDatabase } from "../config/database";
import { env } from "../config/env";
import { runMigrations } from "../db/migrate";
import { createAuthRepository } from "../modules/auth/auth.repository";
import { createAuthService } from "../modules/auth/auth.service";

function ask(question: string, hidden = false): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
    muted = hidden; // the prompt is already printed; mute what the user types
  });
}

async function main(): Promise<void> {
  const { db, sqlite } = getDatabase();
  runMigrations(db);
  const service = createAuthService(createAuthRepository(db), env.SESSION_DURATION_HOURS);

  try {
    const username = await ask("Admin username: ");
    const password = await ask("Password: ", true);
    const confirm = await ask("Confirm password: ", true);
    if (password !== confirm) throw new Error("Passwords do not match");

    await service.createInitialAdmin(username, password);
    console.log(`Administrator "${username.trim()}" created.`);
  } catch (err) {
    const message =
      err instanceof ZodError
        ? err.issues.map((i) => i.message).join("; ")
        : err instanceof Error
          ? err.message
          : String(err);
    console.error(`Failed: ${message}`);
    process.exitCode = 1;
  } finally {
    sqlite.close();
  }
}

void main();