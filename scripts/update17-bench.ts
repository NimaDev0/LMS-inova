/**
 * آپدیت ۱۷ — سنجش عملکرد خواندنی‌های مرتبط (قبل/بعد)
 *
 * فقط خواندن است و هیچ نوشتنی روی دیتابیس انجام نمی‌دهد. برای هر سنجه،
 * چند تکرار اجرا می‌شود و P50/P95 بر حسب میلی‌ثانیه گزارش می‌گردد.
 *
 * اجرا:  npx tsx scripts/update17-bench.ts [label]
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const label = process.argv[2] ?? "run";
const ITERATIONS = Number(process.env.BENCH_ITERATIONS ?? 12);

type Sample = { name: string; p50: number; p95: number; min: number; max: number };

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[Math.max(0, index)].toFixed(2));
}

async function measure(name: string, fn: () => Promise<unknown>): Promise<Sample> {
  // یک اجرای گرم‌کردن (بدون ثبت)
  await fn();
  const times: number[] = [];
  for (let i = 0; i < ITERATIONS; i++) {
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
  }
  return {
    name,
    p50: percentile(times, 50),
    p95: percentile(times, 95),
    min: Number(Math.min(...times).toFixed(2)),
    max: Number(Math.max(...times).toFixed(2)),
  };
}

async function main() {
  const counts = {
    users: await db.user.count(),
    courses: await db.course.count(),
    assignments: await db.assignment.count(),
    submissions: await db.submission.count(),
    auditLogs: await db.auditLog.count(),
    assignmentAuditLogs: await db.auditLog.count({ where: { entityType: "Assignment" } }),
    badges: await db.gamificationBadge.count(),
    attendanceSessions: await db.attendanceSession.count(),
    attendanceRecords: await db.attendanceRecord.count(),
  };

  const samples: Sample[] = [];

  samples.push(
    await measure("admin.assignmentList (first 200)", () =>
      db.assignment.findMany({
        orderBy: [{ publishedAt: "desc" }],
        take: 200,
        include: {
          course: { select: { title: true } },
          createdBy: { select: { fullName: true } },
          _count: { select: { submissions: true, recipients: true } },
          submissions: {
            select: {
              status: true,
              versions: { orderBy: { versionNo: "desc" }, take: 1, select: { isLate: true } },
            },
          },
        },
      })
    )
  );

  samples.push(
    await measure("assignmentHistory.page1 (skip 0, take 10)", () =>
      db.auditLog.findMany({
        where: { entityType: "Assignment" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: 0,
        take: 10,
        select: { id: true, action: true, actorName: true, createdAt: true, details: true },
      })
    )
  );

  samples.push(
    await measure("assignmentHistory.count", () =>
      db.auditLog.count({ where: { entityType: "Assignment" } })
    )
  );

  samples.push(
    await measure("admin.attendanceSessionList (take 300)", () =>
      db.attendanceSession.findMany({
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        take: 300,
        include: {
          course: { select: { id: true, title: true } },
          session: { select: { id: true, title: true, sortOrder: true } },
          _count: { select: { records: true } },
        },
      })
    )
  );

  samples.push(
    await measure("teacher.attendance.courses+sessions", () =>
      db.course.findMany({
        orderBy: { title: "asc" },
        take: 30,
        include: {
          sessions: {
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            include: { attendance: { include: { _count: { select: { records: true } } } } },
          },
        },
      })
    )
  );

  samples.push(
    await measure("student.badges.catalog", () =>
      db.gamificationBadge.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: "asc" }],
        select: { id: true, title: true, kind: true, threshold: true },
      })
    )
  );

  samples.push(
    await measure("student.dashboardHeroBadges", () =>
      db.studentBadge.findMany({
        orderBy: { awardedAt: "desc" },
        take: 5,
        select: { id: true, badgeId: true, awardedAt: true },
      })
    )
  );

  samples.push(
    await measure("admin.badgeCatalog", () =>
      db.gamificationBadge.findMany({ orderBy: [{ sortOrder: "asc" }] })
    )
  );

  const memory = process.memoryUsage();

  const output = {
    label,
    at: new Date().toISOString(),
    iterations: ITERATIONS,
    counts,
    samples,
    node: process.version,
    rssMb: Number((memory.rss / 1024 / 1024).toFixed(1)),
    heapUsedMb: Number((memory.heapUsed / 1024 / 1024).toFixed(1)),
  };

  const outDir = "storage/bench";
  const fs = await import("fs/promises");
  await fs.mkdir(outDir, { recursive: true });
  const file = `${outDir}/update17-${label}.json`;
  await fs.writeFile(file, JSON.stringify(output, null, 2), "utf8");
  console.log(JSON.stringify(output, null, 2));
  console.log(`\nSaved → ${file}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
