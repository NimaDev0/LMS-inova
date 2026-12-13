/**
 * آپدیت ۲۲ — شمارش کوئری و زمان پاسخ مسیرهای اصلی پس از افزودن گروه‌ها
 *
 *   npx tsx scripts/benchmark/query-count-groups.ts
 *
 * روی کپی ایزوله‌ی prisma/dev.db اجرا می‌شود. برای هر مسیر، تعداد کوئری‌های
 * Prisma و زمان پاسخ اندازه‌گیری می‌شود. ستون «before» همان الگوی کوئری قبلی
 * (بدون join گروه) است که در همین اسکریپت با همان دیتابیس اجرا می‌شود.
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.join("storage", "bench", "update22-bench.db");

function ms(start: bigint) {
  return Number(process.hrtime.bigint() - start) / 1_000_000;
}

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), TMP_DB);
  process.env.DATABASE_URL = `file:${path.resolve(TMP_DB)}`;
  process.env.PRISMA_QUERY_LOG = "1";

  const { db } = await import("../../src/lib/db");
  const { loadAdminCoursesChunk, loadStudentCoursesChunk } = await import(
    "../../src/lib/course-listing"
  );
  const { loadCourseGroups } = await import("../../src/lib/course-groups");
  const { getReportCard } = await import("../../src/lib/report-card");

  let queryCount = 0;
  // @ts-expect-error — query event در Prisma با log=query فعال می‌شود
  db.$on("query", () => {
    queryCount += 1;
  });

  async function measure<T>(fn: () => Promise<T>): Promise<{ queries: number; ms: number; value: T }> {
    queryCount = 0;
    const start = process.hrtime.bigint();
    const value = await fn();
    const elapsed = ms(start);
    return { queries: queryCount, ms: Math.round(elapsed * 10) / 10, value };
  }

  const stamp = Date.now().toString(36);
  const courseIds: number[] = [];
  const userIds: number[] = [];

  try {
    // ---------- داده آزمایشی ----------
    for (let i = 0; i < 12; i += 1) {
      const course = await db.course.create({
        data: {
          title: `بنچ دوره ${stamp}-${i}`,
          groups: {
            create: [
              { letter: "A", term: 1, code: "A1" },
              { letter: "A", term: 2, code: "A2" },
            ],
          },
        },
        include: { groups: true },
      });
      courseIds.push(course.id);
    }
    const main = await db.course.findUniqueOrThrow({
      where: { id: courseIds[0]! },
      include: { groups: true },
    });
    const groupA1 = main.groups.find((group) => group.code === "A1")!;

    const students: Array<{ id: number }> = [];
    for (let i = 0; i < 20; i += 1) {
      const student = await db.user.create({
        data: {
          fullName: `بنچ هنرجو ${stamp}-${i}`,
          username: `bench22-${stamp}-${i}`,
          passwordHash: "x",
          role: "STUDENT",
        },
      });
      students.push(student);
      userIds.push(student.id);
      await db.courseEnrollment.create({
        data: { studentId: student.id, courseId: main.id, groupId: groupA1.id },
      });
    }

    for (let i = 0; i < 5; i += 1) {
      const session = await db.session.create({
        data: { courseId: main.id, groupId: groupA1.id, title: `بنچ جلسه ${i}` },
      });
      const attendance = await db.attendanceSession.create({
        data: { sessionId: session.id, courseId: main.id, groupId: groupA1.id },
      });
      await db.attendanceRecord.createMany({
        data: students.map((student, index) => ({
          attendanceSessionId: attendance.id,
          studentId: student.id,
          courseId: main.id,
          groupId: groupA1.id,
          status: index % 3 === 0 ? "PRESENT" : "ABSENT",
        })),
      });
    }

    const assignment = await db.assignment.create({
      data: {
        courseId: main.id,
        groupId: groupA1.id,
        title: `بنچ تکلیف ${stamp}`,
        maxScore: 20,
        dueAt: new Date(Date.now() + 86_400_000),
      },
    });
    await db.studentScore.createMany({
      data: students.map((student) => ({
        studentId: student.id,
        courseId: main.id,
        groupId: groupA1.id,
        assignmentId: assignment.id,
        score: 15,
        maxScore: 20,
        monthKey: "2026-12",
        submittedAt: new Date(),
      })),
    });

    // ---------- اندازه‌گیری ----------
    // الگوی قبلی: count + findMany (بدون join گروه)
    const adminBefore = await measure(() =>
      Promise.all([
        db.course.count(),
        db.course.findMany({
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 6,
          select: {
            id: true,
            title: true,
            description: true,
            isActive: true,
            _count: { select: { sessions: true, enrollments: true } },
          },
        }),
      ])
    );
    const adminAfter = await measure(() => loadAdminCoursesChunk());
    const groupsAfter = await measure(() => loadCourseGroups(main.id));

    const studentWhere = {
      isActive: true,
      enrollments: { some: { studentId: students[0]!.id } },
    };
    const studentBefore = await measure(() =>
      Promise.all([
        db.course.count({ where: studentWhere }),
        db.course.findMany({
          where: studentWhere,
          take: 6,
          select: {
            id: true,
            title: true,
            description: true,
            coverImage: true,
            _count: { select: { sessions: true } },
          },
        }),
      ])
    );
    const studentAfter = await measure(() =>
      loadStudentCoursesChunk({ studentId: students[0]!.id })
    );

    const attendanceRow = await db.attendanceSession.findFirstOrThrow();
    const attendanceBefore = await measure(() =>
      Promise.all([
        db.attendanceRecord.findMany({
          where: { attendanceSessionId: attendanceRow.id },
          select: { studentId: true, status: true, source: true, recordedAt: true },
        }),
        db.courseEnrollment.findMany({
          where: { courseId: main.id },
          orderBy: { student: { fullName: "asc" } },
          select: { student: { select: { id: true, fullName: true } } },
        }),
      ])
    );
    const attendanceAfter = await measure(() =>
      Promise.all([
        db.attendanceRecord.findMany({
          where: { attendanceSessionId: attendanceRow.id },
          select: { studentId: true, status: true, source: true, recordedAt: true },
        }),
        db.courseEnrollment.findMany({
          where: { courseId: main.id, groupId: groupA1.id },
          orderBy: { student: { fullName: "asc" } },
          select: { student: { select: { id: true, fullName: true } } },
        }),
      ])
    );

    const reportAfter = await measure(() =>
      getReportCard(students[0]!.id, { courseId: main.id, withGrades: true })
    );

    // ---------- مسیرهای جدید آپدیت ۲۳ ----------
    const { loadCourseOptions, loadAdminTeachersPage } = await import(
      "../../src/lib/admin-people"
    );
    const { getWeeklyScheduleForUser } = await import("../../src/lib/schedule");
    const { listStaffCompetitionsPage, competitionFormCourses } = await import(
      "../../src/lib/competitions"
    );

    const adminActor = { id: 0, role: "ADMIN" as const, fullName: "bench" };

    // الگوی قبلی: فهرست مدرس‌ها + گزینه‌های دوره بدون گروه
    const teacherAssignBefore = await measure(() =>
      Promise.all([
        db.user.count({ where: { role: "TEACHER" } }),
        db.user.findMany({
          where: { role: "TEACHER" },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 10,
          select: {
            id: true,
            fullName: true,
            username: true,
            isActive: true,
            teacherCourses: {
              select: { course: { select: { id: true, title: true, isActive: true } } },
            },
          },
        }),
        db.course.findMany({
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { id: true, title: true, isActive: true },
        }),
      ])
    );
    const teacherAssignAfter = await measure(() =>
      Promise.all([loadAdminTeachersPage(), loadCourseOptions()])
    );

    const scheduleBefore = await measure(() =>
      db.scheduleSlot.findMany({
        where: { isActive: true },
        include: {
          course: { select: { id: true, title: true, isActive: true } },
          teacher: { select: { id: true, fullName: true } },
        },
        orderBy: [{ weekday: "asc" }, { startMinutes: "asc" }],
      })
    );
    const scheduleAfter = await measure(() => getWeeklyScheduleForUser(adminActor));

    const competitionsBefore = await measure(() =>
      Promise.all([db.competition.count({ where: { isArchived: false } }), db.competition.findMany({ take: 10 })])
    );
    const competitionsAfter = await measure(() =>
      listStaffCompetitionsPage(adminActor as never)
    );
    const competitionFormAfter = await measure(() => competitionFormCourses(adminActor as never));

    const rows = [
      { page: "تخصیص مدرس (دوره/گروه)", before: teacherAssignBefore, after: teacherAssignAfter },
      { page: "برنامه هفتگی", before: scheduleBefore, after: scheduleAfter },
      { page: "فهرست مسابقات", before: competitionsBefore, after: competitionsAfter },
      { page: "فرم مسابقه (دوره+گروه)", before: null, after: competitionFormAfter },
      { page: "مدیریت دوره‌ها", before: adminBefore, after: adminAfter },
      { page: "گروه‌های دوره", before: null, after: groupsAfter },
      { page: "دوره‌های هنرجو", before: studentBefore, after: studentAfter },
      { page: "حضور و غیاب", before: attendanceBefore, after: attendanceAfter },
      { page: "کارنامه", before: null, after: reportAfter },
    ];

    console.log("\nمسیر | کوئری قبل | کوئری بعد | زمان قبل (ms) | زمان بعد (ms)");
    console.log("---|---|---|---|---");
    for (const row of rows) {
      console.log(
        `${row.page} | ${row.before?.queries ?? "—"} | ${row.after.queries} | ${
          row.before?.ms ?? "—"
        } | ${row.after.ms}`
      );
    }

    // ---------- آزمون مقیاس: تعداد کوئری نباید با رشد گروه‌ها زیاد شود ----------
    const beforeScale = await measure(() => loadAdminCoursesChunk());
    for (let i = 0; i < 30; i += 1) {
      const courseId = courseIds[i % courseIds.length]!;
      const letter = String.fromCharCode(65 + (i % 26));
      const term = 10 + Math.floor(i / 26);
      await db.courseGroup.create({
        data: { courseId, letter, term, code: `${letter}${term}` },
      });
    }
    const afterScale = await measure(() => loadAdminCoursesChunk());
    const groupsScale = await measure(() => loadCourseGroups(main.id));
    console.log(
      `\nمقیاس: دوره‌های ادمین قبل ${beforeScale.queries} / بعد از ۳۰ گروه ${afterScale.queries} کوئری`
    );
    console.log(`مقیاس: گروه‌های یک دوره ${groupsScale.queries} کوئری (ثابت)`);

    const scaleStable = beforeScale.queries === afterScale.queries;
    const budgetOk = rows.every(
      (row) => row.before === null || row.after.queries <= row.before.queries + 2
    );
    const regression = !scaleStable || !budgetOk;
    console.log(
      regression
        ? "\n⚠ تعداد کوئری با رشد داده یا نسبت به قبل زیاد شده است."
        : "\n✔ تعداد کوئری ثابت است و با رشد گروه‌ها زیاد نمی‌شود."
    );
    if (regression) process.exitCode = 1;
  } finally {
    for (const courseId of courseIds) {
      await db.course.delete({ where: { id: courseId } }).catch(() => undefined);
    }
    for (const userId of userIds) {
      await db.user.delete({ where: { id: userId } }).catch(() => undefined);
    }
    await db.$disconnect();
    await fs.rm(TMP_DB, { force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
