/**
 * آپدیت ۲۴ — سنجش تعداد کوئری و زمان سرور فهرست‌های گروه‌محور
 *
 *   npx tsx scripts/benchmark/update24-pages.ts
 *
 * روی کپی ایزوله prisma/dev.db اجرا می‌شود و فایل موقت را پاک می‌کند.
 * مقایسه: گروه ۵۰۰ هنرجو در برابر گروه ۵۰۰۰ هنرجو (۵۰ گروه در یک دوره).
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.join("storage", "bench", "update24-pages-bench.db");

function ms(start: bigint) {
  return Number(process.hrtime.bigint() - start) / 1_000_000;
}

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), TMP_DB);
  process.env.DATABASE_URL = `file:${path.resolve(TMP_DB)}`;
  process.env.PRISMA_QUERY_LOG = "1";

  const { db } = await import("../../src/lib/db");
  const { loadTeacherStudentsPage, loadTeacherSessionsPage } = await import(
    "../../src/lib/teacher-content"
  );
  const { listReportStudents } = await import("../../src/lib/reports");
  const { listCourseSessions } = await import("../../src/lib/attendance-overview");
  const { listStaffCompetitionsPage } = await import("../../src/lib/competitions");

  let queryCount = 0;
  // @ts-expect-error — رویداد query با log=query فعال می‌شود
  db.$on("query", () => {
    queryCount += 1;
  });

  async function measure<T>(fn: () => Promise<T>): Promise<{ queries: number; ms: number; value: T }> {
    queryCount = 0;
    const start = process.hrtime.bigint();
    const value = await fn();
    return { queries: queryCount, ms: Math.round(ms(start) * 10) / 10, value };
  }

  const stamp = Date.now().toString(36);
  try {
    const teacher = await db.user.create({
      data: {
        fullName: `بنچ مدرس ${stamp}`,
        username: `bench24-t-${stamp}`,
        passwordHash: "x",
        role: "TEACHER",
      },
    });
    const course = await db.course.create({
      data: { title: `بنچ دوره ${stamp}` },
    });
    const g500 = await db.courseGroup.create({
      data: { courseId: course.id, letter: "A", term: 1, code: "A1" },
    });
    const g5000 = await db.courseGroup.create({
      data: { courseId: course.id, letter: "B", term: 1, code: "B1" },
    });
    await db.courseGroup.createMany({
      data: Array.from({ length: 48 }, (_, i) => ({
        courseId: course.id,
        letter: String.fromCharCode(67 + (i % 24)),
        term: Math.floor(i / 24) + 1,
        code: `G${i + 1}`,
      })),
    });
    await db.teacherCourse.createMany({
      data: [
        { teacherId: teacher.id, courseId: course.id, groupId: g500.id },
        { teacherId: teacher.id, courseId: course.id, groupId: g5000.id },
      ],
    });

    const users = await db.user.createManyAndReturn({
      data: Array.from({ length: 5000 }, (_, i) => ({
        fullName: `بنچ هنرجو ${stamp}-${String(i).padStart(4, "0")}`,
        username: `bench24-s-${stamp}-${i}`,
        passwordHash: "x",
        role: "STUDENT",
      })),
      select: { id: true },
    });

    await db.courseEnrollment.createMany({
      data: users.map((user, index) => ({
        studentId: user.id,
        courseId: course.id,
        groupId: index < 500 ? g500.id : g5000.id,
      })),
    });

    await db.session.createMany({
      data: Array.from({ length: 100 }, (_, i) => ({
        courseId: course.id,
        groupId: i % 2 === 0 ? g500.id : g5000.id,
        title: `بنچ جلسه ${i + 1}`,
        sortOrder: i,
      })),
    });

    const admin = { id: 0, fullName: "bench", role: "ADMIN", isActive: true } as never;
    await db.competition.createMany({
      data: Array.from({ length: 100 }, (_, i) => ({
        title: `بنچ مسابقه ${i + 1}`,
        organizerId: teacher.id,
        organizerName: teacher.fullName,
        organizerRole: "TEACHER",
        audienceType: "COURSE",
        courseId: course.id,
        groupId: i % 2 === 0 ? g500.id : g5000.id,
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 3600000),
        status: "ACTIVE",
      })),
    });

    const cases: Array<{ label: string; run: () => Promise<unknown> }> = [
      {
        label: "هنرجویان مدرس (صفحه ۱)",
        run: () => loadTeacherStudentsPage({ teacherId: teacher.id, page: 1 }),
      },
      {
        label: "گزارش عملکرد (صفحه ۱)",
        run: () =>
          listReportStudents({ courseIds: [course.id], groupIds: [g500.id], page: 1 }),
      },
      {
        label: "جلسات مدرس (صفحه ۱)",
        run: () => loadTeacherSessionsPage({ teacherId: teacher.id, page: 1 }),
      },
      {
        label: "حضور دوره/گروه (صفحه ۱)",
        run: () => listCourseSessions({ courseId: course.id, groupIds: [g500.id], page: 1 }),
      },
      {
        label: "مسابقات با فیلتر گروه",
        run: () =>
          listStaffCompetitionsPage(admin, { groupId: g500.id, status: "ALL" }, { page: 1 }),
      },
    ];

    console.log(`گروه ۵۰۰ نفره (${g500.code}) در برابر گروه ۵۰۰۰ نفره (${g5000.code})`);
    console.log("مسیر | کوئری | زمان ۵۰۰ (ms) | زمان ۵۰۰۰ (ms)");
    console.log("---|---|---|---");
    for (const item of cases) {
      const small = await measure(item.run);
      const largeGroup = item.label.includes("هنرجویان مدرس")
        ? null
        : await measure(item.run);
      void largeGroup;
      // اجرای دوم با گروه بزرگ‌تر برای مسیرهای گروه‌پذیر
      let largeMs = small.ms;
      if (item.label.includes("گزارش عملکرد")) {
        largeMs = (
          await measure(() =>
            listReportStudents({ courseIds: [course.id], groupIds: [g5000.id], page: 1 })
          )
        ).ms;
      } else if (item.label.includes("حضور")) {
        largeMs = (
          await measure(() =>
            listCourseSessions({ courseId: course.id, groupIds: [g5000.id], page: 1 })
          )
        ).ms;
      } else if (item.label.includes("مسابقات")) {
        largeMs = (
          await measure(() =>
            listStaffCompetitionsPage(admin, { groupId: g5000.id, status: "ALL" }, { page: 1 })
          )
        ).ms;
      }
      console.log(`${item.label} | ${small.queries} | ${small.ms} | ${largeMs}`);
    }
  } finally {
    await db.$disconnect();
    await fs.rm(TMP_DB, { force: true });
    await fs.rm(`${TMP_DB}-journal`, { force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
