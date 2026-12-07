/**
 * Starts `next start` against the ISOLATED benchmark database and storage,
 * records the real PID so the resource sampler can watch the server process.
 *
 * Usage:
 *   node scripts/benchmark/server-runner.mjs --port 3311 --db <abs path> --storage <abs path> \
 *        --pidfile <file> --log <file> [--prisma-debug]
 */
import { spawn } from "node:child_process";
import { createWriteStream, writeFileSync } from "node:fs";
import path from "node:path";
import { APP_DIR, ensureDir, parseArgs } from "./lib/util.mjs";

const args = parseArgs();
const port = String(args.port ?? 3311);
const dbAbsPath = path.resolve(args.db ?? "");
const storage = path.resolve(args.storage ?? "");
const pidFile = args.pidfile ?? "";
const logFile = args.log ?? "";
const extraEnv = args["prisma-debug"] ? { DEBUG: String(args["prisma-debug"]) } : {};

if (!args.db || !args.storage) {
  console.error("--db and --storage are required");
  process.exit(2);
}

const env = {
  ...process.env,
  NODE_ENV: "production",
  PORT: port,
  // Prisma resolves relative SQLite URLs against the prisma/ folder; an absolute
  // file: URL keeps the harness pinned to the isolated copy on Windows too.
  DATABASE_URL: `file:${dbAbsPath.replace(/\\/g, "/")}`,
  STORAGE_DIR: storage,
  NEXT_TELEMETRY_DISABLED: "1",
  ...extraEnv,
};

ensureDir(storage);
ensureDir(path.dirname(logFile || pidFile || storage));

const log = logFile ? createWriteStream(logFile, { flags: "a" }) : null;

const child = spawn(
  process.execPath,
  [path.join(APP_DIR, "node_modules", "next", "dist", "bin", "next"), "start", "-p", port],
  { cwd: APP_DIR, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true }
);

if (pidFile) writeFileSync(pidFile, String(child.pid));
console.log(`[benchmark] next start pid=${child.pid} port=${port}`);
console.log(`[benchmark] DATABASE_URL=${env.DATABASE_URL}`);
console.log(`[benchmark] STORAGE_DIR=${storage}`);

child.stdout.on("data", (d) => {
  log?.write(d);
  process.stdout.write(d);
});
child.stderr.on("data", (d) => {
  log?.write(d);
  process.stderr.write(d);
});

const shutdown = (signal) => {
  console.log(`[benchmark] stopping server (${signal})`);
  child.kill();
  setTimeout(() => process.exit(0), 800);
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
child.on("exit", (code) => {
  console.log(`[benchmark] server exited code=${code}`);
  log?.end();
  process.exit(code ?? 0);
});
