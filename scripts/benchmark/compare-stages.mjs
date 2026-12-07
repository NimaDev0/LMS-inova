/**
 * Update 12 — مقایسهٔ مرحله‌به‌مرحلهٔ بنچمارک پیش و پس از بهینه‌سازی
 *
 * ورودی: پوشهٔ official دو آپدیت (Update 11 و Update 12). خروجی: CSV و JSON.
 *
 * اجرا:
 *   node scripts/benchmark/compare-stages.mjs \
 *     --before ../benchmark-results/update-11/official \
 *     --after ../benchmark-results/update-12/official \
 *     --out ../benchmark-results/update-12/official
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ensureDir, parseArgs, round } from "./lib/util.mjs";

const args = parseArgs();
const BEFORE = path.resolve(String(args.before));
const AFTER = path.resolve(String(args.after));
const OUT = ensureDir(path.resolve(args.out ?? AFTER));

function loadStage(root, users) {
  const file = path.join(root, "runs", `stage-${users}`, "summary.json");
  if (!existsSync(file)) return null;
  const summary = JSON.parse(readFileSync(file, "utf8"));
  const probeFile = path.join(root, "runs", `stage-${users}`, `db-probe-stage-${users}.json`);
  const probe = existsSync(probeFile) ? JSON.parse(readFileSync(probeFile, "utf8")) : null;
  return {
    users,
    measuredSeconds: summary.phaseDurations?.measureSecondsActual ?? null,
    rps: round(summary.requests?.rps),
    requests: summary.requests?.measured ?? null,
    p50: summary.latency?.p50 ?? null,
    p95: summary.latency?.p95 ?? null,
    p99: summary.latency?.p99 ?? null,
    max: summary.latency?.max ?? null,
    errorRate: round(summary.requests?.measuredErrorRate, 4),
    timeouts: summary.requests?.timeouts ?? null,
    stoppedEarly: Boolean(summary.stoppedEarly),
    stopReason: summary.stopReason ?? null,
    cpuAvg: round(summary.resources?.sysCpuAvg),
    cpuPeak: round(summary.resources?.sysCpuPeak),
    serverCpuAvg1Core: round(summary.resources?.serverCpuAvg1Core),
    ramPeakMb: round(summary.resources?.serverRamPeakMb),
    freeMemMinMb: round(summary.resources?.freeMemMinMb),
    inFlightPeak: summary.concurrency?.maxInFlight ?? summary.maxInFlight ?? null,
    recoveryP95: summary.recovery?.p95 ?? null,
    dbReadP95: probe?.read?.p95 ?? probe?.readMedium?.p95 ?? null,
    dbWriteP95: probe?.write?.p95 ?? null,
    dbBusyErrors: probe?.busyErrors ?? null,
    bySection: summary.bySection ?? null,
  };
}

const stages = [100, 200, 300];
const rows = stages.map((users) => {
  const before = loadStage(BEFORE, users);
  const after = loadStage(AFTER, users);
  return {
    users,
    before,
    after,
    deltaP95Pct:
      before && after && before.p95 ? round(((after.p95 - before.p95) / before.p95) * 100, 1) : null,
    deltaP99Pct:
      before && after && before.p99 ? round(((after.p99 - before.p99) / before.p99) * 100, 1) : null,
    deltaRpsPct:
      before && after && before.rps ? round(((after.rps - before.rps) / before.rps) * 100, 1) : null,
  };
});

const header = [
  "users",
  "phase",
  "measured_seconds",
  "rps",
  "p50",
  "p95",
  "p99",
  "max",
  "error_rate",
  "timeouts",
  "stopped_early",
  "cpu_avg_pct",
  "server_cpu_1core_pct",
  "ram_peak_mb",
  "recovery_p95",
  "db_read_p95",
  "db_write_p95",
];

const csv = [header.join(",")];
for (const row of rows) {
  for (const phase of ["before", "after"]) {
    const value = row[phase];
    if (!value) continue;
    csv.push(
      [
        row.users,
        phase,
        value.measuredSeconds,
        value.rps,
        value.p50,
        value.p95,
        value.p99,
        value.max,
        value.errorRate,
        value.timeouts,
        value.stoppedEarly,
        value.cpuAvg,
        value.serverCpuAvg1Core,
        value.ramPeakMb,
        value.recoveryP95,
        value.dbReadP95,
        value.dbWriteP95,
      ].join(",")
    );
  }
}

writeFileSync(path.join(OUT, "stage-comparison.csv"), `${csv.join("\n")}\n`);
writeFileSync(
  path.join(OUT, "stage-comparison.json"),
  JSON.stringify({ generatedAt: new Date().toISOString(), beforeRoot: BEFORE, afterRoot: AFTER, rows }, null, 2)
);

for (const row of rows) {
  const before = row.before ?? {};
  const after = row.after ?? {};
  console.log(
    `${String(row.users).padStart(4)} VUs  rps ${before.rps ?? "-"} -> ${after.rps ?? "-"} (${row.deltaRpsPct ?? "-"}%)  p95 ${before.p95 ?? "-"} -> ${after.p95 ?? "-"} (${row.deltaP95Pct ?? "-"}%)  p99 ${before.p99 ?? "-"} -> ${after.p99 ?? "-"}  cpu ${before.cpuAvg ?? "-"}% -> ${after.cpuAvg ?? "-"}%`
  );
}
console.log(`\n[compare-stages] wrote ${path.join(OUT, "stage-comparison.csv")}`);
