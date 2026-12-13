/**
 * آپدیت ۲۵ — اثبات استفاده از ایندکس گروه با EXPLAIN QUERY PLAN
 *   npx tsx scripts/benchmark/update25-explain.ts
 */
import path from "node:path";
import { PrismaClient } from "@prisma/client";

async function main() {
  process.env.DATABASE_URL = `file:${path.resolve("prisma/dev.db").replace(/\\/g, "/")}`;
  const db = new PrismaClient();
  const queries: Array<[string, string]> = [
    [
      "StudentScore — رتبه گروهی",
      `EXPLAIN QUERY PLAN SELECT groupId, studentId, SUM(score) FROM StudentScore WHERE isActive = 1 AND groupId IN (1,2,3) GROUP BY groupId, studentId`,
    ],
    [
      "AttendanceRecord — خروجی گروه",
      `EXPLAIN QUERY PLAN SELECT id FROM AttendanceRecord WHERE groupId IN (1,2,3) AND status = 'PRESENT'`,
    ],
    [
      "AttendanceSession — جلسات گروه",
      `EXPLAIN QUERY PLAN SELECT id FROM AttendanceSession WHERE groupId IN (1,2,3) AND status = 'COMPLETED'`,
    ],
    [
      "CourseEnrollment — هنرجویان گروه",
      `EXPLAIN QUERY PLAN SELECT studentId FROM CourseEnrollment WHERE courseId = 1 AND groupId IN (1,2,3)`,
    ],
  ];

  for (const [label, sql] of queries) {
    const rows = await db.$queryRawUnsafe<Array<{ detail: string }>>(sql);
    console.log(`\n${label}`);
    for (const row of rows) console.log(`  ${row.detail}`);
  }
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
