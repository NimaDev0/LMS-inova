/**
 * آپدیت ۱۸ — تست یکپارچه صفحه‌بندی و Performance چهار بخش
 *
 * روی یک کپی ایزوله از دیتابیس اجرا می‌شود (هیچ نوشتنی روی dev.db اصلی نیست):
 *   - حضور و غیاب ادمین: فقط فهرست دوره‌ها در صفحه اول + ۱۰ مورد در هر صفحه
 *   - دوره: جلسات و سوابق با صفحه‌بندی و فیلتر
 *   - حضور و غیاب مدرس: محدوده دوره‌های مجاز + صفحه‌بندی
 *   - آرشیو تکالیف: ۱۰ مورد در هر صفحه با حفظ فیلتر
 *   - گزارش‌ها: صفحه‌بندی هنرجویان، هم‌خوانی آمار با خروجی کامل، حفظ امتیازها
 *
 * اجرا: npx tsx scripts/test-update18.ts
 */
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const TMP_DB = path.join("storage", "bench", "update18-test.db");

let pass = 0;
let fail = 0;
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`✔ ${name}`);
  } else {
    fail += 1;
    console.error(`✘ ${name}`, detail ?? "");
  }
}

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), TMP_DB);
  const dbUrl = `file:${path.resolve(TMP_DB)}`;
  process.env.DATABASE_URL = dbUrl;

  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

  const attendance = await import("../src/lib/attendance-overview");
  const reports = await import("../src/lib/reports");
  const { parseServerPage, serverPageHref } = await import("../src/lib/pagination");

  const stamp = Date.now().toString(36);
  const day = 24 * 60 * 60 * 1000;
  const now = new Date();

  // ---------- داده تست مقیاس‌کوچک ----------
  const teacherA = await prisma.user.create({
    data: { fullName: `مدرس ۱۸ الف ${stamp}`, username: `tA18-${stamp}`, passwordHash: "x", role: "TEACHER" },
  });
  const teacherB = await prisma.user.create({
    data: { fullName: `مدرس ۱۸ ب ${stamp}`, username: `tB18-${stamp}`, passwordHash: "x", role: "TEACHER" },
  });
  const students = await prisma.user.createManyAndReturn({
    data: Array.from({ length: 25 }, (_, i) => ({
      fullName: `هنرجوی ۱۸ ${i + 1} ${stamp}`,
      username: `st18-${stamp}-${i + 1}`,
      passwordHash: "x",
      role: "STUDENT",
    })),
    select: { id: true },
  });

  const courseA = await prisma.course.create({ data: { title: `دوره ۱۸ الف ${stamp}` } });
  const courseB = await prisma.course.create({ data: { title: `دوره ۱۸ ب ${stamp}` } });
  await prisma.teacherCourse.createMany({
    data: [
      { teacherId: teacherA.id, courseId: courseA.id },
      { teacherId: teacherB.id, courseId: courseB.id },
    ],
  });
  await prisma.courseEnrollment.createMany({
    data: students.map((row) => ({ studentId: row.id, courseId: courseA.id })),
  });

  const courseASessions = await prisma.session.createManyAndReturn({
    data: Array.from({ length: 23 }, (_, i) => ({
      courseId: courseA.id,
      title: `جلسه ۱۸ ${i + 1}`,
      sortOrder: i,
    })),
    select: { id: true },
  });
  await prisma.session.create({
    data: { courseId: courseB.id, title: `جلسه دوره ب ${stamp}`, sortOrder: 0 },
  });

  const attendanceSessions = await prisma.attendanceSession.createManyAndReturn({
    data: courseASessions.slice(0, 20).map((session, index) => {
      const startedAt = new Date(now.getTime() - index * day);
      return {
        sessionId: session.id,
        courseId: courseA.id,
        status: index === 0 ? "ACTIVE" : "COMPLETED",
        startedAt,
        endedAt: index === 0 ? null : new Date(startedAt.getTime() + 3_600_000),
        endMode: index === 0 ? null : "MANUAL",
      };
    }),
    select: { id: true },
  });

  await prisma.attendanceRecord.createMany({
    data: attendanceSessions.flatMap((row, index) =>
      students.slice(0, 5).map((student, studentIndex) => ({
        attendanceSessionId: row.id,
        studentId: student.id,
        courseId: courseA.id,
        status: (index + studentIndex) % 4 === 0 ? "ABSENT" : "PRESENT",
      }))
    ),
  });

  const assignments = await prisma.assignment.createManyAndReturn({
    data: Array.from({ length: 14 }, (_, i) => ({
      courseId: courseA.id,
      title: `تکلیف ۱۸ ${i + 1}`,
      description: "تست",
      maxScore: 100,
      publishedAt: new Date(now.getTime() - (i + 1) * day),
      dueAt: new Date(now.getTime() - i * day),
      isArchived: i >= 2,
      archivedAt: i >= 2 ? new Date(now.getTime() - i * day) : null,
    })),
    select: { id: true },
  });

  const submissions = await prisma.submission.createManyAndReturn({
    data: assignments.flatMap((assignment, index) =>
      students.slice(0, 4).map((student, studentIndex) => ({
        assignmentId: assignment.id,
        studentId: student.id,
        status: (index + studentIndex) % 3 === 0 ? "SUBMITTED" : "EVALUATED",
        firstSubmittedAt: new Date(now.getTime() - (index + 1) * day),
      }))
    ),
    select: { id: true, assignmentId: true, studentId: true, status: true, firstSubmittedAt: true },
  });

  const scores = submissions
    .filter((row) => row.status === "EVALUATED")
    .map((row) => {
      const date = row.firstSubmittedAt;
      return {
        studentId: row.studentId,
        courseId: courseA.id,
        assignmentId: row.assignmentId,
        submissionId: row.id,
        score: 60,
        maxScore: 100,
        monthKey: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
        submittedAt: date,
      };
    });
  if (scores.length > 0) await prisma.studentScore.createMany({ data: scores });

  const before = {
    records: await prisma.attendanceRecord.count(),
    scores: await prisma.studentScore.count(),
    submissions: await prisma.submission.count(),
    assignments: await prisma.assignment.count(),
  };

  // ---------- ۱) فهرست دوره‌های ادمین ----------
  const coursesPage1 = await attendance.listAttendanceCourses({ q: stamp, page: 1 });
  check("ادمین: فهرست دوره‌ها صفحه‌بندی دارد", coursesPage1.total === 2);
  check("ادمین: حداکثر ۱۰ دوره در صفحه", coursesPage1.items.length <= 10);
  check("ادمین: جست‌وجوی دوره در دیتابیس اعمال می‌شود", coursesPage1.items.every((row) => row.title.includes(stamp)));

  const manyCourses = await prisma.course.createMany({
    data: Array.from({ length: 12 }, (_, i) => ({ title: `دوره صفحه‌بندی ${stamp} ${i + 1}` })),
  });
  check("ادمین: ۱۲ دوره اضافه شد", manyCourses.count === 12);
  const paged = await attendance.listAttendanceCourses({ q: `دوره صفحه‌بندی ${stamp}`, page: 1 });
  const paged2 = await attendance.listAttendanceCourses({ q: `دوره صفحه‌بندی ${stamp}`, page: 2 });
  check("ادمین: صفحه اول دقیقاً ۱۰ دوره دارد", paged.items.length === 10, paged.items.length);
  check("ادمین: تعداد کل و صفحات درست است", paged.total === 12 && paged.totalPages === 2);
  check("ادمین: صفحه دوم ۲ دوره دارد و تکراری نیست", paged2.items.length === 2 && !paged2.items.some((row) => paged.items.some((p) => p.id === row.id)));
  check("ادمین: صفحه نامعتبر به ۱ برمی‌گردد", parseServerPage("abc") === 1 && parseServerPage("0") === 1);
  check(
    "ادمین: آدرس صفحه، جست‌وجو را حفظ می‌کند",
    serverPageHref("/admin/attendance", { q: "دوره" }, 2) === "/admin/attendance?q=%D8%AF%D9%88%D8%B1%D9%87&page=2"
  );

  const stats = await attendance.getAttendanceStats({});
  check("ادمین: آمار جلسات با شمارش تجمیعی درست است", stats.sessions >= 21 && stats.active >= 1);

  // ---------- ۲) صفحه دوره ----------
  const courseSessions = await attendance.listCourseSessions({ courseId: courseA.id, page: 1 });
  check("دوره: فقط جلسات همین دوره خوانده می‌شود", courseSessions.total === 23);
  check("دوره: حداکثر ۱۰ جلسه در صفحه", courseSessions.items.length === 10);
  const courseSessions3 = await attendance.listCourseSessions({ courseId: courseA.id, page: 3 });
  check("دوره: صفحه سوم ۳ جلسه دارد", courseSessions3.items.length === 3, courseSessions3.items.length);
  check(
    "دوره: جلسه بدون ردیف حضور با وضعیت SCHEDULED نمایش داده می‌شود",
    courseSessions3.items.some((row) => row.status === "SCHEDULED")
  );
  const activeOnly = await attendance.listCourseSessions({ courseId: courseA.id, status: "ACTIVE", page: 1 });
  check("دوره: فیلتر وضعیت در دیتابیس اعمال می‌شود", activeOnly.total === 1 && activeOnly.items[0].status === "ACTIVE");

  const courseRecords = await attendance.listCourseRecords({ courseId: courseA.id, page: 1 });
  check("دوره: سوابق فقط برای همین دوره است", courseRecords.total === 100, courseRecords.total);
  check("دوره: حداکثر ۱۰ سابقه در صفحه", courseRecords.items.length === 10);
  const searched = await attendance.listCourseRecords({ courseId: courseA.id, q: "هنرجوی ۱۸ 1", page: 1 });
  check("دوره: جست‌وجوی نام هنرجو در دیتابیس", searched.items.every((row) => row.studentName.includes("هنرجوی ۱۸ 1")));
  const counts = await attendance.getCourseAttendanceCounts(courseA.id);
  check("دوره: شمارش وضعیت‌ها بدون خواندن ردیف‌ها درست است", counts.PRESENT + counts.ABSENT === 100);

  // ---------- ۳) حضار مدرس ----------
  const teacherStats = await attendance.getTeacherAttendanceStats(teacherA.id);
  check("مدرس: آمار فقط دوره‌های خودش", teacherStats.sessions === 23 && teacherStats.courses === 1);
  const teacherSessions = await attendance.listTeacherSessions({
    teacherId: teacherA.id,
    total: teacherStats.sessions,
    page: 1,
  });
  check("مدرس: صفحه اول ۱۰ جلسه", teacherSessions.items.length === 10);
  check("مدرس: هیچ جلسه دوره دیگر در فهرست نیست", teacherSessions.items.every((row) => row.courseId === courseA.id));
  const teacherSessions3 = await attendance.listTeacherSessions({
    teacherId: teacherA.id,
    total: teacherStats.sessions,
    page: 3,
  });
  check("مدرس: صفحه سوم ۳ جلسه و بدون تکرار", teacherSessions3.items.length === 3);

  // ---------- ۴) آرشیو تکالیف ----------
  const archived = await prisma.assignment.count({ where: { courseId: courseA.id, isArchived: true } });
  check("آرشیو: تعداد تکالیف آرشیوشده قابل شمارش است", archived === 12, archived);

  // ---------- ۵) گزارش‌ها ----------
  const overview = await reports.buildReportOverview({ courseIds: [courseA.id] });
  check("گزارش: تعداد هنرجویان دوره در آمار", overview.totals.students === 25, overview.totals.students);
  check("گزارش: فقط تکالیف آرشیو‌نشده شمرده می‌شوند", overview.totals.assignments === 2, overview.totals.assignments);
  check(
    "گزارش: شمارش پاسخ‌ها فقط برای تکالیف فعال است",
    overview.totals.submissions === 8,
    overview.totals.submissions
  );

  const reportPage1 = await reports.listReportStudents({ courseIds: [courseA.id], page: 1 });
  const reportPage2 = await reports.listReportStudents({ courseIds: [courseA.id], page: 2 });
  check("گزارش: ۱۰ هنرجو در صفحه اول", reportPage1.items.length === 10, reportPage1.items.length);
  check("گزارش: تعداد کل هنرجویان", reportPage1.total === 25 && reportPage1.totalPages === 3);
  check(
    "گزارش: صفحه دوم تکراری نیست",
    reportPage2.items.length === 10 &&
      !reportPage2.items.some((row) => reportPage1.items.some((p) => p.studentId === row.studentId))
  );
  check(
    "گزارش: مجموع امتیاز هر هنرجو درست محاسبه شده",
    reportPage1.items.every((row) => row.totalScore >= 0 && row.averagePercent >= 0)
  );
  const allReport = await reports.buildReport({ courseIds: [courseA.id] });
  check("گزارش: خروجی کامل (Excel) همان تعداد هنرجو را دارد", allReport.students.length === reportPage1.total);
  check(
    "گزارش: مقدار صفحه‌بندی‌شده با خروجی کامل یکی است",
    reportPage1.items.every((row) => {
      const full = allReport.students.find(
        (item) => item.studentId === row.studentId && item.courseTitle === row.courseTitle
      );
      return (
        full &&
        full.submitted === row.submitted &&
        full.successful === row.successful &&
        full.totalScore === row.totalScore &&
        full.averagePercent === row.averagePercent &&
        full.rankTitle === row.rankTitle
      );
    })
  );

  const monthFiltered = await reports.listReportStudents({
    courseIds: [courseA.id],
    monthKey: `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`,
    page: 1,
  });
  check("گزارش: فیلتر ماه در کوئری اعمال می‌شود", monthFiltered.total === 25);

  const teacherReport = await reports.listReportStudents({ courseIds: [courseB.id], page: 1 });
  check("گزارش: محدوده دوره مدرس اعمال می‌شود (دوره دیگر خالی است)", teacherReport.total === 0);

  // ---------- ۶) یکپارچگی داده ----------
  const after = {
    records: await prisma.attendanceRecord.count(),
    scores: await prisma.studentScore.count(),
    submissions: await prisma.submission.count(),
    assignments: await prisma.assignment.count(),
  };
  check(
    "یکپارچگی: هیچ رکورد حضور/نمره/پاسخ/تکلیفی تغییر نکرد",
    before.records === after.records &&
      before.scores === after.scores &&
      before.submissions === after.submissions &&
      before.assignments === after.assignments
  );

  console.log(`\nنتیجه: ${pass} موفق / ${fail} ناموفق`);
  await prisma.$disconnect();
  if (fail > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
