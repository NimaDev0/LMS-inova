# Update 11 — Benchmark & Load-Test harness

Independent load-testing harness for INOVA AI CENTER. **Nothing here is imported by the application**, and no application file was modified.

Everything runs against an isolated database copy:

- Mode A (primary): `benchmark-results/update-11/db/benchmark-a.db` — created from the project's own migrations, then filled with synthetic data.
- Mode B (comparison): `benchmark-results/update-11/db/anonymized.db` — copy of `prisma/dev.db` with names/usernames/phones/national IDs/passwords/sessions removed.

The harness refuses to run unless `DATABASE_URL` resolves inside `benchmark-results/`.

> `k6` was not installed on this Windows host and no system-wide tooling was installed. The harness uses Node's `http`/`undici` primitives with keep-alive, which gives per-request TTFB/body timing, staged ramps, threshold-based emergency stops and the same HTML/JSON payloads a browser would request.

## Prerequisites

```bash
cd inova-ai-center
npm install                 # existing dependencies only; no new packages
npm run build               # production build used by `next start`
```

## 1. Create and seed the isolated database (Mode A)

```bash
export DATABASE_URL="file:../../benchmark-results/update-11/db/benchmark-a.db"
rm -f ../benchmark-results/update-11/db/benchmark-a.db
npx prisma migrate deploy                     # same migrations as the app; no new migration
node scripts/benchmark/seed.mjs --students 2100 --courses 20 \
  --out ../benchmark-results/update-11/dataset \
  --storage ../benchmark-results/update-11/storage
```

`seed.mjs` writes `catalog.json` (one entry per virtual student: session token + allowed ids) and `credentials.json`. It also creates the small test files served by `/api/files/[id]`.

## 2. Start the benchmark server

```bash
node scripts/benchmark/server-runner.mjs --port 3311 \
  --db "$(pwd -W)/../benchmark-results/update-11/db/benchmark-a.db" \
  --storage "$(pwd -W)/../benchmark-results/update-11/storage" \
  --pidfile ../benchmark-results/update-11/logs/server.pid \
  --log ../benchmark-results/update-11/logs/server.log
```

The real Windows PID is written to `server.pid`; the resource sampler needs it.

## 3. Validate the harness before measuring

```bash
node scripts/benchmark/validate.mjs --base http://127.0.0.1:3311      # every scenario + auth gates
node scripts/benchmark/runner.mjs --users 5 --warmup 8 --measure 25 --cooldown 10 \
  --base http://127.0.0.1:3311 --pid $(cat ../benchmark-results/update-11/logs/server.pid) \
  --label validation-5 --out ../benchmark-results/update-11/validation/run-5 \
  --db "$(pwd -W)/../benchmark-results/update-11/db/benchmark-a.db"
```

## 4. Staged suite (15-minute measurement per level)

```bash
node scripts/benchmark/suite.mjs --stages 100,200,300,500,750,1000,1250,1500,2000 \
  --warmup 60 --measure 900 --cooldown 60 --ramp 60 \
  --base http://127.0.0.1:3311 --pid $(cat ../benchmark-results/update-11/logs/server.pid) \
  --db "$(pwd -W)/../benchmark-results/update-11/db/benchmark-a.db"
```

Per stage the runner writes `requests.csv` (raw samples), `summary.json` (percentiles, errors, resources, recovery),
`timeseries.csv`, `resources.csv`, `progress.json` and a DB-contention probe (`db-probe-*.json`).

### Emergency stop rules

The run stops itself (gracefully, in-flight requests allowed to finish) when any of these holds:

- P95 over the last 30 s > 5000 ms, error rate > 5 %, timeouts > 2 %
- system CPU ≥ 97 % for 60 s, free RAM < 700 MB
- three consecutive static canary probes > 8000 ms
- the Next.js process disappears
- Ctrl+C (`SIGINT`)

The suite additionally refuses the next level when P95 > 2500 ms or error rate > 2 %.

## 5. Database analysis and query counts

```bash
node scripts/benchmark/db-analysis.mjs --db "$(pwd -W)/../benchmark-results/update-11/db/benchmark-a.db"
node scripts/benchmark/query-count.mjs --port 3312 \
  --db "$(pwd -W)/../benchmark-results/update-11/db/benchmark-a.db" \
  --storage "$(pwd -W)/../benchmark-results/update-11/storage"
```

`query-count.mjs` starts a second server (`DEBUG=prisma:client`) and counts ORM calls per page, flagging
duplicates/N+1. It never touches the main benchmark server.

## 6. Security checks

```bash
export DATABASE_URL="file:$(pwd -W)/../benchmark-results/update-11/db/benchmark-a.db"
node scripts/benchmark/security.mjs --base http://127.0.0.1:3311
npx tsx scripts/benchmark/rate-limit-test.ts
```

Temporary session rows are created for benchmark accounts only and deleted at the end.

## 7. Mode B (anonymized copy)

```bash
cp prisma/dev.db ../benchmark-results/update-11/db/anonymized.db     # copy only; source stays untouched
node scripts/benchmark/prepare-mode-b.mjs \
  --db "$(pwd -W)/../benchmark-results/update-11/db/anonymized.db" --students 60
```

Then start a second server on port 3313 with that database and run a short comparison, excluding file
downloads (original upload files are intentionally not linked into the test environment):

```bash
node scripts/benchmark/runner.mjs --users 50 --warmup 20 --measure 120 --cooldown 20 \
  --base http://127.0.0.1:3313 --pid <pid> --exclude files \
  --catalog ../benchmark-results/update-11/mode-b/catalog.json \
  --label mode-b-50 --out ../benchmark-results/update-11/mode-b \
  --db "$(pwd -W)/../benchmark-results/update-11/db/anonymized.db"
```

## 8. Reports

```bash
node scripts/benchmark/report.mjs --out ../benchmark-results/update-11
```

Produces `REPORT.md`, `EXECUTIVE-SUMMARY.md`, `ISSUES-AND-RECOMMENDATIONS.md`, `results.csv`,
`results.json`, `charts/*.svg` and `charts.html` from the recorded data only (no numbers are entered by hand).
