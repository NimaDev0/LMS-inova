/**
 * آپدیت ۲۰ — سنجش واقعی Performance (قبل/بعد)
 *
 *   npm run bench:update20
 *
 * روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود و داده مقیاس‌دار (۸۰ دوره،
 * ۲۴۰ تکلیف، ۳۰۰ هنرجو) می‌سازد تا تفاوت «خواندن یک‌باره همه رکوردها» با
 * «بارگذاری ۶/۱۰ موردی و صفحه‌بندی سمت سرور» دیده شود.
 *
 * زمان = میانه ۵ اجرا؛ تعداد کوئری = شمارش واقعی رویدادهای Prisma روی همان
 * کلاینت پروژه. ردیف‌ها = تعداد رکورد برگشتی (شامل رکوردهای وابسته).
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.join("storage", "bench", "update20-bench.db");
const RUNS = 5;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), TMP_DB);
  process.env.DATABASE_URL = `file:${path.resolve(TMP_DB)}`;
  process.env.PRISMA_QUERY_LOG = "1";

  const { db } = await import("../src/lib/db");
  const courseListing = await import("../src/lib/course-listing");
  const studentAssignments = await import("../src/lib/student-assignments");
  const assignmentAdmin = await import("../src/lib/assignment-admin");
  const { STUDENT_ASSIGNMENT_WHERE } = await import("../src/lib/assignments");

  let queryCount = 0;
  (db as unknown as { $on: (event: "query", callback: () => void) => void }).$on("query", () => {
    queryCount += 1;
  });

  const rows: {
    name: string;
    legacyMs: number;
    newMs: number;
    legacyQ: number;
    newQ: number;
    legacyRows: number;
    newRows: number;
  }[] = [];

  async function compare(
    name: string,
    legacy: () => Promise<unknown>,
    next: () => Promise<unknown>,
    legacyRowsOf: (result: unknown) => number,
    newRowsOf: (result: unknown) => number
  ) {
    const legacyTimes: number[] = [];
    const newTimes: number[] = [];
    let legacyQueries = 0;
    let newQueries = 0;

    const legacySample = await legacy();
    const newSample = await next();
    const legacyRows = legacyRowsOf(legacySample);
    const newRows = newRowsOf(newSample);

    for (let i = 0; i < RUNS; i++) {
      queryCount = 0;
      let started = performance.now();
      await legacy();
      legacyTimes.push(performance.now() - started);
      legacyQueries = Math.max(legacyQueries, queryCount);

      queryCount = 0;
      started = performance.now();
      await next();
      newTimes.push(performance.now() - started);
      newQueries = Math.max(newQueries, queryCount);
    }

    rows.push({
      name,
      legacyMs: median(legacyTimes),
      newMs: median(newTimes),
      legacyQ: legacyQueries,
      newQ: newQueries,
      legacyRows,
      newRows,
    });
    console.log(`• ${name} سنجیده شد`);
  }

  const stamp = Date.now().toString(36);

  try {
    console.log("[bench] ساخت داده آزمایشی…");
    const teacher = await db.user.create({
      data: { fullName: `مدرس بنچ ${stamp}`, username: `b20-t-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });

    const courses: { id: number; title: string }[] = [];
    for (let i = 1; i <= 80; i++) {
      courses.push(
        await db.course.create({
          data: { title: `دوره بنچ ${i} ${stamp}`, description: "توضیح دوره آموزشی" },
        })
      );
    }
    await db.teacherCourse.createMany({
      data: courses.slice(0, 40).map((course) => ({ teacherId: teacher.id, courseId: course.id })),
    });

    const students = await db.user.createManyAndReturn({
      data: Array.from({ length: 300 }, (_, i) => ({
        fullName: `هنرجوی بنچ ${String(i + 1).padStart(3, "0")} ${stamp}`,
        username: `b20-s-${stamp}-${i + 1}`,
        passwordHash: "x",
        role: "STUDENT",
      })),
      select: { id: true },
    });
    const studentA = students[0]!;
    await db.courseEnrollment.createMany({
      data: courses.slice(0, 30).map((course) => ({ studentId: studentA.id, courseId: course.id })),
    });

    const now = Date.now();
    const assignmentIds: number[] = [];
    for (let i = 0; i < 240; i++) {
      const assignment = await db.assignment.create({
        data: {
          courseId: courses[0]!.id,
          title: `تکلیف بنچ ${i + 1} ${stamp}`,
          description: "شرح تکلیف تمرینی دوره",
          maxScore: 20,
          publishedAt: new Date(now - 10 * 24 * 60 * 60 * 1000),
          dueAt: new Date(now + i * 60 * 60 * 1000),
        },
      });
      assignmentIds.push(assignment.id);
    }
    // نیمی از تکالیف پاسخ دارند تا هزینه include واقعی باشد
    for (let i = 0; i < 120; i++) {
      const submission = await db.submission.create({
        data: {
          assignmentId: assignmentIds[i]!,
          studentId: studentA.id,
          status: i % 2 === 0 ? "SUBMITTED" : "EVALUATED",
        },
      });
      await db.submissionVersion.create({
        data: { submissionId: submission.id, versionNo: 1, note: "پاسخ", isLate: false },
      });
    }

    console.log(
      `[bench] ${students.length} هنرجو، ${courses.length} دوره، ${assignmentIds.length} تکلیف، ۱۲۰ پاسخ\n`
    );

    await compare(
      "ادمین — فهرست دوره‌ها",
      () =>
        db.course.findMany({
          orderBy: { createdAt: "desc" },
          include: { _count: { select: { sessions: true, enrollments: true } } },
        }),
      () => courseListing.loadAdminCoursesChunk(),
      (result) => (result as unknown[]).length,
      (result) => (result as { rows: unknown[] }).rows.length
    );

    await compare(
      "ادمین — جست‌وجوی دوره‌ها",
      () =>
        db.course.findMany({
          where: { OR: [{ title: { contains: stamp } }, { description: { contains: stamp } }] },
          orderBy: { createdAt: "desc" },
          include: { _count: { select: { sessions: true, enrollments: true } } },
        }),
      () => courseListing.loadAdminCoursesChunk({ q: stamp }),
      (result) => (result as unknown[]).length,
      (result) => (result as { rows: unknown[] }).rows.length
    );

    await compare(
      "مدرس — دوره‌های من",
      () =>
        db.course.findMany({
          where: { teacherCourses: { some: { teacherId: teacher.id } } },
          orderBy: { createdAt: "desc" },
          include: { _count: { select: { sessions: true, enrollments: true } } },
        }),
      () => courseListing.loadTeacherCoursesChunk({ teacherId: teacher.id }),
      (result) => (result as unknown[]).length,
      (result) => (result as { rows: unknown[] }).rows.length
    );

    await compare(
      "هنرجو — دوره‌های من",
      () =>
        db.course.findMany({
          where: { isActive: true, enrollments: { some: { studentId: studentA.id } } },
          orderBy: { createdAt: "desc" },
          include: { _count: { select: { sessions: true } } },
        }),
      () => courseListing.loadStudentCoursesChunk({ studentId: studentA.id }),
      (result) => (result as unknown[]).length,
      (result) => (result as { rows: unknown[] }).rows.length
    );

    await compare(
      "هنرجو — تکالیف من",
      () =>
        db.assignment.findMany({
          where: STUDENT_ASSIGNMENT_WHERE(studentA.id),
          orderBy: [{ dueAt: "asc" }],
          take: 120,
          include: {
            course: { select: { id: true, title: true } },
            submissions: {
              where: { studentId: studentA.id },
              include: {
                versions: { orderBy: { versionNo: "desc" }, take: 1 },
                score: { select: { score: true, maxScore: true } },
              },
            },
          },
        }),
      () =>
        studentAssignments.loadStudentAssignmentsPage({
          studentId: studentA.id,
          status: "all",
          page: 1,
        }),
      (result) =>
        (result as { submissions: unknown[] }[]).reduce(
          (sum, row) => sum + 1 + row.submissions.length,
          0
        ),
      (result) => (result as { items: unknown[] }).items.length
    );

    await compare(
      "ادمین — فهرست تکالیف",
      () =>
        db.assignment.findMany({
          where: { courseId: { in: courses.map((course) => course.id) } },
          orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
          include: {
            course: { select: { title: true } },
            createdBy: { select: { fullName: true } },
            submissions: { include: { versions: true } },
          },
        }),
      () =>
        assignmentAdmin.listManagedAssignments({
          where: { courseId: { in: courses.map((course) => course.id) } },
          page: 1,
        }),
      (result) =>
        (result as { submissions: unknown[] }[]).reduce(
          (sum, row) => sum + 1 + row.submissions.length,
          0
        ),
      (result) => (result as { items: unknown[] }).items.length
    );

    console.log(
      "\n| بخش | ردیف قبل | ردیف بعد | کوئری قبل | کوئری بعد | زمان قبل (ms) | زمان بعد (ms) |"
    );
    console.log("| --- | --- | --- | --- | --- | --- | --- |");
    for (const row of rows) {
      console.log(
        `| ${row.name} | ${row.legacyRows} | ${row.newRows} | ${row.legacyQ} | ${row.newQ} | ${row.legacyMs.toFixed(1)} | ${row.newMs.toFixed(1)} |`
      );
    }
  } finally {
    await db.$disconnect();
  }

  await fs.rm(TMP_DB, { force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
