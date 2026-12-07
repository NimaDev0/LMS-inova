/**
 * آپدیت ۱۷.۱ — سنجش عملکرد «قبل» و «بعد» روی یک کپی از دیتابیس
 *
 * «قبل» = کوئری‌های نسخه پیشین صفحه‌ها:
 *   - فهرست تکالیف: take 200 + include همه پاسخ‌ها/نسخه‌ها و فیلتر وضعیت در حافظه
 *   - Audit Log حضور: take 20 بدون شمارش و بدون صفحه‌بندی
 * «بعد» = توابع جدید:
 *   - listManagedAssignments (count + skip/take 10 + دو کوئری تجمیعی)
 *   - listAttendanceAuditLog (count + skip/take 10)
 *
 * اجرا:
 *   npx tsx scripts/update17-1-bench.ts real
 *   npx tsx scripts/update17-1-bench.ts scale --seed
 *
 * `--seed` فقط روی کپی موقت، داده بزرگ مصنوعی می‌سازد (هیچ نوشتنی روی dev.db نیست).
 */
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const TMP_DB = path.join("storage", "bench", "update17-1-bench.db");
const RUNS = 7;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function timeIt(fn: () => Promise<unknown>): Promise<number> {
  const started = performance.now();
  await fn();
  return performance.now() - started;
}

async function main() {
  const label = process.argv[2] ?? "run";
  const seed = process.argv.includes("--seed");

  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), TMP_DB);
  const dbUrl = `file:${path.resolve(TMP_DB)}`;
  process.env.DATABASE_URL = dbUrl;

  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

  if (seed) {
    const stamp = Date.now().toString(36);
    const student = await prisma.user.create({
      data: { fullName: `هنرجوی بنچ ${stamp}`, username: `bench-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    const course = await prisma.course.create({ data: { title: `دوره بنچ ${stamp}` } });

    const students = [
      student,
      await prisma.user.create({
        data: { fullName: `هنرجوی بنچ ۲ ${stamp}`, username: `bench2-${stamp}`, passwordHash: "x", role: "STUDENT" },
      }),
      await prisma.user.create({
        data: { fullName: `هنرجوی بنچ ۳ ${stamp}`, username: `bench3-${stamp}`, passwordHash: "x", role: "STUDENT" },
      }),
      await prisma.user.create({
        data: { fullName: `هنرجوی بنچ ۴ ${stamp}`, username: `bench4-${stamp}`, passwordHash: "x", role: "STUDENT" },
      }),
    ];

    const base = Date.now() - 40 * 24 * 60 * 60 * 1000;
    await prisma.assignment.createMany({
      data: Array.from({ length: 800 }, (_, index) => ({
        courseId: course.id,
        title: `تکلیف بنچ ${index} ${stamp}`,
        description: `توضیح ${index}`,
        maxScore: 20,
        publishedAt: new Date(base + index * 60_000),
        dueAt: new Date(base + 30 * 24 * 60 * 60 * 1000),
      })),
    });
    const assignmentIds = (
      await prisma.assignment.findMany({ where: { courseId: course.id }, select: { id: true } })
    ).map((row) => row.id);

    // ۴ پاسخ برای هر تکلیف (جمعاً ۳۲۰۰ پاسخ)
    await prisma.submission.createMany({
      data: assignmentIds.flatMap((assignmentId) =>
        students.map((row) => ({
          assignmentId,
          studentId: row.id,
          status: "SUBMITTED",
        }))
      ),
    });

    const submissionIds = await prisma.submission.findMany({
      where: { assignment: { courseId: course.id } },
      select: { id: true },
    });
    await prisma.submissionVersion.createMany({
      data: submissionIds.map((row) => ({ submissionId: row.id, versionNo: 1 })),
    });

    await prisma.attendanceAuditLog.createMany({
      data: Array.from({ length: 3000 }, (_, index) => ({
        actorName: `کاربر بنچ ${index % 7}`,
        actorRole: "TEACHER",
        action: "RECORD_CHANGED",
        studentName: `هنرجو ${index % 50}`,
        details: `رکورد بنچ ${index}`,
        createdAt: new Date(base + index * 1000),
      })),
    });
  }

  const { listManagedAssignments, buildManagedAssignmentWhere, getAssignmentSummary } =
    await import("../src/lib/assignment-admin");
  const { listAttendanceAuditLog } = await import("../src/lib/attendance-audit-log");

  const counts = {
    assignments: await prisma.assignment.count(),
    submissions: await prisma.submission.count(),
    submissionVersions: await prisma.submissionVersion.count(),
    attendanceAuditLogs: await prisma.attendanceAuditLog.count(),
  };

  // ---------- قبل: فهرست تکالیف ----------
  async function oldAssignmentList() {
    const rows = await prisma.assignment.findMany({
      where: { isArchived: false },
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
    });
    const now = Date.now();
    return rows.filter((row) => {
      if (!row.isActive) return false;
      if (row.publishedAt.getTime() > now) return false;
      return row.dueAt.getTime() >= now;
    });
  }

  // ---------- بعد: فهرست تکالیف ----------
  const allCourseIds = (await prisma.course.findMany({ select: { id: true } })).map((c) => c.id);
  const newWhere = buildManagedAssignmentWhere({ courseIds: allCourseIds, status: "all" });

  async function newAssignmentList() {
    return listManagedAssignments({ where: newWhere.list, page: 1 });
  }
  async function newAssignmentPageWithStats() {
    const [page, summary] = await Promise.all([
      listManagedAssignments({ where: newWhere.list, page: 1 }),
      getAssignmentSummary({ base: newWhere.base }),
    ]);
    return { page, summary };
  }

  // ---------- قبل/بعد: Audit Log حضور ----------
  async function oldAttendanceAudit() {
    return prisma.attendanceAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 20 });
  }
  async function newAttendanceAudit() {
    return listAttendanceAuditLog({ page: 1 });
  }

  const scenarios: { name: string; run: () => Promise<unknown>; rows: string }[] = [
    { name: "فهرست تکالیف — قبل", run: oldAssignmentList, rows: "تا ۲۰۰ تکلیف + همه پاسخ‌ها/نسخه‌ها" },
    { name: "فهرست تکالیف — بعد", run: newAssignmentList, rows: "۱۰ تکلیف + تجمیع صفحه" },
    {
      name: "فهرست تکالیف + آمار — بعد",
      run: newAssignmentPageWithStats,
      rows: "۱۰ تکلیف + ۲ تجمیع کل",
    },
    { name: "Audit حضور — قبل", run: oldAttendanceAudit, rows: "۲۰ رکورد، بدون شمارش کل" },
    { name: "Audit حضور — بعد", run: newAttendanceAudit, rows: "count + ۱۰ رکورد" },
  ];

  const results: Record<string, number> = {};
  for (const scenario of scenarios) {
    await scenario.run();
    const samples: number[] = [];
    for (let i = 0; i < RUNS; i++) samples.push(await timeIt(scenario.run));
    results[scenario.name] = median(samples);
  }

  const describe = (before: number, after: number) =>
    after <= before
      ? `${((1 - after / before) * 100).toFixed(1)}٪ سریع‌تر (${before.toFixed(2)} → ${after.toFixed(2)} ms)`
      : `${((after / before - 1) * 100).toFixed(1)}٪ کندتر (${before.toFixed(2)} → ${after.toFixed(2)} ms)`;

  console.log(`\n${label}${seed ? " (داده مصنوعی بزرگ در کپی موقت)" : " (داده واقعی)"}`);
  console.log(
    `داده: ${counts.assignments} تکلیف، ${counts.submissions} پاسخ، ${counts.submissionVersions} نسخه، ${counts.attendanceAuditLogs} رکورد Audit حضور`
  );
  console.log(`میانه ${RUNS} اجرا:`);
  for (const scenario of scenarios) {
    console.log(`  ${scenario.name}: ${results[scenario.name].toFixed(2)} ms — ${scenario.rows}`);
  }
  console.log(
    `\nفهرست تکالیف: ${describe(results["فهرست تکالیف — قبل"], results["فهرست تکالیف + آمار — بعد"])}`
  );
  console.log(
    `Audit حضور: ${describe(results["Audit حضور — قبل"], results["Audit حضور — بعد"])}`
  );

  await fs.writeFile(
    path.join("storage", "bench", `update17-1-bench-${label}.json`),
    JSON.stringify({ label, seed, counts, results, runs: RUNS }, null, 2),
    "utf8"
  );

  await prisma.$disconnect();
  await fs.rm(TMP_DB, { force: true }).catch(() => undefined);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
