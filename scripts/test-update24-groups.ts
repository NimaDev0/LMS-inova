/**
 * آپدیت ۲۴ — تست جداسازی گروه‌ها و صفحه‌بندی/دامنه
 *
 *   npx tsx scripts/test-update24-groups.ts
 *
 * روی کپی ایزوله `prisma/dev.db` اجرا می‌شود و در پایان فایل موقت را پاک می‌کند.
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.join("storage", "bench", "update24-groups-test.db");

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`✔ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.error(`✘ ${name}`, detail ?? "");
  }
}

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), TMP_DB);
  process.env.DATABASE_URL = `file:${path.resolve(TMP_DB)}`;

  const { db } = await import("../src/lib/db");
  const groups = await import("../src/lib/course-groups");
  const teacherContent = await import("../src/lib/teacher-content");
  const attendance = await import("../src/lib/attendance-overview");
  const assignments = await import("../src/lib/assignment-admin");
  const reports = await import("../src/lib/reports");
  const tickets = await import("../src/lib/ticket-inbox");
  const competitions = await import("../src/lib/competitions");
  const audit = await import("../src/lib/audit");

  const stamp = Date.now().toString(36);
  const marker = `zzg24-${stamp}`;

  try {
  const admin = await db.user.create({
    data: {
      fullName: `ادمین ${marker}`,
      username: `admin24-${marker}`,
      passwordHash: "x",
      role: "ADMIN",
    },
  });
  const teacherAC = await db.user.create({
    data: {
      fullName: `مدرس A1+C1 ${marker}`,
      username: `t24ac-${marker}`,
      passwordHash: "x",
      role: "TEACHER",
    },
  });
  const teacherB = await db.user.create({
    data: {
      fullName: `مدرس B1 ${marker}`,
      username: `t24b-${marker}`,
      passwordHash: "x",
      role: "TEACHER",
    },
  });

  const courseA = await db.course.create({
    data: {
      title: `دوره A ${marker}`,
      groups: {
        create: [
        { letter: "A", term: 1, code: "A1" },
        { letter: "A", term: 2, code: "A2" },
        ],
      },
    },
    include: { groups: true },
  });
  const groupA1 = courseA.groups.find((g) => g.code === "A1")!;
  const groupA2 = courseA.groups.find((g) => g.code === "A2")!;
  const courseC = await db.course.create({
    data: { title: `دوره C ${marker}`, groups: { create: [{ letter: "C", term: 1, code: "C1" }] } },
    include: { groups: true },
  });
  const groupC1 = courseC.groups[0]!;
  const courseB = await db.course.create({
    data: { title: `دوره B ${marker}`, groups: { create: [{ letter: "B", term: 1, code: "B1" }] } },
    include: { groups: true },
  });
  const groupB1 = courseB.groups[0]!;

  await db.teacherCourse.createMany({
    data: [
      { teacherId: teacherAC.id, courseId: courseA.id, groupId: groupA1.id },
      { teacherId: teacherAC.id, courseId: courseC.id, groupId: groupC1.id },
      { teacherId: teacherB.id, courseId: courseB.id, groupId: groupB1.id },
    ],
  });

  const makeStudent = async (label: string) =>
    db.user.create({
      data: {
        fullName: `هنرجو ${label} ${marker}`,
        username: `s24-${label}-${marker}`,
        passwordHash: "x",
        role: "STUDENT",
      },
    });

  const studentA1 = await makeStudent("a1");
  const studentA2 = await makeStudent("a2");
  const studentC1 = await makeStudent("c1");
  const studentB1 = await makeStudent("b1");
  const bulkA1 = [];
  for (let i = 0; i < 22; i += 1) bulkA1.push(await makeStudent(`a1-${i}`));

  await db.courseEnrollment.createMany({
    data: [
      { studentId: studentA1.id, courseId: courseA.id, groupId: groupA1.id },
      { studentId: studentA2.id, courseId: courseA.id, groupId: groupA2.id },
      { studentId: studentC1.id, courseId: courseC.id, groupId: groupC1.id },
      { studentId: studentB1.id, courseId: courseB.id, groupId: groupB1.id },
      ...bulkA1.map((student) => ({
        studentId: student.id,
        courseId: courseA.id,
        groupId: groupA1.id,
      })),
    ],
  });

  // ---------- ۱) ثبت‌نام بدون گروه ----------
  const validCourses = [{ id: courseA.id, title: courseA.title }];
  const groupRows = [{ id: groupA1.id, courseId: courseA.id }];
  const missingGroup = groups.resolveEnrollmentGrouping({
    courses: validCourses,
    groups: groupRows,
    selections: [{ courseId: courseA.id, groupId: null }],
  });
  check("ثبت‌نام بدون گروه رد می‌شود", Boolean(missingGroup.error));

  const wrongGroup = groups.resolveEnrollmentGrouping({
    courses: validCourses,
    groups: [{ id: groupB1.id, courseId: courseB.id }],
    selections: [{ courseId: courseA.id, groupId: groupB1.id }],
  });
  check("گروه متعلق به دوره دیگر رد می‌شود", Boolean(wrongGroup.error));

  const validGrouping = groups.resolveEnrollmentGrouping({
    courses: validCourses,
    groups: groupRows,
    selections: [{ courseId: courseA.id, groupId: groupA1.id }],
  });
  check("ثبت‌نام با گروه معتبر پذیرفته می‌شود", validGrouping.rows?.length === 1);

  // ---------- ۲) یک ثبت‌نام در هر دوره ----------
  let duplicateRejected = false;
  try {
    await db.courseEnrollment.create({
      data: { studentId: studentA1.id, courseId: courseA.id, groupId: groupA2.id },
    });
  } catch {
    duplicateRejected = true;
  }
  check("دو ثبت‌نام از یک دوره برای یک هنرجو ممکن نیست", duplicateRejected);

  // ---------- ۳) انتقال گروه + حفظ سابقه + لاگ ----------
  const sessionA1 = await db.session.create({
    data: { courseId: courseA.id, groupId: groupA1.id, title: `جلسه A1 ${marker}` },
  });
  const attSessionA1 = await db.attendanceSession.create({
    data: { courseId: courseA.id, groupId: groupA1.id, sessionId: sessionA1.id },
  });
  await db.attendanceRecord.create({
    data: {
      attendanceSessionId: attSessionA1.id,
      courseId: courseA.id,
      groupId: groupA1.id,
      studentId: studentA1.id,
      status: "PRESENT",
    },
  });
  const transferEnrollment = await db.courseEnrollment.findFirstOrThrow({
    where: { studentId: studentA1.id, courseId: courseA.id },
  });
  await db.courseEnrollment.update({
    where: { id: transferEnrollment.id },
    data: { groupId: groupA2.id },
  });
  const keptRecord = await db.attendanceRecord.findFirst({
    where: { studentId: studentA1.id, courseId: courseA.id },
    select: { groupId: true },
  });
  check("انتقال A1→A2 سابقه حضور A1 را حفظ می‌کند", keptRecord?.groupId === groupA1.id);

  await audit.writeAudit({
    actor: admin,
    action: "STUDENT_GROUP_TRANSFERRED",
    entityType: "CourseEnrollment",
    entityId: transferEnrollment.id,
    details: {
      studentId: studentA1.id,
      courseId: courseA.id,
      groupId: groupA2.id,
      fromGroupId: groupA1.id,
      toGroupId: groupA2.id,
    },
  });
  const auditRow = await db.auditLog.findFirst({
    where: { action: "STUDENT_GROUP_TRANSFERRED", entityId: transferEnrollment.id },
    orderBy: { id: "desc" },
  });
  check(
    "لاگ انتقال شامل fromGroupId/toGroupId/groupId است",
    Boolean(auditRow) &&
      auditRow!.details.includes(`"groupId":${groupA2.id}`) &&
      auditRow!.details.includes(`"fromGroupId":${groupA1.id}`)
  );

  // بازگرداندن هنرجو برای تست‌های فهرست
  await db.courseEnrollment.update({
    where: { id: transferEnrollment.id },
    data: { groupId: groupA1.id },
  });

  // ---------- ۴) دامنه مرکزی مدرس ----------
  const pairsAC = await groups.getTeacherGroupPairs(teacherAC.id);
  check(
    "مدرس A1+C1 هر دو گروه را دارد",
    pairsAC.some((p) => p.groupId === groupA1.id) && pairsAC.some((p) => p.groupId === groupC1.id)
  );
  check(
    "دامنه مرکزی مدرس B1 را شامل نمی‌شود",
    !pairsAC.some((p) => p.groupId === groupB1.id)
  );

  // ---------- ۵) صفحه‌بندی هنرجویان مدرس ----------
  const page1 = await teacherContent.loadTeacherStudentsPage({ teacherId: teacherAC.id, page: 1 });
  const page2 = await teacherContent.loadTeacherStudentsPage({ teacherId: teacherAC.id, page: 2 });
  const page3 = await teacherContent.loadTeacherStudentsPage({ teacherId: teacherAC.id, page: 3 });
  const page4 = await teacherContent.loadTeacherStudentsPage({ teacherId: teacherAC.id, page: 4 });
  check(
    "صفحه اول دقیقاً ۱۰ هنرجو دارد",
    page1.items.length === 10,
    page1.items.length
  );
  check("صفحه دوم دقیقاً ۱۰ هنرجو دارد", page2.items.length === 10, page2.items.length);
  const ids123 = [...page1.items, ...page2.items, ...page3.items].map((row) => row.id);
  check(
    "صفحه‌ها تکراری ندارند",
    new Set(ids123).size === ids123.length,
    `${ids123.length} rows`
  );
  check(
    "صفحه سوم باقی‌مانده را برمی‌گرداند",
    page3.items.length === page1.total - 20,
    `${page3.items.length} / total ${page1.total}`
  );
  check(
    "صفحه چهارم به آخرین صفحه معتبر محدود می‌شود",
    page4.page === page3.page && page4.items.length === page3.items.length
  );
  check(
    "هنرجوی B1 در فهرست مدرس A1+C1 نیست",
    !ids123.includes(studentB1.id) && !ids123.includes(studentA2.id)
  );
  check(
    "هنرجوی A1 و C1 در فهرست مدرس A1+C1 هستند",
    ids123.includes(studentA1.id) && ids123.includes(studentC1.id)
  );
  const teacherBStudents = await teacherContent.loadTeacherStudentsPage({
    teacherId: teacherB.id,
    page: 1,
  });
  check(
    "مدرس B1 فقط هنرجوی B1 را می‌بیند",
    teacherBStudents.total === 1 && teacherBStudents.items[0]?.id === studentB1.id,
    teacherBStudents.total
  );

  // ---------- ۶) جلسات و حضور ----------
  const sessionA2 = await db.session.create({
    data: { courseId: courseA.id, groupId: groupA2.id, title: `جلسه A2 ${marker}` },
  });
  const teacherSessions = await teacherContent.loadTeacherSessionsPage({
    teacherId: teacherAC.id,
    page: 1,
  });
  const sessionIds = teacherSessions.items.map((row) => row.id);
  check(
    "جلسه A2 در فهرست جلسات مدرس A1 نیست",
    !sessionIds.includes(sessionA2.id) && sessionIds.includes(sessionA1.id)
  );
  const courseSessionsA1 = await attendance.listCourseSessions({
    courseId: courseA.id,
    groupIds: [groupA1.id],
    page: 1,
  });
  check(
    "حضور و غیاب A1 فقط جلسات A1 را می‌آورد",
    courseSessionsA1.items.length === 1 &&
      courseSessionsA1.items[0]?.sessionId === sessionA1.id
  );
  const countsA1 = await attendance.getCourseAttendanceCounts(courseA.id, [groupA1.id]);
  const countsA2 = await attendance.getCourseAttendanceCounts(courseA.id, [groupA2.id]);
  check(
    "آمار حضور A1 فقط رکورد A1 را می‌شمارد",
    countsA1.PRESENT === 1 && countsA2.PRESENT === 0,
    { countsA1, countsA2 }
  );

  // ---------- ۷) تکالیف ----------
  const assignmentA1 = await db.assignment.create({
    data: {
      courseId: courseA.id,
      groupId: groupA1.id,
      title: `تکلیف A1 ${marker}`,
      maxScore: 100,
      dueAt: new Date(Date.now() + 86400000),
    },
  });
  const assignmentA2 = await db.assignment.create({
    data: {
      courseId: courseA.id,
      groupId: groupA2.id,
      title: `تکلیف A2 ${marker}`,
      maxScore: 100,
      dueAt: new Date(Date.now() + 86400000),
    },
  });
  const assignmentB1 = await db.assignment.create({
    data: {
      courseId: courseB.id,
      groupId: groupB1.id,
      title: `تکلیف B1 ${marker}`,
      maxScore: 100,
      dueAt: new Date(Date.now() + 86400000),
    },
  });
  const acGroupIds = await groups.getTeacherGroupIds(teacherAC.id);
  const whereAC = assignments.buildManagedAssignmentWhere({
    courseIds: [courseA.id, courseC.id],
    groupIds: acGroupIds,
    status: "all",
  });
  const acAssignments = await db.assignment.findMany({ where: whereAC.list, select: { id: true } });
  const acIds = acAssignments.map((row) => row.id);
  check(
    "فهرست تکالیف مدرس فقط A1 را دارد (نه A2/B1)",
    acIds.includes(assignmentA1.id) &&
      !acIds.includes(assignmentA2.id) &&
      !acIds.includes(assignmentB1.id)
  );

  // ---------- ۸) گزارش‌ها ----------
  const overview = await reports.buildReportOverview({
    courseIds: [courseA.id, courseC.id],
    groupIds: [groupA1.id],
  });
  check(
    "گزارش گروه A1 فقط هنرجویان A1 را می‌شمارد",
    overview.totals.students === 23,
    overview.totals.students
  );
  const reportPage = await reports.listReportStudents({
    courseIds: [courseA.id, courseC.id],
    groupIds: [groupA1.id],
    page: 1,
  });
  check(
    "گزارش صفحه‌بندی‌شده فقط هنرجویان A1 را دارد",
    reportPage.items.every((row) => row.studentId !== studentA2.id && row.studentId !== studentB1.id)
  );

  // ---------- ۹) تیکت‌ها ----------
  await db.ticket.createMany({
    data: [
      { studentId: studentA1.id, courseId: courseA.id, teacherId: teacherAC.id, subject: `t-A1 ${marker}` },
      { studentId: studentB1.id, courseId: courseB.id, teacherId: teacherB.id, subject: `t-B1 ${marker}` },
    ],
  });
  const ticketCountAC = await db.ticket.count({
    where: { ...groups.teacherTicketScopeWhere(teacherAC.id), ...tickets.inboxVisibilityFilter(teacherAC.id) },
  });
  const ticketCountB = await db.ticket.count({
    where: { ...groups.teacherTicketScopeWhere(teacherB.id), ...tickets.inboxVisibilityFilter(teacherB.id) },
  });
  check("مدرس A1+C1 فقط تیکت دانشجوی گروه خودش را می‌شمارد", ticketCountAC === 1, ticketCountAC);
  check("مدرس B1 فقط تیکت B1 را می‌شمارد", ticketCountB === 1, ticketCountB);

  // ---------- ۱۰) مسابقات با فیلتر گروه ----------
  const now = new Date();
  await db.competition.createMany({
    data: [
      {
        title: `مسابقه A1 ${marker}`,
        organizerId: teacherAC.id,
        organizerName: teacherAC.fullName,
        organizerRole: "TEACHER",
        audienceType: "COURSE",
        courseId: courseA.id,
        groupId: groupA1.id,
        startsAt: new Date(now.getTime() - 60000),
        endsAt: new Date(now.getTime() + 3600000),
        status: "ACTIVE",
      },
      {
        title: `مسابقه B1 ${marker}`,
        organizerId: teacherB.id,
        organizerName: teacherB.fullName,
        organizerRole: "TEACHER",
        audienceType: "COURSE",
        courseId: courseB.id,
        groupId: groupB1.id,
        startsAt: new Date(now.getTime() - 60000),
        endsAt: new Date(now.getTime() + 3600000),
        status: "ACTIVE",
      },
    ],
  });
  const compA1 = await competitions.listStaffCompetitionsPage(
    admin as never,
    { groupId: groupA1.id, status: "ALL" },
    { page: 1, pageSize: 10 }
  );
  check(
    "فیلتر گروه مسابقات فقط مسابقه همان گروه را برمی‌گرداند",
    compA1.items.every((row) => row.groupId === groupA1.id) &&
      compA1.items.some((row) => row.title.includes(marker))
  );

  // ---------- ۱۱) آمار داشبورد مدرس ----------
  const distinctAC = await db.courseEnrollment.findMany({
    where: { groupId: { in: acGroupIds } },
    select: { studentId: true },
    distinct: ["studentId"],
  });
  const activeAC = await db.assignment.count({
    where: { groupId: { in: acGroupIds }, isActive: true, isArchived: false, publishedAt: { lte: new Date() } },
  });
  check("شمارنده هنرجوی داشبورد فقط گروه‌های مدرس را می‌شمارد", distinctAC.length === page1.total, distinctAC.length);
  check("شمارنده تکلیف داشبورد فقط گروه‌های مدرس را می‌شمارد", activeAC === 1, activeAC);
} finally {
  try {
    const { db } = await import("../src/lib/db");
    await db.$disconnect();
  } catch {
    // اتصال برقرار نشده بود
  }
  await fs.rm(TMP_DB, { force: true });
  await fs.rm(`${TMP_DB}-journal`, { force: true });
  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.error("تست‌های ناموفق:", failures.join(" | "));
    process.exitCode = 1;
  }
}
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
