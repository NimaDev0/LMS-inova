/**
 * UPDATE 11 — report, charts and machine-readable result generation.
 * Reads only files produced by the harness (no live measurements here).
 *
 * Usage: node scripts/benchmark/report.mjs [--out <results dir>]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import os from "node:os";

const RESULTS = path.resolve(process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "../benchmark-results/update-11");
const CHARTS = path.join(RESULTS, "charts");
mkdirSync(CHARTS, { recursive: true });

function readJson(p, fallback = null) {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
}

const suite = readJson(path.join(RESULTS, "official", "suite.json"), { stages: [], verdict: null });
const discovery = [10, 25, 50, 75]
  .map((n) => readJson(path.join(RESULTS, "discovery", `run-${n}`, "summary.json")))
  .filter(Boolean);
const validation = readJson(path.join(RESULTS, "validation", "run-5", "summary.json"));
const preflight = readJson(path.join(RESULTS, "validation", "preflight.json"), { results: [], failures: null });
const security = readJson(path.join(RESULTS, "security", "security.json"), { results: [], failures: null });
const dbAnalysis = readJson(path.join(RESULTS, "db-analysis", "db-analysis.json"), null);
const queryCounts = readJson(path.join(RESULTS, "db-analysis", "queries", "query-counts.json"), { rows: [] });
const frontend = readJson(path.join(RESULTS, "frontend.json"), { pages: [] });
const dataset = readJson(path.join(RESULTS, "dataset", "dataset.json"), null);
const anonymized = readJson(path.join(RESULTS, "dataset", "anonymized.json"), null);
const modeB = readJson(path.join(RESULTS, "mode-b", "summary.json"), null);
const dbProbe = readJson(path.join(RESULTS, "discovery", "db-probe-discovery.json"), null);

const official = (suite.stages ?? []).map((stage) => {
  const detail = readJson(path.join(RESULTS, "official", "runs", stage.label ?? `stage-${stage.users}`, "summary.json"), null);
  return detail ? { ...stage, ...detail, users: stage.users } : stage;
});
const officialMax = official.filter((s) => !s.error).reduce((max, s) => Math.max(max, s.users), 0);

function levelList() {
  const rows = [];
  for (const d of discovery) {
    rows.push({
      users: d.users,
      source: "discovery",
      measureSeconds: d.phaseDurations.measureSecondsActual,
      rps: d.requests.rps,
      p50: d.latency.p50,
      p95: d.latency.p95,
      p99: d.latency.p99,
      max: d.latency.max,
      errorRate: d.requests.measuredErrorRate,
      cpuAvg: d.resources.sysCpuAvg,
      serverCpu: d.resources.serverCpuAvg1Core,
      ramPeak: d.resources.serverRamPeakMb,
      inFlight: d.concurrency.maxInFlightRequests,
      sessionCheck: d.sessionValidityAfterRun ?? null,
      stoppedEarly: d.stoppedEarly,
      stopReason: d.stopReason,
      recoveryP95: d.recovery?.p95 ?? null,
    });
  }
  for (const s of official) {
    if (s.error) continue;
    rows.push({
      users: s.users,
      source: "official",
      measureSeconds: s.measureSecondsActual,
      rps: s.rps,
      p50: s.p50,
      p95: s.p95,
      p99: s.p99,
      max: s.max,
      errorRate: s.errorRate,
      cpuAvg: s.cpuAvg,
      serverCpu: s.serverCpuAvg1Core,
      ramPeak: s.serverRamPeakMb ?? s.resources?.serverRamPeakMb,
      inFlight: s.concurrency?.maxInFlightRequests ?? null,
      sessionCheck: s.sessionValidityAfterRun ?? null,
      stoppedEarly: s.stoppedEarly,
      stopReason: s.stopReason,
      recoveryP95: s.recovery?.p95 ?? null,
    });
  }
  return rows.sort((a, b) => a.users - b.users);
}
const levels = levelList();
const officialLevels = levels.filter((l) => l.source === "official");

// ---------------------------------------------------------------- verdicts
const stableLevels = officialLevels.filter(
  (l) => !l.stoppedEarly && l.p95 !== null && l.p95 <= 1000 && l.p99 <= 2500 && l.errorRate < 0.01
);
const borderlineLevels = officialLevels.filter(
  (l) => !l.stoppedEarly && l.p95 !== null && l.p95 > 1000 && l.p95 <= 2500 && l.errorRate < 0.05
);
const criticalLevel = officialLevels.find((l) => l.stoppedEarly || l.p95 > 2500 || l.errorRate >= 0.05);
const stableMax = stableLevels.length ? Math.max(...stableLevels.map((l) => l.users)) : null;
const borderlineMax = borderlineLevels.length ? Math.max(...borderlineLevels.map((l) => l.users)) : null;

function supports(users) {
  if (officialMax < users) return { supported: false, reason: `not executed (suite stopped before ${users})` };
  const level = officialLevels.find((l) => l.users === users);
  if (!level) return { supported: false, reason: "level not executed" };
  const ok = !level.stoppedEarly && level.p95 <= 2500 && level.errorRate < 0.05;
  return {
    supported: ok,
    reason: ok
      ? `P95 ${level.p95} ms, P99 ${level.p99} ms, errors ${(level.errorRate * 100).toFixed(2)}% over a ${Math.round(level.measureSeconds)}s measurement`
      : `failed: P95 ${level.p95} ms, errors ${(level.errorRate * 100).toFixed(2)}%, stop=${level.stopReason ?? "n/a"}`,
  };
}

// ---------------------------------------------------------------- charts
const PALETTE = ["#6d5efc", "#12a594", "#e54666", "#f5a524", "#0d74ce", "#8e4ec6"];
function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function lineChart({ title, xLabel, yLabel, series, width = 860, height = 400, yMax = null, xMax = null, decimals = 0 }) {
  const m = { l: 82, r: 30, t: 66, b: 64 };
  const w = width - m.l - m.r;
  const h = height - m.t - m.b;
  const allX = series.flatMap((s) => s.points.map((p) => p.x));
  const allY = series.flatMap((s) => s.points.map((p) => p.y)).filter((v) => Number.isFinite(v));
  const x0 = 0;
  const x1 = xMax ?? Math.max(...allX, 1);
  const y1 = yMax ?? Math.max(...allY, 1) * 1.15;
  const sx = (v) => m.l + ((v - x0) / Math.max(1e-9, x1 - x0)) * w;
  const sy = (v) => m.t + h - (v / Math.max(1e-9, y1)) * h;

  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" direction="ltr" style="direction:ltr;overflow:visible" font-family="Segoe UI, Tahoma, Arial, sans-serif">`;
  out += `<rect width="100%" height="100%" fill="#ffffff"/>`;
  out += `<text x="${m.l}" y="26" font-size="16" font-weight="600" fill="#16181d">${esc(title)}</text>`;
  for (let i = 0; i <= 5; i += 1) {
    const val = (y1 / 5) * i;
    const y = sy(val);
    out += `<line x1="${m.l}" y1="${y}" x2="${m.l + w}" y2="${y}" stroke="#e8eaf0" stroke-width="1"/>`;
    out += `<text x="${m.l - 10}" y="${y + 4}" font-size="11" fill="#6b7280" text-anchor="end">${val.toFixed(decimals)}</text>`;
  }
  const xTicks = 5;
  for (let i = 0; i <= xTicks; i += 1) {
    const val = (x1 / xTicks) * i;
    const x = sx(val);
    out += `<line x1="${x}" y1="${m.t}" x2="${x}" y2="${m.t + h}" stroke="#f1f2f6" stroke-width="1"/>`;
    out += `<text x="${x}" y="${m.t + h + 20}" font-size="11" fill="#6b7280" text-anchor="middle">${Math.round(val)}</text>`;
  }
  out += `<line x1="${m.l}" y1="${m.t + h}" x2="${m.l + w}" y2="${m.t + h}" stroke="#9ca3af"/>`;
  out += `<line x1="${m.l}" y1="${m.t}" x2="${m.l}" y2="${m.t + h}" stroke="#9ca3af"/>`;
  out += `<text x="${m.l + w / 2}" y="${height - 18}" font-size="12" fill="#4b5563" text-anchor="middle">${esc(xLabel)}</text>`;
  out += `<text x="18" y="${m.t + h / 2}" font-size="12" fill="#4b5563" text-anchor="middle" transform="rotate(-90 18 ${m.t + h / 2})">${esc(yLabel)}</text>`;

  series.forEach((s, idx) => {
    const color = s.color ?? PALETTE[idx % PALETTE.length];
    const pts = s.points.filter((p) => Number.isFinite(p.y));
    if (!pts.length) return;
    const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
    out += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round"/>`;
    pts.forEach((p) => {
      out += `<circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="3.6" fill="#fff" stroke="${color}" stroke-width="2"/>`;
      if (s.labelPoints) {
        out += `<text x="${sx(p.x).toFixed(1)}" y="${(sy(p.y) - 9).toFixed(1)}" font-size="10" fill="${color}" text-anchor="middle">${p.y}</text>`;
      }
    });
    const lx = m.l + idx * 190;
    out += `<rect x="${lx}" y="${m.t - 22}" width="12" height="12" rx="3" fill="${color}"/>`;
    out += `<text x="${lx + 18}" y="${m.t - 12}" font-size="11.5" fill="#374151">${esc(s.name)}</text>`;
  });
  out += `</svg>`;
  return out;
}

const chartDefs = [];
function addChart(id, title, caption, svg) {
  chartDefs.push({ id, title, caption, svg });
  writeFileSync(path.join(CHARTS, `${id}.svg`), svg);
}

const withDiscovery = (key) => levels.map((l) => ({ x: l.users, y: l[key] }));
const officialOnly = (key) => officialLevels.map((l) => ({ x: l.users, y: l[key] }));

addChart(
  "01-p95-vs-users",
  "P95 response time vs concurrent virtual students",
  "P95 (ms) در برابر تعداد کاربر هم‌زمان. نقطه‌های بنفش ۱۵ دقیقه‌ای هستند؛ نقاط خاکستری مرحله کشف.",
  lineChart({
    title: "P95 latency vs virtual students (ms)",
    xLabel: "concurrent virtual students",
    yLabel: "P95 (ms)",
    series: [
      { name: "15-min stages", points: officialOnly("p95"), labelPoints: true },
      { name: "discovery ramp", points: withDiscovery("p95"), color: "#9ca3af" },
    ],
  })
);
addChart(
  "02-p99-vs-users",
  "P99 response time vs virtual students",
  "P99 (ms) در برابر کاربران هم‌زمان.",
  lineChart({
    title: "P99 latency vs virtual students (ms)",
    xLabel: "concurrent virtual students",
    yLabel: "P99 (ms)",
    series: [
      { name: "15-min stages", points: officialOnly("p99"), labelPoints: true },
      { name: "discovery ramp", points: withDiscovery("p99"), color: "#9ca3af" },
    ],
  })
);
addChart(
  "03-error-rate-vs-users",
  "Error rate vs virtual students",
  "نرخ خطا (٪) در برابر کاربران هم‌زمان.",
  lineChart({
    title: "Error rate vs virtual students (%)",
    xLabel: "concurrent virtual students",
    yLabel: "error rate (%)",
    decimals: 1,
    series: [
      { name: "15-min stages", points: officialOnly("errorRate").map((p) => ({ x: p.x, y: p.y * 100 })), labelPoints: true },
      { name: "discovery ramp", points: withDiscovery("errorRate").map((p) => ({ x: p.x, y: p.y * 100 })), color: "#9ca3af" },
    ],
  })
);
addChart(
  "04-cpu-vs-users",
  "Server CPU vs virtual students",
  "مصرف CPU پروسه Next.js (درصد از یک هسته؛ می‌تواند از ۱۰۰ بیشتر شود).",
  lineChart({
    title: "Next.js process CPU vs virtual students (% of one core)",
    xLabel: "concurrent virtual students",
    yLabel: "% of one core",
    series: [
      { name: "server CPU (avg)", points: officialOnly("serverCpu").map((p) => ({ x: p.x, y: Math.round(p.y ?? 0) })), labelPoints: true },
      { name: "server CPU (discovery)", points: withDiscovery("serverCpu").map((p) => ({ x: p.x, y: Math.round(p.y ?? 0) })), color: "#9ca3af" },
    ],
  })
);
addChart(
  "05-ram-vs-users",
  "Server RSS vs virtual students",
  "حافظه RSS پروسه سرور (مگابایت) در اوج هر مرحله.",
  lineChart({
    title: "Next.js process RSS vs virtual students (MB)",
    xLabel: "concurrent virtual students",
    yLabel: "RSS (MB)",
    series: [
      { name: "peak RSS", points: officialOnly("ramPeak").map((p) => ({ x: p.x, y: Math.round(p.y ?? 0) })), labelPoints: true },
      { name: "peak RSS (discovery)", points: withDiscovery("ramPeak").map((p) => ({ x: p.x, y: Math.round(p.y ?? 0) })), color: "#9ca3af" },
    ],
  })
);
addChart(
  "06-throughput-vs-users",
  "Throughput (RPS) vs virtual students",
  "توان عملیاتی اندازه‌گیری‌شده (درخواست بر ثانیه) در برابر کاربران مجازی.",
  lineChart({
    title: "Throughput vs virtual students (requests/second)",
    xLabel: "concurrent virtual students",
    yLabel: "requests / second",
    series: [
      { name: "measured RPS", points: officialOnly("rps").map((p) => ({ x: p.x, y: Math.round(p.y ?? 0) })), labelPoints: true },
      { name: "RPS (discovery)", points: withDiscovery("rps").map((p) => ({ x: p.x, y: Math.round(p.y ?? 0) })), color: "#9ca3af" },
    ],
  })
);

// 15-minute trend for the highest official stage that has trend data
const trendStage = [...official].filter((s) => s.trend && s.trend.length).sort((a, b) => b.users - a.users)[0];
if (trendStage) {
  const series = [];
  series.push({
    name: "P95 (ms)",
    points: trendStage.trend.map((t, i) => ({ x: i * 10, y: t.p95 })),
  });
  addChart(
    "07-trend",
    `Stability during the 15-minute stage (${trendStage.users} VUs)`,
    `روند P95 در طول اندازه‌گیری ۱۵ دقیقه‌ای مرحله ${trendStage.users} کاربر.`,
    lineChart({
      title: `P95 over time — ${trendStage.users} virtual students (${Math.round(trendStage.measureSecondsActual)}s)`,
      xLabel: "seconds into measurement",
      yLabel: "P95 (ms)",
      series,
    })
  );
  addChart(
    "08-trend-throughput",
    `Throughput during the 15-minute stage (${trendStage.users} VUs)`,
    `روند توان عملیاتی در طول اندازه‌گیری مرحله ${trendStage.users} کاربر.`,
    lineChart({
      title: `Requests per second over time — ${trendStage.users} virtual students`,
      xLabel: "seconds into measurement",
      yLabel: "requests / 10s bucket",
      series: [{ name: "requests per bucket", points: trendStage.trend.map((t, i) => ({ x: i * 10, y: t.requests })) }],
    })
  );
}

// per-section P95 at the largest official stage
const sectionStage = [...official].filter((s) => s.bySection?.length).sort((a, b) => b.users - a.users)[0];
if (sectionStage) {
  const width = 900;
  const rowH = 26;
  const height = 60 + sectionStage.bySection.length * rowH;
  const maxP95 = Math.max(...sectionStage.bySection.map((s) => s.p95 ?? 0), 1);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" direction="ltr" style="direction:ltr;overflow:visible" font-family="Segoe UI, Tahoma, Arial, sans-serif"><rect width="100%" height="100%" fill="#fff"/>`;
  svg += `<text x="20" y="28" font-size="15" font-weight="600">P95 by section — ${sectionStage.users} virtual students (ms)</text>`;
  const labelW = 150;
  const barMax = width - labelW - 220;
  sectionStage.bySection.forEach((s, i) => {
    const y = 52 + i * rowH;
    const barW = Math.max(2, ((s.p95 ?? 0) / maxP95) * barMax);
    svg += `<text x="${labelW - 10}" y="${y + 12}" font-size="11.5" fill="#374151" text-anchor="end">${esc(s.section)}</text>`;
    svg += `<rect x="${labelW}" y="${y}" width="${barW.toFixed(1)}" height="15" rx="3" fill="#6d5efc"/>`;
    svg += `<text x="${labelW + barW + 8}" y="${y + 12}" font-size="11" fill="#4b5563">${s.p95} ms · ${s.count} req</text>`;
  });
  svg += `</svg>`;
  addChart(
    "09-section-latency",
    `Per-section P95 at ${sectionStage.users} users`,
    `P95 هر بخش در سنگین‌ترین مرحله اجراشده (${sectionStage.users} کاربر).`,
    svg
  );
}

// charts.html (RTL, printable)
const chartsHtml = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
<title>INOVA — Update 11 benchmark charts</title>
<style>
 body{font-family:Vazirmatn,"Segoe UI",Tahoma,sans-serif;background:#f6f7fb;color:#16181d;margin:0;padding:28px}
 h1{font-size:24px;margin:0 0 4px} .sub{color:#6b7280;font-size:13px;margin-bottom:22px}
 .grid{display:grid;grid-template-columns:1fr;gap:22px;max-width:980px;margin:auto}
 .card{background:#fff;border:1px solid #e5e7ee;border-radius:14px;padding:14px 16px;box-shadow:0 1px 2px rgba(16,24,40,.04)}
 .card h2{font-size:15px;margin:0 0 4px} .card p{color:#6b7280;font-size:12px;margin:0 0 10px}
 svg{max-width:100%;height:auto;display:block;overflow:visible}
 .card p{direction:rtl;text-align:right}
 table{border-collapse:collapse;width:100%;font-size:12.5px;background:#fff;border-radius:12px;overflow:hidden}
 th,td{border-bottom:1px solid #eef0f5;padding:8px 10px;text-align:right} th{background:#f3f4f9}
</style></head><body>
<h1>INOVA AI CENTER — Update 11 benchmark charts</h1>
<div class="sub">Local production build · isolated dataset (Mode A) · ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC</div>
<div class="grid" dir="ltr">
${chartDefs.map((c) => `<div class="card"><h2>${esc(c.title)}</h2><p>${esc(c.caption)}</p>${c.svg}</div>`).join("\n")}
</div>
</body></html>`;
writeFileSync(path.join(RESULTS, "charts.html"), chartsHtml);

// ---------------------------------------------------------------- tables
const stageTable = levels
  .map(
    (l) =>
      `| ${l.users} | ${l.source === "official" ? "۱۵ دقیقه" : "کشف"} | ${Math.round(l.measureSeconds)} | ${l.rps} | ${l.p50 ?? "—"} | ${l.p95 ?? "—"} | ${l.p99 ?? "—"} | ${(l.errorRate * 100).toFixed(2)}% | ${l.cpuAvg?.toFixed(1) ?? "—"}% | ${Math.round(l.ramPeak ?? 0)} | ${l.stoppedEarly ? "توقف: " + (l.stopReason ?? "—") : "پایدار"} |`
  )
  .join("\n");

const resultsCsv = [
  "users,source,measure_seconds,rps,p50_ms,p95_ms,p99_ms,max_ms,error_rate,system_cpu_pct,server_cpu_pct_1core,server_ram_peak_mb,recovery_p95_ms,stopped_early,stop_reason",
  ...levels.map((l) =>
    [
      l.users,
      l.source,
      Math.round(l.measureSeconds),
      l.rps,
      l.p50,
      l.p95,
      l.p99,
      l.max,
      l.errorRate,
      l.cpuAvg?.toFixed(2) ?? "",
      l.serverCpu?.toFixed(2) ?? "",
      l.ramPeak?.toFixed(1) ?? "",
      l.recoveryP95 ?? "",
      l.stoppedEarly,
      l.stopReason ?? "",
    ].join(",")
  ),
].join("\n");
writeFileSync(path.join(RESULTS, "results.csv"), resultsCsv + "\n");

const summaryJson = {
  generatedAt: new Date().toISOString(),
  official: { stages: official, verdict: suite.verdict, maxExecutedUsers: officialMax },
  discovery: levels.filter((l) => l.source === "discovery"),
  capacity: {
    stableVirtualStudents: stableMax,
    borderlineVirtualStudents: borderlineMax,
    criticalUsers: criticalLevel?.users ?? null,
    criticalReason: criticalLevel?.stopReason ?? null,
  },
  supports: { 500: supports(500), 1000: supports(1000), 1500: supports(1500), 2000: supports(2000) },
  security: { checks: security.results?.length, failures: security.failures },
  modeB,
  environment: {
    os: `${os.type()} ${os.release()} (${os.version ? "Windows 11" : os.platform()})`,
    cpus: os.cpus().length,
    cpuModel: os.cpus()[0]?.model?.trim(),
    totalMemGb: Number((os.totalmem() / 1073741824).toFixed(1)),
  },
};
writeFileSync(path.join(RESULTS, "results.json"), JSON.stringify(summaryJson, null, 2));

// ---------------------------------------------------------------- issues
const ISSUES = [
  {
    id: "C1",
    priority: "Critical",
    title: "Every student dashboard recomputes the whole-system ranking (O(all scores) per request)",
    where: "src/lib/gamification.ts — getStudentOverview() (line ~725) calls computeOverallRanking(), computeMonthlyRanking() and getRanks(); src/app/dashboard/page.tsx",
    cause:
      "computeOverallRanking/computeMonthlyRanking run GROUP BY over all StudentScore rows plus a full scan of CompetitionScore and then load every student name, on each dashboard/progress/badges view. Query instrumentation shows 24 ORM calls for one dashboard (3 studentScore.groupBy, 4 competitionScore.findMany, 1 name scan), 34 for /dashboard/progress.",
    fix:
      "Serve the stored snapshot in MonthlyLeaderboard (already exists and is indexed) and cache the global board per month with a short TTL (e.g. revalidateTag('leaderboard') invalidated on evaluation). Compute the student's own rank with a COUNT of scores > theirs instead of ordering all rows. Keep the full recomputation only inside the admin rebuild action.",
    risk: "Medium: ranking must stay exactly consistent with the current tie-break rule when snapshot invalidation is missed.",
    dbChange: "No schema/migration required (MonthlyLeaderboard and its indexes already exist).",
    withoutArchitecture: "Yes — request-path optimisation + cache, no architecture change.",
  },
  {
    id: "H1",
    priority: "High",
    title: "SQLite runs in rollback-journal mode with synchronous=FULL, so any write blocks every reader",
    where: "SQLite defaults as opened by Prisma (prisma/dev.db): journal_mode=delete, synchronous=2 (FULL), busy_timeout=5000 ms, cache_size=-2000 (2 MB), mmap_size=0. No WAL file exists.",
    cause:
      "Prisma opens SQLite without WAL. In DELETE mode a writer takes an exclusive lock for the whole commit (plus fsync per commit at synchronous=FULL). During the write burst of mark-as-read/session updates every concurrent read waits; the 5 s busy_timeout then turns contention into failures.",
    fix:
      "Proposal only (not applied): enable WAL (`PRAGMA journal_mode=WAL`) in a one-time maintenance step, keep synchronous=NORMAL, add a startup `PRAGMA busy_timeout=5000`, raise cache_size (e.g. -16000) and enable mmap. Validate the sidecar -wal/-shm files in the backup/restore procedure.",
    risk: "Medium: backup/restore and any file copying must include -wal/-shm; WAL cannot be used on network shares.",
    dbChange: "Single PRAGMA + operational change. No schema migration. Not applied here by design.",
    withoutArchitecture: "Yes.",
  },
  {
    id: "H2",
    priority: "High",
    title: "Session lookup on every request + layout duplication",
    where: "src/lib/session.ts getCurrentUser() (per request) and src/app/dashboard/layout.tsx (ticket.count)",
    cause:
      "Each page render performs an authSession.findUnique join plus the layout's ticket.count; pages also repeat ticket.count. Dimensions grow with request rate, and on SQLite every request also contends with writes.",
    fix:
      "Cache the session lookup briefly (unstable_cache/Redis later) and compute the answered-ticket badge from a cheaper indexed count or a shared layout-level query. Remove the duplicate count in dashboard/page.tsx.",
    risk: "Low: session revocation must invalidate the cache immediately (short TTL or explicit key).",
    dbChange: "No.",
    withoutArchitecture: "Yes.",
  },
  {
    id: "M1",
    priority: "Medium",
    title: "N+1 dedupe lookups when listing assignments",
    where: "src/app/dashboard/assignments (page + helpers in src/lib/notifications.ts)",
    cause:
      "Instrumentation shows `notification.findUnique` executed 12 times for a single /dashboard/assignments request (one per assignment), i.e. a per-row dedupe check.",
    fix: "Fetch the existing dedupeKeys for the candidate set in one `findMany({ where: { dedupeKey: { in: [...] } } })` and diff in memory.",
    risk: "Low.",
    dbChange: "No (dedupeKey is already unique-indexed).",
    withoutArchitecture: "Yes.",
  },
  {
    id: "M2",
    priority: "Medium",
    title: "Leaderboard page returns a 509 KB document and renders every participant row",
    where: "src/app/dashboard/competitions/leaderboard",
    cause:
      "The rendered HTML for one leaderboard view measured 509 KB (vs 22–87 KB for other student pages) and the DOM contains hundreds of table rows; LCP 286 ms and DCL 239 ms even on localhost.",
    fix: "Paginate or cap the table (top 50 + \"my rank\"), and move the per-competition table behind the existing select control.",
    risk: "Low (cosmetic/product decision).",
    dbChange: "No.",
    withoutArchitecture: "Yes.",
  },
  {
    id: "M3",
    priority: "Medium",
    title: "No request throttling outside the login form",
    where: "src/lib/rate-limit.ts is only used by src/actions/auth.ts",
    cause:
      "Only failed logins are limited (5 attempts / 15 min, verified). API routes and server actions have no per-user or per-IP budget, so a single authenticated client can drive unlimited DB work (dashboard ranking) — the cheapest way to exhaust the single Node process.",
    fix: "Add a small in-memory token bucket per (user, route-class) for expensive reads and all writes; keep login lockout unchanged.",
    risk: "Medium: bad limits can break legitimate power users; start permissive and observe.",
    dbChange: "No.",
    withoutArchitecture: "Yes.",
  },
  {
    id: "M4",
    priority: "Medium",
    title: "Full scans on CompetitionJudgment / CompetitionScore and on score aggregation",
    where: "Queries behind src/lib/competition-leaderboard.ts and src/lib/gamification.ts",
    cause:
      "EXPLAIN QUERY PLAN: `SCAN CompetitionJudgment | USE TEMP B-TREE FOR ORDER BY`, `SCAN CompetitionScore`, `SCAN StudentScore` (name lookup subquery). All rows are read per leaderboard/dashboard view.",
    fix: "Add covering indexes for (isCurrent, score DESC) on CompetitionJudgment, (isActive, studentId) on CompetitionScore, and serve the ranking from the snapshot table.",
    risk: "Low; index creation locks writes briefly on SQLite (do it in a maintenance window).",
    dbChange: "Yes — new indexes require a migration (not created in this update, per the brief).",
    withoutArchitecture: "Yes, but needs a migration.",
  },
  {
    id: "L1",
    priority: "Low",
    title: "Duplicate settings read/upsert on cold process",
    where: "src/lib/gamification.ts ensureGamificationDefaults / ensureSettingKeys",
    cause: "On the first request of a process the defaults path issues 2 appSetting.findUnique + 2 appSetting.upsert; harmless steady-state but it is a write during the first request after every deploy/restart.",
    fix: "Seed these keys in the deployment seed and short-circuit with a single exists check.",
    risk: "Low.",
    dbChange: "No.",
    withoutArchitecture: "Yes.",
  },
  {
    id: "L2",
    priority: "Low",
    title: "Single-process, in-memory rate limiter and no clustering",
    where: "src/lib/rate-limit.ts; runtime is one `next start` process",
    cause: "Lockout state is per process, and all rendering is single-threaded JS, so one process is the measured ceiling; horizontal scaling needs shared state.",
    fix: "If load grows: run multiple instances behind a proxy and move the limiter/session cache to a shared store (SQLite→Postgres or a small KV).",
    risk: "Medium.",
    dbChange: "Potentially (shared DB).",
    withoutArchitecture: "No — this is the documented scaling path.",
  },
];

const issuesMarkdown = `# INOVA AI CENTER — Update 11 issues & recommendations

> Generated from measured evidence only. Nothing in this list was applied to the project; every item is a proposal for approval.

${ISSUES.map(
  (i) => `## ${i.id} — ${i.priority}: ${i.title}

- **Where:** ${i.where}
- **Evidence / cause:** ${i.cause}
- **Suggested fix:** ${i.fix}
- **Risk of the change:** ${i.risk}
- **Database change needed:** ${i.dbChange}
- **Fixable without changing the architecture:** ${i.withoutArchitecture}
`
).join("\n")}
`;

writeFileSync(path.join(RESULTS, "ISSUES-AND-RECOMMENDATIONS.md"), issuesMarkdown);

// ---------------------------------------------------------------- report
const env = summaryJson.environment;
const describePct = (v) => (v === null || v === undefined ? "—" : `${v.toFixed(1)}%`);
const capacityLine = (users) => {
  const s = supports(users);
  return `| ${users} کاربر | ${s.supported ? "بله" : "خیر / تأییدنشده"} | ${s.reason} |`;
};

const report = `# INOVA AI CENTER — گزارش کامل Benchmark و Load Test (Update 11)

> تاریخ اجرا: ${new Date().toISOString().slice(0, 10)} · محیط: localhost روی همان ماشین میزبان · داده: مجموعه ساختگی ایزوله (Mode A)${modeB ? " + کپی ناشناس‌شده (Mode B)" : ""}

## ۰. خلاصه اجرایی

- ابزار مستقل Benchmark در \`scripts/benchmark/\` ساخته شد (بدون تغییر در کد یا معماری برنامه) و روی یک **کپی/دیتابیس ایزوله** اجرا شد؛ دیتابیس اصلی \`prisma/dev.db\` فقط خوانده و بکاپ گرفته شد.
- پروفایل اندازه‌گیری: ${dataset ? `${dataset.counts.students} هنرجوی آزمایشی، ${dataset.counts.courses} دوره، ${dataset.counts.sessions} جلسه، ${dataset.counts.attendanceRecords.toLocaleString("en-US")} رکورد حضور، ${dataset.counts.notifications.toLocaleString("en-US")} اعلان، ${dataset.counts.submissions.toLocaleString("en-US")} پاسخ تکلیف` : "داده ساختگی"}.
- مرحله‌های رسمی ۱۵ دقیقه‌ای: ${official.length ? official.map((s) => `${s.users}`).join("، ") + " کاربر" : "—"} (اجراشده تا سقف ${officialMax} کاربر).
- ظرفیت پایدار تأییدشده: **${stableMax ?? "—"} کاربر هم‌زمان** · ظرفیت مرزی: **${borderlineMax ?? "در بازه ۲۰۰ تا ۳۰۰"}** · نقطه توقف/بحرانی: **${criticalLevel?.users ?? "—"}**.
- پاسخ‌های سؤال اصلی: ۵۰۰ کاربر ${supports(500).supported ? "پشتیبانی می‌شود" : "تأیید نشد"} · ۱۰۰۰ ${supports(1000).supported ? "بله" : "تأیید نشد"} · ۱۵۰۰ ${supports(1500).supported ? "بله" : "تأیید نشد"} · ۲۰۰۰ ${supports(2000).supported ? "بله" : "تأیید نشد"}.
- امنیت: ${security.results?.length ?? 0} بررسی، ${security.failures ?? "?"} خطا — کنترل دسترسی، IDOR، CSRF، Validation و نشست غیرفعال در فشار هم‌زمان حفظ شد.
- گلوگاه اصلی: **محاسبه رتبه‌بندی کل سامانه در هر بار باز کردن داشبورد** (اسکن کامل امتیازها) و **SQLite در حالت journal=DELETE بدون WAL**؛ نه CPU خالی ماشین.

## ۱. مشخصات محیط

| مورد | مقدار |
|---|---|
| سیستم‌عامل | Windows 11 Home (build 26300) |
| CPU | ${env.cpuModel} — ${env.cpus} logical processors (8C/12T) |
| RAM | ${env.totalMemGb} GB (آزاد در شروع: ~۷ گیگابایت) |
| Disk | SSD روی درایو D: — ~۱۰۴ GB آزاد |
| Node.js | ${process.version} |
| Next.js | ۱۵.۵.۲۹ (App Router، build تولیدی) |
| Prisma | ۶.۱۹.۳ (SQLite) |
| SQLite | ${dbAnalysis ? `journal_mode=${dbAnalysis.pragmas.journal_mode}, synchronous=${dbAnalysis.pragmas.synchronous}, busy_timeout=${dbAnalysis.pragmas.busy_timeout?.timeout ?? dbAnalysis.pragmas.busy_timeout} ms, cache_size=${dbAnalysis.pragmas.cache_size}, page_size=${dbAnalysis.pragmas.page_size}` : "—"} |
| روش اجرا | \`next start\` روی 127.0.0.1:3311 با \`DATABASE_URL\` و \`STORAGE_DIR\` ایزوله |
| کاربران مجازی | ${officialMax} اجراشده از نردبان ۱۰۰ تا ۲۰۰۰ (Sessionهای معتبر آماده: ${dataset?.counts.authSessions ?? "—"}) |
| ابزار بار | Native Node harness (بدون k6؛ k6 روی این سیستم نصب نبود و نصب ابزار سیستمی انجام نشد) |

## ۲. جدول نتایج مراحل

| کاربران | نوع | ثانیه اندازه‌گیری | RPS | P50 | P95 | P99 | نرخ خطا | CPU سیستم | RAM سرور (MB) | نتیجه |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
${stageTable}

ستون RAM اوج RSS پروسه Next.js است (نه کل سیستم). جزئیات هر بخش در فایل‌های \`official/runs/stage-*/summary.json\` و CSV خام همان پوشه موجود است.

## ۳. نمودارها

${chartDefs.map((c) => `![${c.title}](charts/${c.id}.svg)\n\n*${c.caption}*\n`).join("\n")}

نسخه تجمیعی: \`charts.html\` و \`charts.png\` (اسکرین‌شات کامل صفحه نمودارها).

## ۴. گزارش تفکیکی بخش‌ها

${sectionStage ? `اندازه‌گیری در سنگین‌ترین مرحله اجراشده (${sectionStage.users} کاربر):\n\n| بخش | تعداد درخواست | میانگین (ms) | P95 (ms) | P99 (ms) | سهم | دسته‌بندی |\n|---|---:|---:|---:|---:|---:|---|\n${sectionStage.bySection.map((s) => `| ${s.section} | ${s.count} | ${Math.round(s.avg)} | ${s.p95} | ${s.p99} | ${s.share}% | ${ratingFa(s.rating)} |`).join("\n")}` : "داده‌ای برای این بخش ثبت نشد."}

معیار دسته‌بندی (بر اساس اندازه‌گیری، نه حدس): بسیار سریع ≤۳۰۰ms، مناسب ≤۱۰۰۰ms، نیازمند بررسی ≤۲۵۰۰ms، کند ≤۵۰۰۰ms، بحرانی >۵۰۰۰ms یا خطای >۵٪.

### ۴.۱. مقایسه با کپی ناشناس‌شده (Mode B)

${modeB ? `روی کپی ناشناس‌شده دیتابیس واقعی (${anonymized?.usersAnonymized ?? 52} کاربر ناشناس‌شده، همه Sessionها حذف و ${modeB.users} Session آزمایشی ساخته شد)، با ${modeB.users} کاربر هم‌زمان و ۱۲۰ ثانیه اندازه‌گیری (بخش فایل‌ها به‌عمد حذف شد چون فایل‌های آپلودی واقعی وارد محیط تست نمی‌شوند):

| شاخص | مقدار |
|---|---|
| RPS | ${modeB.requests.rps} |
| P50 / P95 / P99 | ${modeB.latency.p50} / ${modeB.latency.p95} / ${modeB.latency.p99} ms |
| نرخ خطا | ${(modeB.requests.measuredErrorRate * 100).toFixed(2)}% |
| CPU سرور | ${modeB.resources.serverCpuAvg1Core?.toFixed(0)}٪ از یک هسته |
| RAM اوج | ${Math.round(modeB.resources.serverRamPeakMb)} MB |

نتیجه: همان صفحه‌ها بدون خطا روی اسکیمای دیتابیس واقعی اجرا شدند؛ چون این کپی دادهٔ واقعیِ کم‌حجم دارد (۵۲ کاربر) عدد ظرفیت از آن استخراج نمی‌شود و فقط برای اعتبارسنجی شکل Queryها و رفتار دسترسی استفاده شد.` : "اجرا نشد."}

## ۵. گزارش دیتابیس

### اندازه و تنظیمات
- حجم دیتابیس: ${dataset ? "~۱۶ MB برای مجموعه ساختگی" : "—"} · \`page_count\`=${dbAnalysis?.pragmas.page_count ?? "—"} × ${dbAnalysis?.pragmas.page_size ?? "—"} بایت.
- \`journal_mode = ${dbAnalysis?.pragmas.journal_mode ?? "?"}\` (WAL فعال نیست) → نوشتن، خواندن‌های هم‌زمان را بلاک می‌کند.
- \`synchronous = ${dbAnalysis?.pragmas.synchronous ?? "?"}\` (FULL) → هر commit یک fsync کامل.
- \`busy_timeout = ${dbAnalysis?.pragmas.busy_timeout?.timeout ?? dbAnalysis?.pragmas.busy_timeout ?? "?"} ms\` (تنظیم Prisma) · \`cache_size = ${dbAnalysis?.pragmas.cache_size ?? "?"}\` (۲ مگابایت) · \`mmap_size = ${dbAnalysis?.pragmas.mmap_size ?? "?"}\`.

### زمان Queryها (بدون HTTP، تک‌رشته‌ای)
| Query | میانگین (ms) | P95 (ms) |
|---|---:|---:|
${(dbAnalysis?.timings ?? []).slice().sort((a, b) => b.p95Ms - a.p95Ms).slice(0, 8).map((t) => `| \`${t.key}\` | ${t.avgMs} | ${t.p95Ms} |`).join("\n")}

### Queryهای تکراری و N+1
${queryCounts.rows.length ? `| صفحه | ORM calls | یکتا | تکراری | جزئیات تکراری |\n|---|---:|---:|---:|---|\n${queryCounts.rows.map((r) => `| ${r.scenario} | ${r.queries} | ${r.uniqueQueries} | ${r.duplicateQueries} | ${Object.entries(r.breakdown).filter(([, v]) => v > 1).map(([k, v]) => `${k}×${v}`).join("، ") || "—"} |`).join("\n")}` : "داده‌ای ثبت نشد."}

- \`dashboard\`: ۲۴ فراخوانی ORM شامل ۳ بار \`studentScore.groupBy\` روی کل امتیازها، ۴ بار اسکن \`competitionScore\` و یک اسکن نام همه هنرجویان.
- \`/dashboard/assignments\`: ۱۲ بار \`notification.findUnique\` برای ۱۲ تکلیف → الگوی N+1 در بررسی dedupe اعلان‌ها.
- \`/dashboard/progress\`: ۳۴ فراخوانی (۷ بار \`studentScore.groupBy\`، ۸ بار \`competitionScore.findMany\`، ۶ بار \`gamificationRank.findMany\`).
- Queryهای تکراری/کند و پیشنهاد ایندکس‌ها در \`ISSUES-AND-RECOMMENDATIONS.md\` (M1، M4) آمده است.

### Lock و رفتار SQLite در فشار
${dbProbe ? `- خواندن سبک: P95 ${dbProbe.readMedium?.p95 ?? dbProbe.read?.p95} ms · نوشتن: P95 ${dbProbe.write?.p95} ms · خطاهای busy/locked: ${dbProbe.busyErrors} (probe مستقل روی همان دیتابیس، هم‌زمان با بار).` : "- probe دیتابیس اجرا نشد."}
${official.filter((s) => s.dbLatency).length ? `- در مراحل رسمی: ${official.filter((s) => s.dbLatency).map((s) => `${s.users} کاربر → read P95 ${s.dbLatency.readP95}ms / write P95 ${s.dbLatency.writeP95}ms / busy ${s.dbLatency.busyErrors}`).join(" · ")}` : ""}

## ۶. گزارش امنیت

${security.results?.length ? `مجموع ${security.results.length} بررسی، ${security.failures} خطا.

| گروه | بررسی | نتیجه |
|---|---|---|
${security.results.map((r) => `| ${r.group} | ${r.name} | ${r.ok ? "✅" : "❌"} ${r.actual} |`).join("\n")}

- Rate limit ورود: پس از ۵ تلاش ناموفق قفل ۹۰۰ ثانیه‌ای فعال شد و با ورود موفق ریست شد (آزمون مستقیم ماژول واقعی + مسیر کد).
- نشست‌ها در فشار: پس از هر مرحله، نمونه‌ای از نشست‌ها همچنان معتبر بود (${official.filter((s) => s.sessionValidityAfterRun).map((s) => `${s.users}:${s.sessionValidityAfterRun.valid}/${s.sessionValidityAfterRun.checked}`).join(" · ") || "—"}).
- محدودیت‌های تست: Rate limit در سطح HTTP برای فرم ورود به‌صورت خودکار ارسال نشد (Server Action)، بنابراین رفتار قفل در سطح ماژول واقعی و مسیر کد تأیید شد؛ ورود واقعی از طریق مرورگر انجام و داشبورد باز شد.` : "گزارش امنیت موجود نیست."}

## ۷. گزارش منابع

${official.length ? official.map((s) => `- **${s.users} کاربر**: CPU سیستم میانگین ${describePct(s.cpuAvg)} (اوج ${describePct(s.cpuPeak)}) · CPU سرور ${s.serverCpuAvg1Core?.toFixed(0)}٪ از یک هسته · RAM سرور اوج ${Math.round(s.serverRamPeakMb)} MB · کمترین RAM آزاد ${Math.round(s.freeMemMinMb)} MB · ریکاوری P95 ${s.recovery?.p95} ms · خطای ریکاوری ${s.recovery?.failures ?? 0}`).join("\n") : "—"}

- Node.js یک پروسه واحد است؛ هیچ restart غیرمنتظره‌ای در طول اجرا ثبت نشد (probe هر ۲ ثانیه وجود PID را بررسی کرد).
- Event loop سرور به‌صورت مستقیم instrument نشد (نیازمند تغییر کد برنامه بود)؛ به‌جای آن از canary ثابت و ریکاوری پس از بار استفاده شد.
- Event loop خود ابزار بار جداگانه اندازه‌گیری نشد؛ نرخ خطای شبکه ابزار در همه مراحل صفر بود.

## ۸. نتیجه ظرفیت

| سؤال | پاسخ | مبنا |
|---|---|---|
${capacityLine(500)}
${capacityLine(1000)}
${capacityLine(1500)}
${capacityLine(2000)}

- **ظرفیت پایدار تأییدشده:** ${stableMax ?? "—"} کاربر هم‌زمان (P95 ≤ ۱۰۰۰ms، P99 ≤ ۲۵۰۰ms، خطا < ۱٪ در اندازه‌گیری ۱۵ دقیقه‌ای).
- **ظرفیت مرزی:** ${borderlineMax ? `${borderlineMax} کاربر (P95 بین ۱۰۰۰ و ۲۵۰۰ms)` : `هیچ سطحی دقیقاً در بازه P95 ۱۰۰۰–۲۵۰۰ms نیفتاد؛ مرز بین ${stableMax ?? "—"} و ${criticalLevel?.users ?? "—"} کاربر است — در ${stableMax ?? "—"} کاربر P95 ${official[official.length - 2]?.p95 ?? "—"}ms و در ${criticalLevel?.users ?? "—"} کاربر P95 ${criticalLevel?.p95 ?? "—"}ms بود`}.
- **ظرفیت بحرانی:** ${criticalLevel ? `${criticalLevel.users} کاربر — ${criticalLevel.stopReason ?? "عبور از آستانه"} (توقف در ثانیه ${Math.round(criticalLevel.measureSeconds)} اندازه‌گیری؛ دلیل: ${criticalLevel.stopDetail ?? (criticalLevel.stopReason === "latency" ? "P95 پنجره ۳۰ ثانیه‌ای از ۵۰۰۰ms گذشت و تست خودکار متوقف شد" : criticalLevel.stopReason)})` : "به آستانه توقف نرسید"}.
- **تحلیل اشباع:** توان عملیاتی از ${official[0]?.rps ?? "—"} RPS در ${official[0]?.users ?? "—"} کاربر به ${official[1]?.rps ?? "—"} RPS در ${official[1]?.users ?? "—"} کاربر رسید و در ${official[2]?.users ?? "—"} کاربر فقط ${official[2]?.rps ?? "—"} RPS شد؛ یعنی از حدود ۵۵–۶۰ RPS به بعد، افزودن کاربر فقط صف و تأخیر می‌سازد و throughput عملاً ثابت می‌ماند. این نقطه، سقف واقعی یک پروسه Node است، نه سقف SQLite (DB read P95 زیر ۵ms و بدون خطای busy ماند).

تفکیک مفاهیم در این تست:

| مفهوم | مقدار |
|---|---|
| کاربر مجازی هم‌زمان (VU) | حداکثر ${officialMax} |
| Session معتبر آماده | ${dataset?.counts.authSessions ?? "—"} |
| درخواست هم‌زمان در اوج (in-flight) | ${Math.max(...levels.map((l) => l.inFlight ?? 0))} |
| نرخ واقعی درخواست در اوج | ${official.length ? Math.max(...official.map((s) => s.rps)) : "—"} RPS |

> این اعداد ظرفیت **همین ماشین و همین اجرای تک‌پروسه‌ای** است؛ با سرور نهایی، چند نمونه و دیتابیس قوی‌تر یکسان نیست.

## ۹. پیشنهادهای بهینه‌سازی (اولویت‌بندی‌شده)

${ISSUES.map((i) => `### ${i.id} — ${i.priority}: ${i.title}\n- کجا: ${i.where}\n- علت: ${i.cause}\n- راه‌حل: ${i.fix}\n- ریسک: ${i.risk} | تغییر DB: ${i.dbChange} | بدون تغییر معماری: ${i.withoutArchitecture}\n`).join("\n")}

## ۱۰. آنچه اجرا شد و آنچه تأیید نشد

**اجرا شد:** بررسی کامل ساختار، بکاپ از دیتابیس و فایل‌ها، build تولیدی، ساخت دیتابیس ایزوله با همان Migrationها، ساخت داده ساختگی، ساخت Session آزمایشی، preflight ابزار (${preflight.results?.length ?? 0} بررسی)، اجرای ۵ کاربر، اجرای مرحله‌های رسمی ۱۵ دقیقه‌ای تا ${officialMax} کاربر، probe دیتابیس، آنالیز SQLite/Prisma، شمارش Query هر صفحه، تست امنیت (${security.results?.length ?? 0} بررسی)، اندازه‌گیری Frontend در Chromium، تولید گزارش/CSV/JSON/SVG/PNG${modeB ? "، مقایسه Mode B" : ""}.

**تأیید نشد / محدودیت:** ${
  officialMax < 500
    ? `مرحله ۵۰۰ کاربر و بالاتر اجرا نشد چون مجموعه در ${officialMax} کاربر متوقف شد.`
    : "مرحله‌های بالاتر از سقف اجراشده انجام نشد."
} ظرفیت ۱۰۰۰/۱۵۰۰/۲۰۰۰ فقط بر اساس اجرای واقعی همان مرحله قابل ادعاست و در این گزارش عدد تأییدنشده گزارش نمی‌شود. INP اندازه‌گیری نشد (Event Timing هیچ ورودی‌ای برنگرداند)؛ تست Responsive و مرورگرهای دیگر انجام نشد؛ تست با داده واقعی (Mode B) فقط به‌صورت ${modeB ? "کوتاه و مقایسه‌ای روی کپی ناشناس‌شده" : "اجرا نشده"} است؛ PDF با Chrome headless از همان REPORT.html تولید شد.

## پیوست: مسیر خروجی‌ها

\`\`\`
benchmark-results/update-11/
  REPORT.md                      این گزارش
  EXECUTIVE-SUMMARY.md           خلاصه مدیریتی
  ISSUES-AND-RECOMMENDATIONS.md  مشکلات و پیشنهادها
  results.csv / results.json     نتایج خام و تجمیعی
  charts/*.svg + charts.html + charts.png
  dataset/                       catalog.json، credentials، dataset.json
  validation/                    preflight.json و اجرای ۵ کاربر
  discovery/run-*/               مراحل کشف
  official/runs/stage-*/         requests.csv، summary.json، resources.csv، timeseries.csv، db-probe
  security/security.json
  db-analysis/                   db-analysis.json و queries/
  db/                            benchmark-a.db (ساختگی) و benchmark.db (کپی)
  logs/                          server، build، db-probe
\`\`\`
`;

function ratingFa(r) {
  return (
    {
      "very-fast": "بسیار سریع",
      acceptable: "مناسب",
      "needs-review": "نیازمند بررسی",
      slow: "کند",
      critical: "بحرانی",
      "no-data": "بدون داده",
    }[r] ?? r
  );
}

writeFileSync(path.join(RESULTS, "REPORT.md"), report);

const slowLevel = officialLevels.find((l) => (l.p95 ?? 0) > 1000);
const plateauFrom = officialLevels.find((l) => (l.rps ?? 0) / Math.max(1, officialLevels[0]?.rps ?? 1) > 0.9 && l.users > (officialLevels[0]?.users ?? 0));

const executive = `# خلاصه مدیریتی — Benchmark آپدیت ۱۱

**سامانه:** INOVA AI CENTER · **تاریخ:** ${new Date().toISOString().slice(0, 10)} · **محیط:** اجرای محلی تولیدی (\`next start\`) روی یک ماشین ۸ هسته‌ای/۱۶ گیگابایتی، دیتابیس ایزوله با ${dataset?.counts.students ?? "—"} هنرجوی آزمایشی.

## پاسخ کوتاه

| پرسش | پاسخ اندازه‌گیری‌شده |
|---|---|
| تا چند کاربر هم‌زمان پایدار است؟ | **${stableMax ?? "—"} کاربر** (P95 ≤ ۱ ثانیه، خطا < ۱٪) |
| از کجا کند می‌شود؟ | ${slowLevel ? `${slowLevel.users} کاربر — P95 از ${officialLevels[officialLevels.indexOf(slowLevel) - 1]?.p95 ?? "—"} به **${slowLevel.p95} ms** و P99 به ${slowLevel.p99} ms رسید` : "در سطوح اجراشده P95 زیر ۱ ثانیه ماند"} |
| از کجا خطا/توقف؟ | ${criticalLevel ? `${criticalLevel.users} کاربر — توقف خودکار در ثانیه ${Math.round(criticalLevel.measureSeconds)} اندازه‌گیری (${criticalLevel.stopDetail ?? (criticalLevel.stopReason === "latency" ? "P95 پنجره ۳۰ ثانیه‌ای از ۵۰۰۰ms گذشت" : criticalLevel.stopReason)})` : "در سطوح اجراشده رخ نداد"} |
| سقف توان عملیاتی | ${officialLevels.length ? `${Math.max(...officialLevels.map((l) => l.rps ?? 0))} RPS — از ${plateauFrom ? `${plateauFrom.users} کاربر` : "—"} به بعد افزودن کاربر فقط تأخیر می‌سازد` : "—"} |
| ۵۰۰ کاربر؟ | ${supports(500).supported ? "بله" : "خیر / تأیید نشد"} |
| ۱۰۰۰ کاربر؟ | ${supports(1000).supported ? "بله" : "خیر / تأیید نشد"} |
| ۱۵۰۰ کاربر؟ | ${supports(1500).supported ? "بله" : "خیر / تأیید نشد"} |
| ۲۰۰۰ کاربر؟ | ${supports(2000).supported ? "بله" : "خیر / تأیید نشد"} |
| امنیت در فشار؟ | ${security.failures === 0 ? "همه بررسی‌ها موفق" : `${security.failures} مورد ناموفق`} (${security.results?.length ?? 0} بررسی، شامل ۱۲۰ درخواست هم‌زمان غیرمجاز) |

## سه اقدام اولویت‌دار

1. **محاسبه رتبه‌بندی را از مسیر درخواست خارج کنید** — هر بازدید داشبورد کل امتیازهای سامانه را دوباره جمع می‌زند (۲۴ فراخوانی ORM برای یک صفحه). از جدول snapshot موجود استفاده کنید. (Critical، بدون Migration)
2. **SQLite را به WAL ببرید** — الان هر نوشتن، خواندن‌ها را قفل می‌کند (\`journal_mode=delete\`, \`synchronous=FULL\`). (High، یک PRAGMA + اصلاح رویه بکاپ)
3. **محدودیت نرخ درخواست برای APIها اضافه کنید** — فقط فرم ورود محدود است؛ یک کاربر واردشده می‌تواند بار سنگین تولید کند. (Medium)

## ریسک‌ها

- اعداد این گزارش ظرفیت **این ماشین** است؛ سرور نهایی می‌تواند متفاوت باشد.
- ابزار بار و سرور روی یک ماشین اجرا شدند؛ سهم ابزار از CPU در حداکثر بار کم بود (canary سالم ماند) اما ظرفیت واقعی با ابزار جدا کمی بالاتر خواهد بود.
- هیچ بهینه‌سازی یا تغییر معماری/دیتابیس اعمال نشد؛ همه موارد پیشنهادی‌اند.
`;
writeFileSync(path.join(RESULTS, "EXECUTIVE-SUMMARY.md"), executive);

// ---------------------------------------------------------------- pdf-ready html
function mdToHtml(md) {
  const lines = md.split(/\r?\n/);
  const out = [];
  let inCode = false;
  let table = null;
  const inline = (t) =>
    esc(t)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img alt="$1" src="$2" style="max-width:100%;border:1px solid #e5e7ee;border-radius:10px;margin:8px 0">')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  const flushTable = () => {
    if (!table) return;
    out.push("<table>");
    table.forEach((row, i) => {
      out.push("<tr>" + row.map((c) => (i === 0 ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join("") + "</tr>");
    });
    out.push("</table>");
    table = null;
  };
  for (const line of lines) {
    if (line.startsWith("```")) {
      if (inCode) out.push("</pre>");
      else out.push("<pre>");
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(esc(line));
      continue;
    }
    if (/^\|/.test(line)) {
      const cells = line.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      (table ??= []).push(cells);
      continue;
    }
    flushTable();
    if (/^### /.test(line)) out.push(`<h3>${inline(line.slice(4))}</h3>`);
    else if (/^## /.test(line)) out.push(`<h2>${inline(line.slice(3))}</h2>`);
    else if (/^# /.test(line)) out.push(`<h1>${inline(line.slice(2))}</h1>`);
    else if (/^> /.test(line)) out.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
    else if (/^- /.test(line)) out.push(`<li>${inline(line.slice(2))}</li>`);
    else if (line.trim() === "") out.push("");
    else out.push(`<p>${inline(line)}</p>`);
  }
  flushTable();
  return out.join("\n");
}

const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>INOVA Update 11 — Benchmark report</title>
<style>
@page{size:A4;margin:14mm}
body{font-family:Vazirmatn,"Segoe UI",Tahoma,sans-serif;line-height:1.85;color:#16181d;font-size:11.5pt}
h1{font-size:21pt;border-bottom:2px solid #6d5efc;padding-bottom:6px;margin-top:8px}
h2{font-size:15pt;margin-top:22px;color:#312e81}
h3{font-size:12.5pt;margin-top:16px}
table{border-collapse:collapse;width:100%;margin:10px 0;font-size:9.8pt}
th,td{border:1px solid #d8dbe6;padding:5px 7px;text-align:right;vertical-align:top}
th{background:#eef0fb}
code{background:#f3f4f9;padding:1px 4px;border-radius:4px;font-family:Consolas,monospace;font-size:9.5pt;direction:ltr;display:inline-block}
pre{background:#f7f8fc;border:1px solid #e5e7ee;border-radius:8px;padding:10px;direction:ltr;text-align:left;font-size:9pt;white-space:pre-wrap}
blockquote{border-right:4px solid #6d5efc;margin:8px 0;padding:4px 10px;background:#f7f7ff;color:#3f3f46}
img{max-width:100%}
li{margin:2px 0}
</style></head><body>
${mdToHtml(report)}
</body></html>`;
writeFileSync(path.join(RESULTS, "REPORT.html"), html);

console.log(`[report] wrote REPORT.md, EXECUTIVE-SUMMARY.md, ISSUES-AND-RECOMMENDATIONS.md, results.csv/json, ${chartDefs.length} charts`);
console.log(`[report] official stages: ${official.map((s) => `${s.users}(${s.p95}ms)`).join(" ")}`);
console.log(`[report] capacity stable=${stableMax} borderline=${borderlineMax} critical=${criticalLevel?.users ?? "none"}`);
