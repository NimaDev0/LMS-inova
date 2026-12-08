/**
 * آپدیت ۱۹ — سنجش واقعی Performance (قبل/بعد)
 *
 *   npm run bench:update19
 *
 * روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود و داده مقیاس‌دار (۲۰۰ هنرجو،
 * ۴۰ مدرس، ۲۰۰ جلسه، ۴۰۰ جزوه) می‌سازد تا تفاوت «خواندن یک‌باره همه» با
 * «خواندن صفحه‌به‌صفحه» دیده شود. زمان = میانه ۵ اجرا، تعداد کوئری = شمارش
 * واقعی رویدادهای Prisma روی همان کلاینت پروژه.
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.join("storage", "bench", "update19-bench.db");
const RUNS = 5;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), TMP_DB);
  const dbUrl = `file:${path.resolve(TMP_DB)}`;
  process.env.DATABASE_URL = dbUrl;
  process.env.PRISMA_QUERY_LOG = "1"; // فعال‌کردن رویدادهای query روی کلاینت پروژه

  const { db } = await import("../src/lib/db");
  const adminPeople = await import("../src/lib/admin-people");
  const teacherContent = await import("../src/lib/teacher-content");

  let queryCount = 0;
  // نوع `$on` در کلاینت پروژه بسته به تنظیم لاگ محدود است؛ برای شمارش، امضای عمومی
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

    // گرم‌کردن + اندازه داده برگشتی هر روش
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
    // ---------------- داده مقیاس‌دار ----------------
    console.log("[bench] ساخت داده آزمایشی…");
    const teacher = await db.user.create({
      data: { fullName: `مدرس بنچ ${stamp}`, username: `bench-t-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });
    await db.user.createMany({
      data: Array.from({ length: 39 }, (_, i) => ({
        fullName: `مدرس بنچ ${i + 2} ${stamp}`,
        username: `bench-t-${stamp}-${i + 2}`,
        passwordHash: "x",
        role: "TEACHER",
      })),
    });

    const students = await db.user.createManyAndReturn({
      data: Array.from({ length: 200 }, (_, i) => ({
        fullName: `هنرجوی بنچ ${String(i + 1).padStart(3, "0")} ${stamp}`,
        username: `bench-s-${stamp}-${i + 1}`,
        passwordHash: "x",
        role: "STUDENT",
      })),
      select: { id: true },
    });

    const courses: { id: number; title: string }[] = [];
    for (let i = 0; i < 6; i++) {
      courses.push(await db.course.create({ data: { title: `دوره بنچ ${i + 1} ${stamp}`, description: "توضیح" } }));
    }
    await db.teacherCourse.createMany({
      data: courses.map((course) => ({ teacherId: teacher.id, courseId: course.id })),
    });
    await db.courseEnrollment.createMany({
      data: students.flatMap((student) =>
        courses.slice(0, 3).map((course) => ({ studentId: student.id, courseId: course.id }))
      ),
    });

    const sessionRows = await db.session.createManyAndReturn({
      data: courses.flatMap((course) =>
        Array.from({ length: 33 }, (_, i) => ({
          courseId: course.id,
          title: `جلسه ${i + 1} ${stamp}`,
          category: i % 3 === 0 ? "مقدماتی" : i % 3 === 1 ? "پیشرفته" : null,
          sortOrder: i,
        }))
      ),
      select: { id: true },
    });
    await db.material.createMany({
      data: sessionRows.flatMap((session) => [
        { sessionId: session.id, title: `جزوه ${session.id}`, type: "FILE", category: "جزوه" },
        { sessionId: session.id, title: `ویدیو ${session.id}`, type: "VIDEO_LINK", externalUrl: "https://example.invalid/v" },
      ]),
    });

    console.log(
      `[bench] ${students.length} هنرجو، ۴۰ مدرس، ${courses.length} دوره، ${sessionRows.length} جلسه، ${sessionRows.length * 2} جزوه/ویدیو\n`
    );

    // ---------------- مقایسه ----------------
    await compare(
      "ادمین — فهرست هنرجویان",
      () =>
        db.user.findMany({
          where: { role: "STUDENT" },
          orderBy: { createdAt: "desc" },
          include: { enrollments: { include: { course: true } } },
        }),
      () => adminPeople.loadAdminStudentsPage(),
      (result) => (result as unknown[]).length,
      (result) => (result as { rows: unknown[] }).rows.length
    );

    await compare(
      "ادمین — فهرست مدرس‌ها",
      () =>
        db.user.findMany({
          where: { role: "TEACHER" },
          orderBy: { createdAt: "desc" },
          include: { teacherCourses: { include: { course: true } } },
        }),
      () => adminPeople.loadAdminTeachersPage(),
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
      () => teacherContent.loadTeacherCoursesPage({ teacherId: teacher.id, page: 1 }),
      (result) => (result as unknown[]).length,
      (result) => (result as { items: unknown[] }).items.length
    );

    await compare(
      "مدرس — هنرجویان من",
      () =>
        db.course.findMany({
          where: { teacherCourses: { some: { teacherId: teacher.id } } },
          orderBy: { createdAt: "desc" },
          include: {
            enrollments: {
              include: { student: { select: { id: true, fullName: true, username: true, isActive: true } } },
            },
          },
        }),
      () => teacherContent.loadTeacherStudentsPage({ teacherId: teacher.id, page: 1 }),
      // داده برگشتی روش قبلی: همه دوره‌ها با همه ثبت‌نام‌ها
      (result) =>
        (result as { enrollments: unknown[] }[]).reduce((sum, c) => sum + c.enrollments.length, 0),
      (result) => (result as { items: unknown[] }).items.length
    );

    await compare(
      "مدرس — جلسات و جزوه‌ها",
      () =>
        db.course.findMany({
          where: { teacherCourses: { some: { teacherId: teacher.id } } },
          orderBy: { createdAt: "desc" },
          include: {
            sessions: {
              orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
              include: { _count: { select: { materials: true } } },
            },
          },
        }),
      () => teacherContent.loadTeacherSessionsPage({ teacherId: teacher.id, page: 1 }),
      (result) =>
        (result as { sessions: unknown[] }[]).reduce((sum, c) => sum + c.sessions.length, 0),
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
