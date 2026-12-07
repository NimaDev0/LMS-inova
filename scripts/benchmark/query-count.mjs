/**
 * Per-page Prisma query counting (N+1, duplicates) using Prisma's own DEBUG channel.
 * Starts a SECOND production server on port 3312 against the isolated DB with
 * DEBUG=prisma:query, issues one request per screen, and parses the emitted SQL.
 * The main benchmark server is not touched.
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, statSync, openSync, closeSync, readSync } from "node:fs";
import path from "node:path";
import { createClient } from "./lib/client.mjs";
import { buildScenarios } from "./lib/scenarios.mjs";
import { APP_DIR, RESULTS_ROOT, ensureDir, num, parseArgs, rng, sleep } from "./lib/util.mjs";

const args = parseArgs();
const PORT = num(args.port, 3312);
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = ensureDir(path.resolve(args.out ?? path.join(RESULTS_ROOT, "db-analysis", "queries")));
const LOG = path.join(OUT, "prisma-query.log");
const CATALOG = path.resolve(args.catalog ?? path.join(RESULTS_ROOT, "dataset", "catalog.json"));
const DB = path.resolve(args.db ?? path.join(RESULTS_ROOT, "db", "benchmark-a.db"));
const STORAGE = path.resolve(args.storage ?? path.join(RESULTS_ROOT, "storage"));

const catalog = JSON.parse(readFileSync(CATALOG, "utf8"));
const cookie = `inova_session=${catalog[0].token}`;
const client = createClient({ baseUrl: BASE, maxSockets: 4, timeoutMs: 60000 });
const random = rng(1234);

const logFd = openSync(LOG, "w");
const server = spawn(
  process.execPath,
  [
    path.join(APP_DIR, "scripts", "benchmark", "server-runner.mjs"),
    "--port",
    String(PORT),
    "--db",
    DB,
    "--storage",
    STORAGE,
    "--log",
    path.join(OUT, "server.log"),
    "--prisma-debug",
    "prisma:client",
  ],
  { cwd: APP_DIR, stdio: ["ignore", logFd, logFd], windowsHide: true }
);

async function waitReady() {
  for (let i = 0; i < 60; i += 1) {
    const res = await client.request({ path: "/login", timeoutMs: 2000 });
    if (res.status === 200) return true;
    await sleep(500);
  }
  return false;
}

function readFrom(offset) {
  const size = statSync(LOG).size;
  if (size <= offset) return { text: "", offset: size };
  const length = Math.min(size - offset, 8 * 1024 * 1024);
  const buffer = Buffer.alloc(length);
  const fd = openSync(LOG, "r");
  readSync(fd, buffer, 0, length, offset);
  closeSync(fd);
  return { text: buffer.toString("utf8"), offset: offset + length };
}

function normalize(sql) {
  return sql
    .replace(/\s+/g, " ")
    .replace(/\$\d+/g, "?")
    .replace(/'[^']*'/g, "?")
    .replace(/\b\d+(\.\d+)?\b/g, "?")
    .trim()
    .slice(0, 300);
}

async function main() {
  if (!(await waitReady())) {
    console.error("[query-count] instrumented server did not start");
    process.exit(1);
  }
  await sleep(1500);
  const scenarios = buildScenarios({ skipWrites: true, baseUrl: BASE });
  const rows = [];

  for (const scenario of scenarios) {
    const spec = scenario.build(catalog[0], random);
    if (!spec) continue;
    if (args.warm) {
      // Update 12: یک درخواست گرم‌کردن تا شمارش بعدی، حالت پایدار زیر بار را نشان دهد
      // (کش‌های کوتاه‌مدت رتبه‌بندی در همین فرایند پر می‌شوند)
      await client.request({ ...spec, cookie });
      await sleep(120);
    }
    let offset = statSync(LOG).size;
    const res = await client.request({ ...spec, cookie });
    await sleep(400);
    const { text, offset: nextOffset } = readFrom(offset);
    offset = nextOffset;
    // Prisma logs each ORM call as: "prisma:client Prisma Client call:" followed by
    // "prisma.<model>.<action>({...})". Counting those gives per-page operation counts.
    const calls = [];
    const pattern = /Prisma Client call:[\s\S]{0,600}?prisma\.([A-Za-z_]+)\.([A-Za-z_]+)\(/g;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      calls.push(`${match[1]}.${match[2]}`);
    }
    const unique = new Set(calls);
    const duplicates = calls.length - unique.size;
    const breakdown = calls.reduce((acc, key) => {
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});
    rows.push({
      scenario: scenario.key,
      section: scenario.section,
      path: spec.path,
      status: res.status,
      ms: Number(res.totalMs.toFixed(1)),
      queries: calls.length,
      uniqueQueries: unique.size,
      duplicateQueries: duplicates,
      breakdown,
      sample: calls,
    });
    console.log(
      `${scenario.key.padEnd(20)} ${String(res.status)} ${String(Math.round(res.totalMs)).padStart(5)}ms ormCalls=${String(calls.length).padStart(3)} unique=${unique.size} dup=${duplicates} ${JSON.stringify(breakdown).slice(0, 120)}`
    );
  }

  writeFileSync(
    path.join(OUT, "query-counts.json"),
    JSON.stringify({ baseUrl: BASE, warm: Boolean(args.warm), rows }, null, 2)
  );
  writeFileSync(
    path.join(OUT, "query-counts.csv"),
    "scenario,path,status,ms,queries,unique,duplicates\n" +
      rows.map((r) => [r.scenario, r.path, r.status, r.ms, r.queries, r.uniqueQueries, r.duplicateQueries].join(",")).join("\n") +
      "\n"
  );
  client.destroy();
  server.kill();
  await sleep(800);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  server.kill();
  process.exit(1);
});
