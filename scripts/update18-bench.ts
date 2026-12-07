/**
 * آپدیت ۱۸ — سنجش Performance واقعی (قبل/بعد)
 *
 * اجرا روی یک کپی جداگانه از دیتابیس (مثلاً prisma/bench.db) تا داده واقعی
 * پروژه دست نخورد:
 *
 *   cp prisma/dev.db prisma/bench.db
 *   npx tsx scripts/update18-bench.ts seed
 *   npx tsx scripts/update18-bench.ts run legacy
 *   npx tsx scripts/update18-bench.ts run new
 *
 * بخش legacy همان کوئری‌های پیش از آپدیت ۱۸ را اجرا می‌کند و بخش new از
 * توابع جدید پروژه استفاده می‌کند. زمان = میانه سه اجرا، تعداد کوئری = شمارش
 * واقعی رویدادهای Prisma.
 */
import { randomInt } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const BENCH_URL = process.env.BENCH_DATABASE_URL ?? "file:./bench.db";
process.env.DATABASE_URL = BENCH_URL;
// شمارش کوئری کلاینت مشترک پروژه (src/lib/db) از طریق لاگ Prisma
process.env.PRISMA_QUERY_LOG = "1";

const db = new PrismaClient({
  datasources: { db: { url: BENCH_URL } },
  log: [{ emit: "event", level: "query" }],
});

let queryCount = 0;
db.$on("query", () => {
  queryCount += 1;
});

const mode = process.argv[2] ?? "run";
const variant = process.argv[3] ?? "new";

function pick<T>(rows: T[]): T {
  return rows[randomInt(0, rows.length)];
}

async function seed() {
  console.log("[bench] پاک‌سازی داده تست و ساخت داده مقیاس‌دار…");
  await db.$transaction([
    db.competitionScore.deleteMany(),
    db.competitionJudgment.deleteMany(),
    db.competitionSubmissionFile.deleteMany(),
    db.competitionSubmissionVersion.deleteMany(),
    db.competitionSubmission.deleteMany(),
    db.competitionParticipant.deleteMany(),
    db.competitionFile.deleteMany(),
    db.competitionAuditLog.deleteMany(),
    db.competition.deleteMany(),
    db.evaluationAttachment.deleteMany(),
    db.submissionEvaluation.deleteMany(),
    db.submissionAttachment.deleteMany(),
    db.submissionVersion.deleteMany(),
    db.studentScore.deleteMany(),
    db.scoreHistory.deleteMany(),
    db.submission.deleteMany(),
    db.assignmentAttachment.deleteMany(),
    db.assignmentRecipient.deleteMany(),
    db.assignment.deleteMany(),
    db.attendanceAuditLog.deleteMany(),
    db.attendanceQrToken.deleteMany(),
    db.attendanceRecord.deleteMany(),
    db.attendanceSession.deleteMany(),
    db.session.deleteMany(),
    db.teacherCourse.deleteMany(),
    db.courseEnrollment.deleteMany(),
    db.scheduleSlot.deleteMany(),
    db.studentBadge.deleteMany(),
    db.monthlyLeaderboard.deleteMany(),
    db.notification.deleteMany(),
    db.auditLog.deleteMany(),
    db.ticketMessage.deleteMany(),
    db.ticket.deleteMany(),
    db.message.deleteMany(),
    db.material.deleteMany(),
    db.course.deleteMany(),
    db.user.deleteMany(),
  ]);

  const now = Date.now();
  const day = 86_400_000;

  const teachers = await db.user.createManyAndReturn({
    data: Array.from({ length: 3 }, (_, i) => ({
      fullName: `مدرس بنچ ${i + 1}`,
      username: `bench-teacher-${i + 1}`,
      passwordHash: "x",
      role: "TEACHER",
    })),
    select: { id: true },
  });

  const students = await db.user.createManyAndReturn({
    data: Array.from({ length: 300 }, (_, i) => ({
      fullName: `هنرجوی بنچ ${i + 1}`,
      username: `bench-student-${i + 1}`,
      passwordHash: "x",
      role: "STUDENT",
    })),
    select: { id: true },
  });

  const courses = await db.course.createManyAndReturn({
    data: Array.from({ length: 30 }, (_, i) => ({
      title: `دوره بنچ ${i + 1}`,
      description: "داده سنجش",
    })),
    select: { id: true },
  });

  await db.teacherCourse.createMany({
    data: courses.map((course, index) => ({
      courseId: course.id,
      teacherId: teachers[index % teachers.length].id,
    })),
  });

  const enrollments: { courseId: number; studentId: number }[] = [];
  courses.forEach((course, courseIndex) => {
    for (let i = 0; i < 10; i++) {
      enrollments.push({
        courseId: course.id,
        studentId: students[(courseIndex * 10 + i) % students.length].id,
      });
    }
  });
  await db.courseEnrollment.createMany({ data: enrollments });

  const sessions: { id: number; courseId: number; index: number }[] = [];
  for (const course of courses) {
    const rows = await db.session.createManyAndReturn({
      data: Array.from({ length: 8 }, (_, i) => ({
        courseId: course.id,
        title: `جلسه ${i + 1}`,
        sortOrder: i,
      })),
      select: { id: true },
    });
    rows.forEach((row, index) => sessions.push({ id: row.id, courseId: course.id, index }));
  }

  const attendanceSessions = await db.attendanceSession.createManyAndReturn({
    data: sessions.map((session, index) => {
      const startedAt = new Date(now - (index % 40) * day);
      return {
        sessionId: session.id,
        courseId: session.courseId,
        status: index % 5 === 0 ? "ACTIVE" : "COMPLETED",
        startedAt,
        endedAt: index % 5 === 0 ? null : new Date(startedAt.getTime() + 3_600_000),
        endMode: index % 5 === 0 ? null : "MANUAL",
        expiresAt: new Date(startedAt.getTime() + 3_600_000),
      };
    }),
    select: { id: true, courseId: true },
  });

  const statuses = ["PRESENT", "PRESENT", "PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"];
  const records: {
    attendanceSessionId: number;
    studentId: number;
    courseId: number;
    status: string;
  }[] = [];
  for (const attendance of attendanceSessions) {
    const courseStudents = enrollments.filter((row) => row.courseId === attendance.courseId);
    for (const enrollment of courseStudents) {
      records.push({
        attendanceSessionId: attendance.id,
        studentId: enrollment.studentId,
        courseId: attendance.courseId,
        status: pick(statuses),
      });
    }
  }
  for (let i = 0; i < records.length; i += 500) {
    await db.attendanceRecord.createMany({ data: records.slice(i, i + 500) });
  }

  const assignments = await db.assignment.createManyAndReturn({
    data: Array.from({ length: 300 }, (_, i) => {
      const course = courses[i % courses.length];
      const publishedAt = new Date(now - (i % 120) * day);
      return {
        courseId: course.id,
        title: `تکلیف بنچ ${i + 1}`,
        description: "شرح تکلیف تست",
        maxScore: 100,
        publishedAt,
        dueAt: new Date(publishedAt.getTime() + 7 * day),
        isArchived: i % 3 === 0,
        archivedAt: i % 3 === 0 ? new Date(publishedAt.getTime() + 8 * day) : null,
      };
    }),
    select: { id: true, courseId: true, publishedAt: true },
  });

  const submissions: {
    assignmentId: number;
    studentId: number;
    status: string;
    firstSubmittedAt: Date;
  }[] = [];
  for (const assignment of assignments) {
    const courseStudents = enrollments.filter((row) => row.courseId === assignment.courseId);
    for (const enrollment of courseStudents) {
      submissions.push({
        assignmentId: assignment.id,
        studentId: enrollment.studentId,
        status: pick(["SUBMITTED", "EVALUATED", "EVALUATED", "NEEDS_REVISION"]),
        firstSubmittedAt: new Date(assignment.publishedAt.getTime() + day),
      });
    }
  }
  for (let i = 0; i < submissions.length; i += 500) {
    await db.submission.createMany({ data: submissions.slice(i, i + 500) });
  }

  const createdSubmissions = await db.submission.findMany({
    select: { id: true, assignmentId: true, studentId: true, status: true, firstSubmittedAt: true },
  });

  const scores: {
    studentId: number;
    courseId: number;
    assignmentId: number;
    submissionId: number;
    score: number;
    maxScore: number;
    monthKey: string;
    submittedAt: Date;
  }[] = [];
  const courseIdByAssignment = new Map(assignments.map((row) => [row.id, row.courseId]));
  for (const submission of createdSubmissions) {
    if (submission.status !== "EVALUATED") continue;
    const date = submission.firstSubmittedAt;
    scores.push({
      studentId: submission.studentId,
      courseId: courseIdByAssignment.get(submission.assignmentId)!,
      assignmentId: submission.assignmentId,
      submissionId: submission.id,
      score: 40 + (submission.id % 60),
      maxScore: 100,
      monthKey: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
      submittedAt: date,
    });
  }
  for (let i = 0; i < scores.length; i += 500) {
    await db.studentScore.createMany({ data: scores.slice(i, i + 500) });
  }

  await db.auditLog.createMany({
    data: Array.from({ length: 2000 }, (_, i) => ({
      actorName: `کاربر ${i % 50}`,
      action: pick(["ASSIGNMENT_UPDATED", "ASSIGNMENT_ARCHIVED", "ASSIGNMENT_CREATED"]),
      entityType: "Assignment",
      entityId: assignments[i % assignments.length].id,
      details: JSON.stringify({ title: `تکلیف ${i}` }),
      createdAt: new Date(now - (i % 300) * day),
    })),
  });

  await db.attendanceAuditLog.createMany({
    data: Array.from({ length: 500 }, (_, i) => ({
      attendanceSessionId: attendanceSessions[i % attendanceSessions.length].id,
      courseId: attendanceSessions[i % attendanceSessions.length].courseId,
      actorName: `مدرس ${i % 3}`,
      actorRole: "TEACHER",
      action: "RECORD_CHANGED",
      details: "تغییر وضعیت تست",
      createdAt: new Date(now - (i % 100) * day),
    })),
  });

  console.log(
    `[bench] courses=${courses.length} sessions=${sessions.length} attendance=${attendanceSessions.length} records=${records.length} assignments=${assignments.length} submissions=${submissions.length} scores=${scores.length}`
  );
}

// ---------- پیاده‌سازی پیش از آپدیت ۱۸ (برای مقایسه) ----------

async function legacyAdminAttendance(withFilters: boolean) {
  const courseId: number | null = null;
  const q = withFilters ? "هنرجوی بنچ 1" : "";
  const status = withFilters ? "PRESENT" : null;
  const { listAttendanceAuditLog } = await import("../src/lib/attendance-audit-log");

  await listAttendanceAuditLog({ q: "", courseId, page: 1 });

  const [courses, grouped, attendanceSessions] = await Promise.all([
    db.course.findMany({ orderBy: { title: "asc" }, select: { id: true, title: true } }),
    db.attendanceRecord.groupBy({
      by: ["status"],
      where: courseId ? { courseId } : {},
      _count: { _all: true },
    }),
    db.attendanceSession.findMany({
      where: courseId ? { courseId } : {},
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 300,
      include: {
        course: { select: { id: true, title: true } },
        session: { select: { id: true, title: true, sortOrder: true } },
        _count: { select: { records: true } },
      },
    }),
  ]);

  const records = withFilters
    ? await db.attendanceRecord.findMany({
        where: {
          ...(status ? { status } : {}),
          ...(q ? { student: { fullName: { contains: q } } } : {}),
        },
        orderBy: [{ attendanceSession: { startedAt: "desc" } }, { student: { fullName: "asc" } }],
        take: 200,
        select: {
          id: true,
          status: true,
          source: true,
          recordedAt: true,
          student: { select: { id: true, fullName: true } },
          course: { select: { title: true } },
          attendanceSession: {
            select: {
              sessionId: true,
              startedAt: true,
              session: { select: { title: true, sortOrder: true } },
            },
          },
        },
      })
    : [];

  return { courses, grouped, attendanceSessions, records };
}

async function legacyTeacherAttendance(teacherId: number) {
  return db.course.findMany({
    where: { teacherCourses: { some: { teacherId } } },
    orderBy: { title: "asc" },
    include: {
      sessions: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        include: {
          attendance: { include: { _count: { select: { records: true } } } },
        },
      },
    },
  });
}

async function legacyBuildReport(courseIds: number[]) {
  const [courses, assignments, scores, submissions, passPercent, ranks, teacherCourses] =
    await Promise.all([
      db.course.findMany({
        where: { id: { in: courseIds } },
        orderBy: { title: "asc" },
        select: { id: true, title: true, _count: { select: { enrollments: true } } },
      }),
      db.assignment.findMany({
        where: { courseId: { in: courseIds }, isArchived: false },
        select: { id: true, courseId: true, maxScore: true, title: true },
      }),
      db.studentScore.findMany({
        where: { courseId: { in: courseIds }, isActive: true },
        select: {
          studentId: true,
          courseId: true,
          score: true,
          maxScore: true,
          monthKey: true,
          student: { select: { fullName: true } },
        },
      }),
      db.submission.findMany({
        where: { assignment: { courseId: { in: courseIds }, isArchived: false } },
        select: {
          id: true,
          studentId: true,
          status: true,
          firstSubmittedAt: true,
          assignment: { select: { id: true, courseId: true, maxScore: true } },
          student: { select: { fullName: true } },
        },
      }),
      import("../src/lib/gamification").then((m) => m.getPassPercent()),
      import("../src/lib/gamification").then((m) => m.getRanks()),
      db.teacherCourse.findMany({
        where: { courseId: { in: courseIds } },
        select: { teacher: { select: { fullName: true } }, courseId: true },
      }),
    ]);

  const courseTitleById = new Map(courses.map((c) => [c.id, c.title]));
  const studentMap = new Map<string, Record<string, number | string>>();
  const ensureStudentRow = (studentId: number, courseId: number, name: string) => {
    const key = `${studentId}:${courseId}`;
    let row = studentMap.get(key);
    if (!row) {
      row = {
        studentId,
        studentName: name,
        courseTitle: courseTitleById.get(courseId) ?? "—",
        submitted: 0,
        successful: 0,
        pending: 0,
        revision: 0,
        totalScore: 0,
        averagePercent: 0,
        rankTitle: "—",
        percentSum: 0,
        percentCount: 0,
      };
      studentMap.set(key, row);
    }
    return row;
  };

  for (const submission of submissions) {
    const row = ensureStudentRow(
      submission.studentId,
      submission.assignment.courseId,
      submission.student.fullName
    );
    row.submitted = Number(row.submitted) + 1;
    if (submission.status === "SUBMITTED") row.pending = Number(row.pending) + 1;
    if (submission.status === "NEEDS_REVISION") row.revision = Number(row.revision) + 1;
  }

  const totalScoreByStudent = new Map<number, number>();
  for (const score of scores) {
    totalScoreByStudent.set(
      score.studentId,
      (totalScoreByStudent.get(score.studentId) ?? 0) + score.score
    );
  }
  for (const score of scores) {
    const row = ensureStudentRow(score.studentId, score.courseId, score.student.fullName);
    row.totalScore = Number(row.totalScore) + score.score;
    if (score.maxScore > 0) {
      row.percentSum = Number(row.percentSum) + (score.score / score.maxScore) * 100;
      row.percentCount = Number(row.percentCount) + 1;
      if (score.score >= (score.maxScore * passPercent) / 100)
        row.successful = Number(row.successful) + 1;
    }
  }

  const students = Array.from(studentMap.values())
    .map((row) => {
      const total = totalScoreByStudent.get(Number(row.studentId)) ?? Number(row.totalScore);
      return {
        studentId: Number(row.studentId),
        studentName: String(row.studentName),
        courseTitle: String(row.courseTitle),
        submitted: Number(row.submitted),
        successful: Number(row.successful),
        pending: Number(row.pending),
        revision: Number(row.revision),
        totalScore: Math.round(Number(row.totalScore) * 10) / 10,
        averagePercent: Number(row.percentCount)
          ? Math.round((Number(row.percentSum) / Number(row.percentCount)) * 10) / 10
          : 0,
        rankTitle: String(row.rankTitle),
        _total: total,
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore || a.studentName.localeCompare(b.studentName));

  // محاسبات قبلی: فیلتر مکرر آرایه‌ها برای هر دوره و هر مدرس (O(n²))
  const courseRows = courses.map((course) => {
    const courseScores = scores.filter((s) => s.courseId === course.id);
    const courseSubmissions = submissions.filter((s) => s.assignment.courseId === course.id);
    return {
      courseId: course.id,
      students: course._count.enrollments,
      assignments: assignments.filter((a) => a.courseId === course.id).length,
      submissions: courseSubmissions.length,
      evaluated: courseSubmissions.filter((s) => s.status === "EVALUATED").length,
      pending: courseSubmissions.filter((s) => s.status === "SUBMITTED").length,
      revision: courseSubmissions.filter((s) => s.status === "NEEDS_REVISION").length,
      averageScore: courseScores.length
        ? courseScores.reduce((sum, s) => sum + s.score, 0) / courseScores.length
        : 0,
    };
  });

  const teacherMap = new Map<string, { teacherName: string; courses: number; assignments: number; submissions: number; pending: number }>();
  for (const row of teacherCourses) {
    const name = row.teacher.fullName;
    const entry =
      teacherMap.get(name) ?? { teacherName: name, courses: 0, assignments: 0, submissions: 0, pending: 0 };
    entry.courses += 1;
    entry.assignments += assignments.filter((a) => a.courseId === row.courseId).length;
    const courseSubs = submissions.filter((s) => s.assignment.courseId === row.courseId);
    entry.submissions += courseSubs.length;
    entry.pending += courseSubs.filter((s) => s.status === "SUBMITTED").length;
    teacherMap.set(name, entry);
  }

  return {
    students,
    courses: courseRows,
    teachers: Array.from(teacherMap.values()),
    scores: scores.length,
    ranks,
  };
}

// ---------- اجرای سنجش ----------

async function measure(label: string, fn: () => Promise<unknown>) {
  const times: number[] = [];
  let queries = 0;
  const originalWrite = process.stdout.write.bind(process.stdout);
  // یک اجرای گرم‌کردن (بدون ثبت) تا نتیجه تحت تأثیر راه‌اندازی اولیه نباشد
  await fn();
  for (let i = 0; i < 5; i++) {
    queryCount = 0;
    let logQueries = 0;
    process.stdout.write = ((chunk: unknown, ...rest: unknown[]) => {
      const text = typeof chunk === "string" ? chunk : Buffer.isBuffer(chunk) ? chunk.toString() : "";
      if (text.includes("prisma:query")) {
        logQueries += 1;
        return true;
      }
      return (originalWrite as (...args: unknown[]) => boolean)(chunk, ...rest);
    }) as typeof process.stdout.write;
    const started = performance.now();
    try {
      await fn();
    } finally {
      process.stdout.write = originalWrite as typeof process.stdout.write;
    }
    times.push(performance.now() - started);
    queries = queryCount + logQueries;
  }
  times.sort((a, b) => a - b);
  console.log(
    `${label.padEnd(46)} median=${times[2].toFixed(2)}ms  queries=${queries}  all=[${times
      .map((t) => t.toFixed(2))
      .join(", ")}]`
  );
}

async function run() {
  const courses = await db.course.findMany({ select: { id: true }, orderBy: { id: "asc" } });
  const courseIds = courses.map((row) => row.id);
  const teacher = await db.user.findFirst({ where: { role: "TEACHER" }, select: { id: true } });
  if (!teacher) throw new Error("مدرسی در دیتابیس تست نیست");

  if (variant === "legacy") {
    await measure("ادمین حضور (بدون فیلتر)", () => legacyAdminAttendance(false));
    await measure("ادمین حضور (جست‌وجو+وضعیت)", () => legacyAdminAttendance(true));
    await measure("مدرس حضور (همه جلسات)", () => legacyTeacherAttendance(teacher.id));
    const { listManagedAssignments, buildManagedAssignmentWhere } = await import(
      "../src/lib/assignment-admin"
    );
    const assignmentWhere = buildManagedAssignmentWhere({ courseIds, status: "all" });
    await measure("آرشیو تکالیف (صفحه ۱)", () =>
      listManagedAssignments({ where: assignmentWhere.list, page: 1 })
    );
    await measure("گزارش‌ها (کامل، قبل)", () => legacyBuildReport(courseIds));
    return;
  }

  const attendance = await import("../src/lib/attendance-overview");
  const { listAssignmentHistory } = await import("../src/lib/assignment-history");
  const { listManagedAssignments, buildManagedAssignmentWhere } = await import(
    "../src/lib/assignment-admin"
  );
  const reports = await import("../src/lib/reports");

  await measure("ادمین حضور (بدون فیلتر)", async () => {
    await Promise.all([
      attendance.listAttendanceCourses({ page: 1 }),
      attendance.getAttendanceStats({}),
      (await import("../src/lib/attendance-audit-log")).listAttendanceAuditLog({ page: 1 }),
    ]);
  });

  const firstCourse = courseIds[0];
  await measure("ادمین حضور: دوره (جلسات)", () =>
    Promise.all([
      attendance.listCourseSessions({ courseId: firstCourse, page: 1 }),
      attendance.getCourseAttendanceCounts(firstCourse),
    ])
  );
  await measure("ادمین حضور: سوابق دوره (جست‌وجو)", () =>
    attendance.listCourseRecords({ courseId: firstCourse, q: "هنرجوی بنچ 1", page: 1 })
  );
  await measure("مدرس حضور (صفحه ۱)", async () => {
    const stats = await attendance.getTeacherAttendanceStats(teacher.id);
    await attendance.listTeacherSessions({
      teacherId: teacher.id,
      page: 1,
      total: stats.sessions,
    });
  });

  const assignmentWhere = buildManagedAssignmentWhere({ courseIds, status: "archived" });
  await measure("آرشیو تکالیف (صفحه ۱)", () =>
    listManagedAssignments({ where: assignmentWhere.list, page: 1 })
  );
  await measure("تاریخچه تکالیف (صفحه ۱)", () =>
    listAssignmentHistory({ role: "ADMIN", actorId: 1, page: 1 })
  );
  await measure("گزارش‌ها (آمار)", () => reports.buildReportOverview({ courseIds }));
  await measure("گزارش‌ها (صفحه ۱ هنرجویان)", () =>
    reports.listReportStudents({ courseIds, page: 1 })
  );
}

async function main() {
  if (mode === "seed") {
    await seed();
  } else {
    await run();
  }
  await db.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await db.$disconnect();
  process.exit(1);
});
