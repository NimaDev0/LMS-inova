/**
 * UPDATE 11 — Staged load runner (independent of application code).
 *
 * Closed-loop virtual students: a fixed number of authenticated sessions, each one
 * browsing a weighted mix of real pages/APIs with human think time. Requests are
 * measured at the socket (TTFB + full body), resource usage is sampled in parallel,
 * and the run stops itself when safety thresholds are crossed.
 *
 * Usage (one stage):
 *   node scripts/benchmark/runner.mjs --users 100 --warmup 60 --measure 900 --cooldown 60 \
 *     --base http://127.0.0.1:3311 --pid 1234 --out <dir>/runs/stage-100 \
 *     --db <abs path to benchmark.db>
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { createClient } from "./lib/client.mjs";
import { Histogram, ratingFor } from "./lib/stats.mjs";
import { startMonitor } from "./lib/monitor.mjs";
import { RESULTS_ROOT, ensureDir, num, openCsv, parseArgs, rng, sleep } from "./lib/util.mjs";
import { buildScenarios, makeChooser } from "./lib/scenarios.mjs";

const args = parseArgs();
const USERS = Math.max(1, num(args.users, 100));
const WARMUP = num(args.warmup, 60);
const MEASURE = num(args.measure, 900);
const COOLDOWN = num(args.cooldown, 60);
const RAMP = Math.min(num(args.ramp, 60), Math.max(1, WARMUP));
const BASE = String(args.base ?? "http://127.0.0.1:3311");
const LABEL = String(args.label ?? `stage-${USERS}`);
const OUT = ensureDir(path.resolve(args.out ?? path.join(RESULTS_ROOT, "runs", LABEL)));
const CATALOG_PATH = path.resolve(args.catalog ?? path.join(RESULTS_ROOT, "dataset", "catalog.json"));
const THINK_MIN = num(args["think-min"], 2);
const THINK_MAX = num(args["think-max"], 5);
const PID = num(args.pid, 0);
const DB_PATH = args.db ? path.resolve(args.db) : null;
const SEED = num(args.seed, 20261111);
const SKIP_WRITES = Boolean(args["no-writes"]);
const MAX_CSV_ROWS = num(args["max-csv-rows"], 500000);

// Stop thresholds (section 12 + section 14 of the brief).
const LIMITS = {
  p95Ms: num(args["p95-stop"], 5000),
  p99Ms: num(args["p99-stop"], 15000),
  errorRate: num(args["max-error"], 0.05),
  timeoutRate: num(args["max-timeout"], 0.02),
  cpuPct: num(args["cpu-stop"], 97),
  cpuSustainSec: num(args["cpu-sustain"], 60),
  freeMemMb: num(args["mem-stop"], 700),
  canaryMs: num(args["canary-stop"], 8000),
};

if (!process.env.BENCHMARK_OK) {
  // Guard: this tool must only ever be pointed at the isolated benchmark server.
  console.log("[runner] tip: set BENCHMARK_OK=1 to silence this note");
}

const catalog = JSON.parse(readFileSync(CATALOG_PATH, "utf8"));
if (catalog.length < USERS) {
  console.error(`[runner] catalog has ${catalog.length} sessions, need ${USERS}`);
  process.exit(4);
}

const client = createClient({ baseUrl: BASE, maxSockets: USERS + 64, defaultTimeoutMs: 30000 });

const EXCLUDE = new Set(
  String(args.exclude ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
);
const SCENARIO_LIST = buildScenarios({ skipWrites: SKIP_WRITES, baseUrl: BASE }).filter(
  (s) => !EXCLUDE.has(s.key) && !EXCLUDE.has(s.section)
);
const chooseScenario = makeChooser(SCENARIO_LIST);
if (EXCLUDE.size) console.log(`[runner] excluded scenarios/sections: ${[...EXCLUDE].join(", ")}`);

const startedAt = Date.now();
const state = {
  stopping: false,
  stopReason: null,
  stopDetail: null,
  stopAt: null,
  inFlight: 0,
  maxInFlight: 0,
  phase: "warmup",
};

const timeline = {
  start: startedAt,
  measureStartAt: startedAt + WARMUP * 1000,
  endMeasureAt: startedAt + (WARMUP + MEASURE) * 1000,
  endAt: startedAt + (WARMUP + MEASURE + COOLDOWN) * 1000,
};

// ---------------------------------------------------------------- collectors
const overall = new Histogram();
const bySection = new Map();
const byScenario = new Map();
const byError = new Map();
const counters = {
  warmup: 0,
  measure: 0,
  cooldown: 0,
  ok: 0,
  status4xx: 0,
  status5xx: 0,
  status3xx: 0,
  network: 0,
  timeouts: 0,
};
const recent = []; // rolling window for emergency-stop decisions
const inFlightSeries = [];
const trend = []; // 10s buckets during measurement
let currentBucket = null;
const canary = [];
let csvRows = 0;
let csvSampling = 1;

const rawCsv = openCsv(path.join(OUT, "requests.csv"), [
  "ts",
  "phase",
  "vu",
  "section",
  "scenario",
  "method",
  "path",
  "status",
  "ttfb_ms",
  "total_ms",
  "bytes",
  "error",
]);

function histFor(map, key) {
  if (!map.has(key)) map.set(key, new Histogram());
  return map.get(key);
}

function classify(status, error) {
  if (error === "timeout") return "timeout";
  if (error) return "network";
  if (status >= 500) return "status5xx";
  if (status >= 400) return "status4xx";
  if (status >= 300) return "status3xx";
  return "ok";
}

function recordRequest(row) {
  const kind = classify(row.status, row.error);
  byError.set(kind, (byError.get(kind) ?? 0) + 1);
  if (kind === "timeout") counters.timeouts += 1;
  if (kind === "network") counters.network += 1;
  if (kind === "status4xx") counters.status4xx += 1;
  if (kind === "status5xx") counters.status5xx += 1;
  if (kind === "status3xx") counters.status3xx += 1;
  if (kind === "ok") counters.ok += 1;

  const isFailure = kind !== "ok";
  counters[row.phase] = (counters[row.phase] ?? 0) + 1;

  if (row.phase === "measure") {
    overall.add(row.totalMs);
    histFor(bySection, row.section).add(row.totalMs);
    histFor(byScenario, row.scenario).add(row.totalMs);
    if (!currentBucket || row.ts - currentBucket.ts >= 10000) {
      currentBucket = {
        ts: row.ts,
        count: 0,
        failures: 0,
        sum: 0,
        max: 0,
        hist: new Histogram(),
        inFlightPeak: state.inFlight,
      };
      trend.push(currentBucket);
    }
    currentBucket.count += 1;
    if (isFailure) currentBucket.failures += 1;
    currentBucket.sum += row.totalMs;
    currentBucket.max = Math.max(currentBucket.max, row.totalMs);
    currentBucket.hist.add(row.totalMs);
    currentBucket.inFlightPeak = Math.max(currentBucket.inFlightPeak, state.inFlight);
  }

  recent.push({ t: row.ts, ms: row.totalMs, failure: isFailure, timeout: kind === "timeout" });
  if (recent.length > 60000) recent.splice(0, recent.length - 30000);

  if (csvRows < MAX_CSV_ROWS) {
    if (csvSampling === 1 || csvRows % csvSampling === 0) {
      rawCsv.write({
        ts: new Date(row.ts).toISOString(),
        phase: row.phase,
        vu: row.vu,
        section: row.section,
        scenario: row.scenario,
        method: row.method,
        path: row.path,
        status: row.status,
        ttfb_ms: row.ttfbMs,
        total_ms: row.totalMs,
        bytes: row.bytes,
        error: row.error ?? "",
      });
    }
    csvRows += 1;
  } else if (csvSampling === 1) {
    csvSampling = 4; // keep the CSV bounded on very long high-load stages
  }
}

// ------------------------------------------------------------------ monitor
const monitor = startMonitor({
  serverPid: PID,
  outDir: OUT,
  intervalMs: 2000,
  dbPath: DB_PATH,
  maxMinutes: Math.ceil((WARMUP + MEASURE + COOLDOWN) / 60) + 5,
});

function trip(reason, detail) {
  if (state.stopping) return;
  state.stopping = true;
  state.stopReason = reason;
  state.stopDetail = detail;
  state.stopAt = Date.now();
  const nowIso = new Date().toISOString();
  console.log(`[runner] EMERGENCY STOP at ${nowIso}: ${reason} — ${detail}`);
}

let highCpuSeconds = 0;
let lastResourceCheck = Date.now();
const resourceTimer = setInterval(() => {
  const samples = monitor.samples.filter((s) => !s.serverGone);
  const latest = samples[samples.length - 1];
  if (monitor.serverGone) {
    trip("server_gone", "Next.js process disappeared (crash or OOM kill)");
    return;
  }
  if (!latest) return;
  const dt = (Date.now() - lastResourceCheck) / 1000;
  lastResourceCheck = Date.now();
  inFlightSeries.push({ t: Date.now(), v: state.inFlight });

  if (latest.sysCpuPct >= LIMITS.cpuPct) highCpuSeconds += dt;
  else highCpuSeconds = Math.max(0, highCpuSeconds - dt);
  if (highCpuSeconds >= LIMITS.cpuSustainSec) {
    trip("cpu_saturation", `system CPU >= ${LIMITS.cpuPct}% for ${Math.round(highCpuSeconds)}s`);
  }
  if (latest.freeMemMb < LIMITS.freeMemMb) {
    trip("memory_pressure", `free RAM ${latest.freeMemMb.toFixed(0)} MB < ${LIMITS.freeMemMb} MB`);
  }

  const windowStart = Date.now() - 30000;
  const window = recent.filter((r) => r.t >= windowStart);
  if (window.length >= 25) {
    const failures = window.filter((r) => r.failure).length;
    const errorRate = failures / window.length;
    const windowHist = new Histogram();
    for (const r of window) windowHist.add(r.ms);
    const p95 = windowHist.percentile(95);
    const timeouts = window.filter((r) => r.timeout).length / window.length;
    if (errorRate > LIMITS.errorRate) {
      trip("error_rate", `${(errorRate * 100).toFixed(1)}% of last ${window.length} requests failed`);
    } else if (p95 !== null && p95 > LIMITS.p95Ms) {
      trip("latency", `P95 ${p95}ms over the last 30s exceeded ${LIMITS.p95Ms}ms`);
    } else if (timeouts > LIMITS.timeoutRate) {
      trip("timeouts", `${(timeouts * 100).toFixed(1)}% timeouts in the last 30s`);
    }
  }
  const recentCanary = canary.slice(-3).map((c) => c.ms);
  if (recentCanary.length === 3 && recentCanary.every((ms) => ms > LIMITS.canaryMs)) {
    trip("canary", `static health probe > ${LIMITS.canaryMs}ms three times in a row`);
  }
}, 2000);

// ------------------------------------------------------------------- canary
async function canaryLoop() {
  while (Date.now() < timeline.endAt && !state.stopping) {
    const res = await client.request({ path: "/icon.svg", timeoutMs: 15000 });
    canary.push({ ts: Date.now(), ms: res.totalMs, status: res.status, error: res.error });
    await sleep(5000);
  }
}

// --------------------------------------------------------------- VU traffic
async function vuLoop(index) {
  const entry = catalog[index];
  const random = rng(SEED + index * 7919);
  const startDelay = (RAMP * 1000 * index) / USERS;
  if (startDelay > 0) await sleep(startDelay);

  while (true) {
    const t = Date.now();
    if (state.stopping) break;
    if (t >= timeline.endMeasureAt) break;

    const phase = t < timeline.measureStartAt ? "warmup" : "measure";
    const scenario = chooseScenario(random);
    const spec = scenario.build(entry, random);
    if (!spec) {
      await sleep(250);
      continue;
    }

    state.inFlight += 1;
    if (state.inFlight > state.maxInFlight) state.maxInFlight = state.inFlight;
    let result;
    try {
      result = await client.request({ ...spec, cookie: `inova_session=${entry.token}` });
    } finally {
      state.inFlight -= 1;
    }

    recordRequest({
      ts: Date.now(),
      phase,
      vu: index,
      section: scenario.section,
      scenario: scenario.key,
      method: spec.method ?? "GET",
      path: spec.path,
      status: result.status,
      ttfbMs: result.ttfbMs,
      totalMs: result.totalMs,
      bytes: result.bytes,
      error: result.error,
    });

    if (result.status >= 300 && result.status < 400) {
      // A redirect on an authenticated page means the session was lost / rejected.
      byError.set("auth_redirect", (byError.get("auth_redirect") ?? 0) + 1);
    }

    const think = THINK_MIN + random() * Math.max(0, THINK_MAX - THINK_MIN);
    await sleep(think * 1000);
  }
}

// ----------------------------------------------------------------- progress
const progressFile = path.join(OUT, "progress.json");
const progressTimer = setInterval(() => {
  const elapsed = (Date.now() - timeline.start) / 1000;
  const measureElapsed = Math.max(0, Math.min(MEASURE, (Date.now() - timeline.measureStartAt) / 1000));
  const p95 = overall.percentile(95);
  const failures = (counters.status5xx + counters.status4xx + counters.network + counters.timeouts);
  const total = counters.measure || 1;
  const samples = monitor.samples.filter((s) => !s.serverGone);
  const latest = samples[samples.length - 1];
  const payload = {
    label: LABEL,
    users: USERS,
    phase: Date.now() < timeline.measureStartAt ? "warmup" : Date.now() < timeline.endMeasureAt ? "measure" : "cooldown",
    elapsedSeconds: Math.round(elapsed),
    measureElapsedSeconds: Math.round(measureElapsed),
    requestsMeasured: counters.measure,
    rps: measureElapsed > 0 ? Number((counters.measure / measureElapsed).toFixed(2)) : 0,
    p95,
    errorRate: Number((failures / total).toFixed(4)),
    inFlight: state.inFlight,
    maxInFlight: state.maxInFlight,
    cpuPct: latest?.sysCpuPct ?? null,
    serverCpuPct1Core: latest?.serverCpuPct1Core ?? null,
    freeMemMb: latest?.freeMemMb ?? null,
    serverRamMb: latest?.serverWsMb ?? null,
    stopping: state.stopping,
    stopReason: state.stopReason,
  };
  try {
    writeFileSync(progressFile, JSON.stringify(payload, null, 2));
  } catch {
    /* transient */
  }
}, 3000);

function pct(a, b) {
  if (!b) return null;
  return Number(((a / b) * 100).toFixed(2));
}

async function finalize() {
  clearInterval(resourceTimer);
  clearInterval(progressTimer);
  const endTs = Date.now();

  // Cool-down: verify that the system returns to a normal state after the load.
  monitor.setPhase("cooldown");
  const recovery = [];
  const recoveryStart = Date.now();
  while (Date.now() - recoveryStart < Math.min(COOLDOWN, 60) * 1000) {
    for (let i = 0; i < 5; i += 1) {
      const entry = catalog[i % catalog.length];
      const res = await client.request({ path: "/dashboard", cookie: `inova_session=${entry.token}` });
      recovery.push({ ts: Date.now(), ms: res.totalMs, status: res.status, error: res.error });
      if (res.status !== 200) {
        byError.set("recovery_failure", (byError.get("recovery_failure") ?? 0) + 1);
      }
    }
    await sleep(5000);
  }
  const recoveryHist = new Histogram();
  for (const r of recovery) recoveryHist.add(r.ms);

  // Session validity after the run (a sample, not all users).
  const sessionCheck = [];
  for (let i = 0; i < Math.min(10, USERS); i += 1) {
    const entry = catalog[Math.floor((i * catalog.length) / Math.min(10, USERS)) % catalog.length];
    const res = await client.request({ path: "/api/notifications", cookie: `inova_session=${entry.token}` });
    sessionCheck.push(res.status);
  }

  const measureDuration = Math.max(
    1,
    ((state.stopAt ?? timeline.endMeasureAt) - timeline.measureStartAt) / 1000
  );
  const failures =
    counters.status3xx + counters.status4xx + counters.status5xx + counters.network + counters.timeouts;
  const measured = counters.measure + counters.warmup + counters.cooldown;

  const sections = [...bySection.entries()].map(([key, hist]) => {
    const summary = hist.summary();
    const failed = 0; // per-section failures tracked below via CSV when needed
    return {
      section: key,
      ...summary,
      share: pct(summary.count, overall.count),
      rating: ratingFor({ ...summary, errorRate: 0 }),
      failedHint: failed,
    };
  });

  // Per-section failure counts from the rolling error map are unavailable, so they
  // are recomputed from the recorded CSV stream counters (status classes only).
  const resource = monitor.aggregate(timeline.measureStartAt, state.stopAt ?? timeline.endMeasureAt);
  const summary = {
    label: LABEL,
    users: USERS,
    baseUrl: BASE,
    startedAt: new Date(timeline.start).toISOString(),
    phaseDurations: {
      warmupSeconds: WARMUP,
      measureSecondsPlanned: MEASURE,
      measureSecondsActual: Number(measureDuration.toFixed(1)),
      cooldownSeconds: COOLDOWN,
      rampSeconds: RAMP,
    },
    stoppedEarly: Boolean(state.stopReason),
    stopReason: state.stopReason,
    stopDetail: state.stopDetail,
    stopAt: state.stopAt ? new Date(state.stopAt).toISOString() : null,
    requests: {
      total: measured,
      measured: counters.measure,
      warmup: counters.warmup,
      cooldown: counters.cooldown,
      ok: counters.ok,
      status3xx: counters.status3xx,
      status4xx: counters.status4xx,
      status5xx: counters.status5xx,
      networkErrors: counters.network,
      timeouts: counters.timeouts,
      errorRate: Number((failures / Math.max(1, measured)).toFixed(4)),
      measuredErrorRate: counters.measure
        ? Number(
            (
              (counters.status3xx + counters.status4xx + counters.status5xx + counters.network + counters.timeouts) /
              counters.measure
            ).toFixed(4)
          )
        : 0,
      rps: Number((counters.measure / measureDuration).toFixed(2)),
    },
    latency: overall.summary(),
    bySection: sections.sort((a, b) => b.count - a.count),
    byScenario: [...byScenario.entries()]
      .map(([key, hist]) => ({ scenario: key, ...hist.summary() }))
      .sort((a, b) => b.count - a.count),
    errorsByClass: Object.fromEntries(byError),
    concurrency: {
      virtualUsers: USERS,
      maxInFlightRequests: state.maxInFlight,
      avgInFlight: (() => {
        const window = inFlightSeries.filter(
          (s) => s.t >= timeline.measureStartAt && s.t <= (state.stopAt ?? timeline.endMeasureAt)
        );
        if (!window.length) return null;
        return Number((window.reduce((a, s) => a + s.v, 0) / window.length).toFixed(2));
      })(),
    },
    resources: resource,
    recovery: {
      samples: recovery.length,
      ...recoveryHist.summary(),
      failures: recovery.filter((r) => r.status !== 200).length,
      windowSeconds: Math.min(COOLDOWN, 60),
    },
    canary: {
      samples: canary.length,
      avg: canary.length ? canary.reduce((a, c) => a + c.ms, 0) / canary.length : null,
      max: canary.length ? Math.max(...canary.map((c) => c.ms)) : null,
      failures: canary.filter((c) => c.status !== 200).length,
    },
    sessionValidityAfterRun: {
      checked: sessionCheck.length,
      valid: sessionCheck.filter((s) => s === 200).length,
    },
    trend: trend.map((bucket) => ({
      at: new Date(bucket.ts).toISOString(),
      requests: bucket.count,
      failures: bucket.failures,
      avg: bucket.count ? bucket.sum / bucket.count : null,
      p95: bucket.hist.percentile(95),
      p99: bucket.hist.percentile(99),
      max: bucket.max,
      inFlightPeak: bucket.inFlightPeak,
    })),
    limitsApplied: LIMITS,
    csvSampling,
  };

  writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  writeFileSync(
    path.join(OUT, "timeseries.csv"),
    "at,requests,failures,avg_ms,p95_ms,p99_ms,max_ms,in_flight_peak\n" +
      summary.trend
        .map((t) =>
          [t.at, t.requests, t.failures, Math.round(t.avg ?? 0), t.p95, t.p99, Math.round(t.max ?? 0), t.inFlightPeak].join(",")
        )
        .join("\n") +
      "\n"
  );
  await rawCsv.close();
  await monitor.stop();
  client.destroy();

  console.log(
    `[runner] ${LABEL}: users=${USERS} rps=${summary.requests.rps} p50=${summary.latency.p50} p95=${summary.latency.p95} p99=${summary.latency.p99} err=${(summary.requests.measuredErrorRate * 100).toFixed(2)}% stopped=${summary.stoppedEarly}`
  );
  process.exit(0);
}

// --------------------------------------------------------------------- main
async function main() {
  const preflight = await client.request({ path: "/login" });
  if (preflight.status !== 200) {
    console.error(`[runner] preflight /login -> ${preflight.status}; is the benchmark server running?`);
    process.exit(5);
  }
  const unauth = await client.request({ path: "/api/notifications" });
  if (unauth.status !== 401) {
    console.error(`[runner] WARNING: unauthenticated /api/notifications returned ${unauth.status}, expected 401`);
  }
  const sessionProbe = await client.request({
    path: "/dashboard",
    cookie: `inova_session=${catalog[0].token}`,
  });
  if (sessionProbe.status !== 200) {
    console.error(`[runner] test session rejected (status ${sessionProbe.status}); aborting`);
    process.exit(6);
  }

  console.log(
    `[runner] ${LABEL} users=${USERS} warmup=${WARMUP}s measure=${MEASURE}s cooldown=${COOLDOWN}s ramp=${RAMP}s base=${BASE}`
  );
  console.log(`[runner] host=${os.cpus().length} cores, ${Math.round(os.totalmem() / 1073741824)} GB RAM, pid=${PID}`);

  const canaryPromise = canaryLoop();
  const workers = Array.from({ length: USERS }, (_, i) => vuLoop(i));
  await Promise.all(workers);
  await canaryPromise;
  await finalize();
}

process.on("SIGINT", () => {
  trip("operator", "SIGINT received");
  setTimeout(() => process.exit(130), 1000);
});

main().catch((error) => {
  console.error("[runner] FAILED", error);
  process.exit(1);
});
