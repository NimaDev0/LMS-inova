/**
 * SQLite contention probe — runs beside the HTTP load.
 * Measures, on an independent Prisma connection to the isolated DB:
 *   - light read latency, medium read latency
 *   - small write latency (AppSetting upsert: real write transaction, no growth)
 *   - SQLITE_BUSY / "database is locked" occurrences
 *
 * Usage: node scripts/benchmark/db-probe.mjs --db <abs> --duration 900 --interval 250 --out <dir>
 */
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { Histogram } from "./lib/stats.mjs";
import { ensureDir, num, openCsv, parseArgs, sleep } from "./lib/util.mjs";

const args = parseArgs();
const DB = path.resolve(args.db ?? "");
const DURATION = num(args.duration, 900);
const INTERVAL = num(args.interval, 250);
const OUT = ensureDir(path.resolve(args.out ?? "."));
const LABEL = String(args.label ?? "probe");

if (!DB.includes("benchmark-results")) {
  console.error("REFUSED: probe must target a database inside benchmark-results");
  process.exit(3);
}

process.env.DATABASE_URL = `file:${DB.replace(/\\/g, "/")}`;
const db = new PrismaClient({ log: [] });

const readHist = new Histogram();
const mediumHist = new Histogram();
const writeHist = new Histogram();
const writes = { ok: 0, busy: 0, error: 0 };
const reads = { ok: 0, error: 0 };
let probeUserId = null;

const csv = openCsv(path.join(OUT, `db-probe-${LABEL}.csv`), [
  "ts",
  "kind",
  "ms",
  "ok",
  "error",
]);

async function timeIt(kind, fn) {
  const start = process.hrtime.bigint();
  let ok = true;
  let error = null;
  try {
    await fn();
  } catch (e) {
    ok = false;
    error = String(e?.code ?? e?.message ?? e).slice(0, 80);
    if (/locked|busy|P2024|SQLITE_BUSY/i.test(error)) writes.busy += 1;
  }
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  csv.write({ ts: new Date().toISOString(), kind, ms, ok: ok ? 1 : 0, error: error ?? "" });
  return { ms, ok, error };
}

async function main() {
  const user = await db.user.findFirst({ where: { username: { startsWith: "bench.student" } }, select: { id: true } });
  probeUserId = user?.id ?? null;
  const startedAt = Date.now();
  let lastWrite = 0;

  while (Date.now() - startedAt < DURATION * 1000) {
    const light = await timeIt("read-light", () => db.$queryRawUnsafe("SELECT 1 as ok"));
    readHist.add(light.ms);
    if (light.ok) reads.ok += 1;
    else reads.error += 1;

    const medium = await timeIt("read-medium", () =>
      db.notification.count({ where: { userId: probeUserId, isRead: false } })
    );
    mediumHist.add(medium.ms);

    if (Date.now() - lastWrite > 2000) {
      lastWrite = Date.now();
      const write = await timeIt("write", () =>
        db.appSetting.upsert({
          where: { key: "benchmark.probe" },
          create: { key: "benchmark.probe", value: new Date().toISOString() },
          update: { value: new Date().toISOString() },
        })
      );
      writeHist.add(write.ms);
      if (write.ok) writes.ok += 1;
      else writes.error += 1;
    }
    await sleep(INTERVAL);
  }

  const summary = {
    label: LABEL,
    durationSeconds: (Date.now() - startedAt) / 1000,
    read: { ...readHist.summary(), ...reads },
    readMedium: { ...mediumHist.summary() },
    write: { ...writeHist.summary(), ...writes },
    busyErrors: writes.busy,
  };
  writeFileSync(path.join(OUT, `db-probe-${LABEL}.json`), JSON.stringify(summary, null, 2));
  console.log("[db-probe]", JSON.stringify(summary));
  await csv.close();
  await db.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await db.$disconnect();
  process.exit(1);
});
