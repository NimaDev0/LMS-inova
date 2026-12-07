/**
 * Update 16 — سنجش Performance کارنامه روی کپی ایزوله دیتابیس
 *
 * اجرا:
 *   PRISMA_QUERY_LOG=1 DATABASE_URL="file:<absolute>/storage/bench/update16/work.db" \
 *     npx tsx scripts/update16-bench.ts --students 100
 *
 * این اسکریپت:
 *  - داده آزمایشی می‌سازد (idempotent) برای N هنرجو، ۵ دوره، ۶ تکلیف در هر دوره
 *  - P50/P95/P99 زمان پاسخ لایه داده کارنامه را اندازه می‌گیرد
 *  - تعداد کوئری‌های هر درخواست را ثبت می‌کند (تشخیص N+1)
 *  - مصرف RAM/CPU و خطاها را گزارش می‌کند
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";
import { db as appDb } from "../src/lib/db";
import { getReportCard } from "../src/lib/report-card";

const url = process.env.DATABASE_URL ?? "";
if (!/storage[\\/]bench[\\/]update16[\\/]/.test(url)) {
  console.error("REFUSED: DATABASE_URL must point inside storage/bench/update16 — got:", url);
  process.exit(1);
}

const args = process.argv.slice(2);
const studentsArg = args.indexOf("--students");
const studentCount = studentsArg >= 0 ? Number(args[studentsArg + 1]) : 100;
if (!Number.isInteger(studentCount) || studentCount < 1) {
  console.error("usage: --students <n>");
  process.exit(1);
}

const db = new PrismaClient();
const BULK = "[QA-U16-BULK]";

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(index, 0)]!;
}

async function buildBulkFixtures() {
  const admin = await db.user.findFirst({ where: { role: "ADMIN" } });
  if (!admin) throw new Error("ادمین برای Fixture یافت نشد");

  const courses: number[] = [];
  for (let index = 0; index < 5; index += 1) {
    const title = `${BULK} دوره ${index + 1}`;
    let course = await db.course.findFirst({ where: { title } });
    if (!course) course = await db.course.create({ data: { title, isActive: true } });
    courses.push(course.id);

    const existing = await db.assignment.count({ where: { courseId: course.id } });
    if (existing === 0) {
      for (let a = 0; a < 6; a += 1) {
        await db.assignment.create({
          data: {
            courseId: course.id,
            title: `${BULK} تکلیف ${index + 1}-${a + 1}`,
            maxScore: [20, 100, 10, 40, 50, 25][a]!,
            dueAt: new Date(Date.now() + 7 * 86_400_000),
            publishedAt: new Date(Date.now() - 5 * 86_400_000),
            createdById: admin.id,
          },
        });
      }
    }
  }

  const existingStudents = await db.user.findMany({
    where: { username: { startsWith: "qa.u16.bulk" } },
    select: { id: true, username: true },
  });
  const byName = new Map(existingStudents.map((row) => [row.username, row.id]));

  // هش کردن رمز پرهزینه است؛ یک بار برای همه حساب‌های انبوه استفاده می‌شود
  const hashForCreate = await hash("Demo#1404", { memoryCost: 8192, timeCost: 1, parallelism: 1 });

  const studentIds: number[] = [];
  for (let index = 1; index <= studentCount; index += 1) {
    const username = `qa.u16.bulk${String(index).padStart(3, "0")}`;
    const existing = byName.get(username);
    if (existing) {
      studentIds.push(existing);
      continue;
    }
    const created = await db.user.create({
      data: {
        username,
        fullName: `${BULK} هنرجو ${index}`,
        role: "STUDENT",
        passwordHash: hashForCreate,
      },
      select: { id: true },
    });
    studentIds.push(created.id);
  }

  // ثبت‌نام: هر هنرجو در ۳ دوره
  const enrollments: { studentId: number; courseId: number }[] = [];
  for (const studentId of studentIds) {
    for (let c = 0; c < 3; c += 1) {
      enrollments.push({ studentId, courseId: courses[c]! });
    }
  }
  await db.courseEnrollment.createMany({ data: enrollments }).catch(() => undefined);

  // تکلیف‌ها و ارزیابی‌ها (فقط اگر قبلاً ساخته نشده)
  const assignments = await db.assignment.findMany({
    where: { courseId: { in: courses } },
    select: { id: true, courseId: true, maxScore: true },
  });

  const existingScores = await db.studentScore.count({
    where: { studentId: { in: studentIds } },
  });
  if (existingScores === 0) {
    const assignmentByCourse = new Map<number, typeof assignments>();
    for (const assignment of assignments) {
      const list = assignmentByCourse.get(assignment.courseId) ?? [];
      list.push(assignment);
      assignmentByCourse.set(assignment.courseId, list);
    }

    let batch: {
      studentId: number;
      courseId: number;
      assignmentId: number;
      score: number;
      maxScore: number;
      monthKey: string;
      submittedAt: Date;
      evaluatedAt: Date;
      isActive: boolean;
    }[] = [];

    const flush = async () => {
      if (batch.length === 0) return;
      await db.studentScore.createMany({ data: batch });
      batch = [];
    };

    for (const studentId of studentIds) {
      for (let c = 0; c < 3; c += 1) {
        const courseId = courses[c]!;
        const list = assignmentByCourse.get(courseId) ?? [];
        for (let index = 0; index < list.length; index += 1) {
          const assignment = list[index]!;
          // ۴ تکلیف ارزیابی‌شده، یک ارزیابی‌نشده، یکی ارسال‌نشده
          if (index === 4 || index === 5) continue;
          batch.push({
            studentId,
            courseId,
            assignmentId: assignment.id,
            score: Math.round(assignment.maxScore * 0.7 * 10) / 10,
            maxScore: assignment.maxScore,
            monthKey: "2026-12",
            submittedAt: new Date(Date.now() - 3 * 86_400_000),
            evaluatedAt: new Date(Date.now() - 2 * 86_400_000),
            isActive: true,
          });
          if (batch.length >= 2000) await flush();
        }
      }
    }
    await flush();
  }

  // حضور و غیاب: دو جلسه برای هر دوره
  for (const courseId of courses) {
    const sessions = await db.attendanceSession.findMany({
      where: { courseId },
      select: { id: true },
    });
    if (sessions.length > 0) continue;
    for (let s = 0; s < 2; s += 1) {
      const session = await db.session.create({
        data: { courseId, title: `${BULK} جلسه ${s + 1}`, sortOrder: s },
      });
      const attendance = await db.attendanceSession.create({
        data: {
          sessionId: session.id,
          courseId,
          status: "COMPLETED",
          startedAt: new Date(Date.now() - (s + 1) * 86_400_000),
          endedAt: new Date(Date.now() - (s + 1) * 86_400_000 + 3_600_000),
          endMode: "MANUAL",
        },
      });
      const enrolled = enrollments.filter((row) => row.courseId === courseId);
      const statuses = ["PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"];
      const records = enrolled.map((row, index) => ({
        attendanceSessionId: attendance.id,
        studentId: row.studentId,
        courseId,
        status: statuses[index % statuses.length]!,
        recordedAt: statuses[index % statuses.length] === "UNRECORDED" ? null : new Date(),
      }));
      for (let index = 0; index < records.length; index += 1000) {
        await db.attendanceRecord.createMany({ data: records.slice(index, index + 1000) });
      }
    }
  }

  return { studentIds, courses };
}

async function main() {
  console.log(`\n== آماده‌سازی داده: ${studentCount} هنرجو ==`);
  const setupStart = Date.now();
  const { studentIds } = await buildBulkFixtures();
  console.log(`داده آزمایشی آماده شد در ${Date.now() - setupStart}ms`);

  // شمارش کوئری‌ها (رویداد query فقط وقتی PRISMA_QUERY_LOG=1 است ثبت می‌شود)
  let queryCount = 0;
  (
    appDb as unknown as { $on: (event: "query", callback: () => void) => void }
  ).$on("query", () => {
    queryCount += 1;
  });

  const summaryTimes: number[] = [];
  const summaryQueries: number[] = [];
  const detailTimes: number[] = [];
  const detailQueries: number[] = [];
  let errors = 0;

  const rssBefore = process.memoryUsage().rss;
  const cpuBefore = process.cpuUsage();

  const sample = studentIds.slice(0, Math.min(studentIds.length, 60));

  for (const studentId of sample) {
    queryCount = 0;
    const started = process.hrtime.bigint();
    try {
      const report = await getReportCard(studentId);
      if (!report) errors += 1;
    } catch (error) {
      errors += 1;
      console.error("[summary]", error instanceof Error ? error.message : error);
    }
    summaryTimes.push(Number(process.hrtime.bigint() - started) / 1e6);
    summaryQueries.push(queryCount);
  }

  for (const studentId of sample.slice(0, 20)) {
    queryCount = 0;
    const started = process.hrtime.bigint();
    try {
      await getReportCard(studentId, { withGrades: true });
    } catch (error) {
      errors += 1;
      console.error("[full]", error instanceof Error ? error.message : error);
    }
    detailTimes.push(Number(process.hrtime.bigint() - started) / 1e6);
    detailQueries.push(queryCount);
  }

  const rssAfter = process.memoryUsage().rss;
  const cpuAfter = process.cpuUsage(cpuBefore);

  const sortedSummary = [...summaryTimes].sort((a, b) => a - b);
  const sortedDetail = [...detailTimes].sort((a, b) => a - b);

  const result = {
    students: studentCount,
    sample: sample.length,
    summary: {
      p50: Math.round(percentile(sortedSummary, 50) * 10) / 10,
      p95: Math.round(percentile(sortedSummary, 95) * 10) / 10,
      p99: Math.round(percentile(sortedSummary, 99) * 10) / 10,
      queriesAvg:
        Math.round((summaryQueries.reduce((a, b) => a + b, 0) / summaryQueries.length) * 10) / 10,
      queriesMax: Math.max(...summaryQueries),
    },
    detail: {
      p50: Math.round(percentile(sortedDetail, 50) * 10) / 10,
      p95: Math.round(percentile(sortedDetail, 95) * 10) / 10,
      p99: Math.round(percentile(sortedDetail, 99) * 10) / 10,
      queriesAvg:
        Math.round((detailQueries.reduce((a, b) => a + b, 0) / detailQueries.length) * 10) / 10,
      queriesMax: Math.max(...detailQueries),
    },
    errors,
    rssDeltaMb: Math.round(((rssAfter - rssBefore) / (1024 * 1024)) * 10) / 10,
    cpuSeconds: Math.round(((cpuAfter.user + cpuAfter.system) / 1e6) * 100) / 100,
  };

  console.log(JSON.stringify(result, null, 2));
  const fs = await import("node:fs");
  fs.writeFileSync(
    `storage/bench/update16/bench-${studentCount}.json`,
    JSON.stringify({ capturedAt: new Date().toISOString(), ...result }, null, 2)
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
    await appDb.$disconnect();
  });
