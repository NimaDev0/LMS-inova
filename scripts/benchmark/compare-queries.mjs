/**
 * Update 12 — مقایسهٔ تعداد فراخوانی‌های ORM پیش و پس از بهینه‌سازی
 *
 * ورودی: دو خروجی query-count.mjs (before/after). خروجی: CSV و JSON.
 *
 * اجرا:
 *   node scripts/benchmark/compare-queries.mjs \
 *     --before ../benchmark-results/update-12/queries/before/query-counts.json \
 *     --after  ../benchmark-results/update-12/queries/after/query-counts.json \
 *     --out    ../benchmark-results/update-12/queries
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ensureDir, parseArgs } from "./lib/util.mjs";

const args = parseArgs();
const before = JSON.parse(readFileSync(path.resolve(String(args.before)), "utf8"));
const after = JSON.parse(readFileSync(path.resolve(String(args.after)), "utf8"));
const OUT = ensureDir(path.resolve(args.out ?? "."));

const afterByScenario = new Map(after.rows.map((row) => [row.scenario, row]));

const rows = before.rows.map((beforeRow) => {
  const afterRow = afterByScenario.get(beforeRow.scenario);
  const queriesAfter = afterRow ? afterRow.queries : null;
  return {
    scenario: beforeRow.scenario,
    path: beforeRow.path,
    statusBefore: beforeRow.status,
    statusAfter: afterRow ? afterRow.status : null,
    queriesBefore: beforeRow.queries,
    queriesAfter,
    delta: queriesAfter === null ? null : queriesAfter - beforeRow.queries,
    duplicateBefore: beforeRow.duplicateQueries,
    duplicateAfter: afterRow ? afterRow.duplicateQueries : null,
    msBefore: beforeRow.ms,
    msAfter: afterRow ? afterRow.ms : null,
    breakdownBefore: beforeRow.breakdown,
    breakdownAfter: afterRow ? afterRow.breakdown : null,
  };
});

writeFileSync(
  path.join(OUT, "query-comparison.csv"),
  "scenario,path,status_before,status_after,orm_calls_before,orm_calls_after,delta,duplicates_before,duplicates_after,ms_before,ms_after\n" +
    rows
      .map((row) =>
        [
          row.scenario,
          row.path,
          row.statusBefore,
          row.statusAfter,
          row.queriesBefore,
          row.queriesAfter,
          row.delta,
          row.duplicateBefore,
          row.duplicateAfter,
          row.msBefore,
          row.msAfter,
        ].join(",")
      )
      .join("\n") +
    "\n"
);

const totalBefore = rows.reduce((sum, row) => sum + row.queriesBefore, 0);
const totalAfter = rows.reduce((sum, row) => sum + (row.queriesAfter ?? 0), 0);

writeFileSync(
  path.join(OUT, "query-comparison.json"),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      scenarios: rows.length,
      totalOrmCallsBefore: totalBefore,
      totalOrmCallsAfter: totalAfter,
      rows,
    },
    null,
    2
  )
);

for (const row of rows) {
  console.log(
    `${row.scenario.padEnd(20)} ${String(row.queriesBefore).padStart(3)} -> ${String(row.queriesAfter).padStart(3)}  (Δ ${row.delta})`
  );
}
console.log(`\n[compare-queries] total ${totalBefore} -> ${totalAfter} ORM calls across ${rows.length} scenarios`);
