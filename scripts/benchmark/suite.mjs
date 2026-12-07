/**
 * Section 3 — staged suite: runs each load level, checks the result, and decides whether
 * the next level may run. Stops on: emergency stop, error rate > 2%, or P95 > 2500 ms
 * (the "borderline" boundary from section 12).
 *
 * Usage: node scripts/benchmark/suite.mjs --stages 100,200,300,500 --measure 900
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, createWriteStream } from "node:fs";
import path from "node:path";
import { APP_DIR, RESULTS_ROOT, ensureDir, num, parseArgs, sleep } from "./lib/util.mjs";

const args = parseArgs();
const STAGES = String(args.stages ?? "100,200,300,500,750,1000,1250,1500,2000")
  .split(",")
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isFinite(n) && n > 0);
const MEASURE = num(args.measure, 900);
const WARMUP = num(args.warmup, 60);
const COOLDOWN = num(args.cooldown, 60);
const RAMP = num(args.ramp, 60);
const BASE = String(args.base ?? "http://127.0.0.1:3311");
const PID = num(args.pid, 0);
const DB = path.resolve(args.db ?? path.join(RESULTS_ROOT, "db", "benchmark-a.db"));
const OUT = ensureDir(path.resolve(args.out ?? path.join(RESULTS_ROOT, "official")));
const SUITE_FILE = path.join(OUT, "suite.json");

const state = {
  startedAt: new Date().toISOString(),
  baseUrl: BASE,
  plannedStages: STAGES,
  phaseDurations: { warmupSeconds: WARMUP, measureSeconds: MEASURE, cooldownSeconds: COOLDOWN, rampSeconds: RAMP },
  stopRule: "stop when emergency stop fires, error rate > 2% or P95 > 2500ms (borderline boundary)",
  stages: [],
  verdict: null,
};

function save() {
  writeFileSync(SUITE_FILE, JSON.stringify(state, null, 2));
}

function run(cmd, cmdArgs, logFile, env) {
  const out = createWriteStream(logFile, { flags: "a" });
  const child = spawn(cmd, cmdArgs, {
    cwd: APP_DIR,
    env: { ...process.env, ...(env ?? {}) },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  child.stdout.pipe(out);
  child.stderr.pipe(out);
  return new Promise((resolve) => child.on("exit", (code) => resolve(code ?? 1)));
}

async function main() {
  save();
  for (const users of STAGES) {
    const label = `stage-${users}`;
    const runDir = path.join(OUT, "runs", label);
    ensureDir(runDir);
    console.log(`\n[suite] ===== stage ${users} VUs =====`);
    const started = Date.now();

    const probe = spawn(
      process.execPath,
      [
        path.join(APP_DIR, "scripts", "benchmark", "db-probe.mjs"),
        "--db",
        DB,
        "--duration",
        String(WARMUP + MEASURE + COOLDOWN),
        "--interval",
        "250",
        "--label",
        label,
        "--out",
        runDir,
      ],
      { cwd: APP_DIR, env: process.env, stdio: ["ignore", "ignore", "ignore"], windowsHide: true }
    );

    const code = await run(
      process.execPath,
      [
        path.join(APP_DIR, "scripts", "benchmark", "runner.mjs"),
        "--users",
        String(users),
        "--warmup",
        String(WARMUP),
        "--measure",
        String(MEASURE),
        "--cooldown",
        String(COOLDOWN),
        "--ramp",
        String(RAMP),
        "--base",
        BASE,
        "--pid",
        String(PID),
        "--label",
        label,
        "--out",
        runDir,
        "--db",
        DB,
      ],
      path.join(runDir, "runner.log")
    );

    await new Promise((resolve) => {
      if (probe.exitCode !== null) return resolve();
      probe.on("exit", resolve);
      setTimeout(() => {
        probe.kill();
        resolve();
      }, 15000);
    });

    const summaryPath = path.join(runDir, "summary.json");
    if (!existsSync(summaryPath)) {
      state.stages.push({ users, label, error: `runner exited ${code} without summary`, seconds: (Date.now() - started) / 1000 });
      state.verdict = { stoppedAt: users, reason: "runner_failure" };
      save();
      console.log(`[suite] stage ${users} produced no summary — stopping`);
      return;
    }

    const summary = JSON.parse(readFileSync(summaryPath, "utf8"));
    const probePath = path.join(runDir, `db-probe-${label}.json`);
    const dbProbe = existsSync(probePath) ? JSON.parse(readFileSync(probePath, "utf8")) : null;

    const record = {
      users,
      label,
      seconds: Number(((Date.now() - started) / 1000).toFixed(0)),
      rps: summary.requests.rps,
      requests: summary.requests.measured,
      p50: summary.latency.p50,
      p95: summary.latency.p95,
      p99: summary.latency.p99,
      max: summary.latency.max,
      errorRate: summary.requests.measuredErrorRate,
      timeouts: summary.requests.timeouts,
      status4xx: summary.requests.status4xx,
      status5xx: summary.requests.status5xx,
      stoppedEarly: summary.stoppedEarly,
      stopReason: summary.stopReason,
      stopDetail: summary.stopDetail,
      measureSecondsActual: summary.phaseDurations.measureSecondsActual,
      cpuAvg: summary.resources.sysCpuAvg,
      cpuPeak: summary.resources.sysCpuPeak,
      serverCpuAvg1Core: summary.resources.serverCpuAvg1Core,
      serverRamPeakMb: summary.resources.serverRamPeakMb,
      freeMemMinMb: summary.resources.freeMemMinMb,
      dbLatency: dbProbe
        ? { readP95: dbProbe.readMedium?.p95 ?? dbProbe.read?.p95, writeP95: dbProbe.write?.p95, busyErrors: dbProbe.busyErrors }
        : null,
      recovery: summary.recovery,
      bySection: summary.bySection,
      trend: summary.trend,
    };
    state.stages.push(record);
    save();

    console.log(
      `[suite] stage ${users}: rps=${record.rps} p95=${record.p95} p99=${record.p99} err=${(record.errorRate * 100).toFixed(2)}% cpu=${record.cpuAvg?.toFixed(1)}% stopped=${record.stoppedEarly}`
    );

    const breach = record.stoppedEarly || record.errorRate > 0.02 || (record.p95 ?? 0) > 2500;
    if (breach) {
      state.verdict = {
        stoppedAt: users,
        reason: record.stoppedEarly ? `emergency_stop:${record.stopReason}` : record.errorRate > 0.02 ? "error_budget" : "p95_borderline",
        detail: record.stopDetail ?? null,
      };
      save();
      console.log(`[suite] stopping suite at ${users} VUs: ${state.verdict.reason}`);
      return;
    }
    await sleep(5000);
  }
  state.verdict = { stoppedAt: null, reason: "all_planned_stages_completed" };
  save();
  console.log("[suite] all planned stages completed");
}

main().catch((e) => {
  console.error("[suite] FAILED", e);
  process.exit(1);
});
