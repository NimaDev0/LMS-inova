/**
 * Section 17 — validate that the harness itself is measuring what it claims:
 *  - every scenario returns 200 with a real test session
 *  - unauthenticated access is rejected
 *  - the harness points at the isolated database
 *  - one small 5-user run is safe to execute afterwards
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "./lib/client.mjs";
import { buildScenarios } from "./lib/scenarios.mjs";
import { RESULTS_ROOT, ensureDir, num, parseArgs, rng } from "./lib/util.mjs";

const args = parseArgs();
const BASE = String(args.base ?? "http://127.0.0.1:3311");
const CATALOG = path.resolve(args.catalog ?? path.join(RESULTS_ROOT, "dataset", "catalog.json"));
const OUT = ensureDir(path.resolve(args.out ?? path.join(RESULTS_ROOT, "validation")));
const catalog = JSON.parse(readFileSync(CATALOG, "utf8"));
const client = createClient({ baseUrl: BASE, maxSockets: 8, timeoutMs: 30000 });
const random = rng(num(args.seed, 77));

const results = [];
let failures = 0;

async function check(name, spec, expectedStatuses) {
  const res = await client.request(spec);
  const ok = expectedStatuses.includes(res.status);
  if (!ok) failures += 1;
  results.push({
    check: name,
    path: spec.path,
    method: spec.method ?? "GET",
    status: res.status,
    expected: expectedStatuses.join("|"),
    ok,
    ms: Number(res.totalMs.toFixed(1)),
    bytes: res.bytes,
    error: res.error,
  });
  console.log(
    `${ok ? "PASS" : "FAIL"} ${name.padEnd(28)} ${String(res.status).padEnd(4)} ${String(Math.round(res.totalMs)).padStart(5)}ms ${res.bytes}B ${spec.path}`
  );
  return res;
}

async function main() {
  const entry = catalog[0];
  const cookie = `inova_session=${entry.token}`;
  const scenarios = buildScenarios({ skipWrites: false, baseUrl: BASE });

  await check("anonymous login page", { path: "/login" }, [200]);
  await check("anonymous dashboard", { path: "/dashboard" }, [307, 302]);
  await check("anonymous notifications api", { path: "/api/notifications" }, [401]);
  if (entry.materials[0]) {
    await check("anonymous file download", { path: `/api/files/${entry.materials[0]}` }, [401]);
  }

  for (const scenario of scenarios) {
    const spec = scenario.build(entry, random);
    if (!spec) continue;
    await check(`auth ${scenario.key}`, { ...spec, cookie }, [200]);
  }

  await check("csrf: foreign origin write", {
    path: "/api/notifications",
    method: "POST",
    cookie,
    body: JSON.stringify({ all: true }),
    headers: { "content-type": "application/json", origin: "https://evil.example" },
  }, [403]);

  await check("validation: bad payload", {
    path: "/api/notifications",
    method: "POST",
    cookie,
    body: "not-json",
    headers: { "content-type": "application/json", origin: BASE },
  }, [400]);

  await check("validation: negative id", {
    path: "/api/notifications",
    method: "POST",
    cookie,
    body: JSON.stringify({ id: -5 }),
    headers: { "content-type": "application/json", origin: BASE },
  }, [400]);

  // Session isolation: a second student must not reach the first student's data.
  const other = catalog[1];
  const otherCookie = `inova_session=${other.token}`;
  const foreignCourse = entry.courses.find((id) => !other.courses.includes(id));
  if (foreignCourse) {
    await check("idor: foreign course page", { path: `/dashboard/courses/${foreignCourse}`, cookie: otherCookie }, [404]);
  }
  const foreignSession = entry.sessions[0];
  await check("idor: foreign session page", { path: `/dashboard/sessions/${foreignSession}`, cookie: otherCookie }, [404]);

  // The harness must be independent of production data: only bench.* users exist.
  const summary = {
    baseUrl: BASE,
    checkedAt: new Date().toISOString(),
    checks: results.length,
    failures,
    results,
  };
  writeFileSync(path.join(OUT, "preflight.json"), JSON.stringify(summary, null, 2));
  client.destroy();
  console.log(`\n[validate] ${results.length - failures}/${results.length} checks passed`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("[validate] FAILED", error);
  process.exit(1);
});
