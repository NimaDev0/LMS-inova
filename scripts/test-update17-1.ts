/**
 * آپدیت ۱۷.۱ — تست‌های یکپارچه Audit Log حضور و غیاب و مدیریت تکالیف
 *
 * روی یک کپی ایزوله از دیتابیس اجرا می‌شود (هیچ تستی روی dev.db اصلی نمی‌نویسد).
 * هدف:
 *   - صفحه‌بندی واقعی ۱۰ رکوردی سمت سرور (تعداد کل + skip/take)
 *   - حفظ فیلتر/جست‌وجو در آدرس صفحه‌بندی
 *   - حذف تکی/گروهی Audit Log بدون تغییر AttendanceRecord/AttendanceSession
 *   - حذف تکلیف با کنترل وابستگی (پاسخ/نمره/سابقه/فایل) و گزارش دلیل
 *   - حفظ امتیازها، ارزیابی‌ها، Badgeها و محدوده دسترسی مدرس (ضد IDOR)
 *
 * اجرا:  npx tsx scripts/test-update17-1.ts
 */
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const TMP_DB = path.join("storage", "bench", "update17-1-test.db");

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

  const {
    listAttendanceAuditLog,
    deleteAttendanceAuditLogRows,
    parseAttendanceAuditPage,
    clampAttendanceAuditPage,
  } = await import("../src/lib/attendance-audit-log");
  const { attendanceAuditHref, ATTENDANCE_AUDIT_PAGE_SIZE } = await import(
    "../src/lib/attendance-audit-shared"
  );
  const {
    listManagedAssignments,
    getAssignmentSummary,
    buildManagedAssignmentWhere,
    deleteAssignments,
    parseAssignmentPage,
  } = await import("../src/lib/assignment-admin");
  const { assignmentPageHref, ASSIGNMENT_PAGE_SIZE, parseManagedAssignmentStatus } =
    await import("../src/lib/assignment-admin-shared");

  const stamp = Date.now().toString(36);
  const now = new Date();
  const day = 24 * 60 * 60 * 1000;

  // ---------- داده‌های تست ----------
  const teacherA = await prisma.user.create({
    data: { fullName: "مدرس الف ۱۷.۱", username: `tA171-${stamp}`, passwordHash: "x", role: "TEACHER" },
  });
  const teacherB = await prisma.user.create({
    data: { fullName: "مدرس ب ۱۷.۱", username: `tB171-${stamp}`, passwordHash: "x", role: "TEACHER" },
  });
  const admin = await prisma.user.create({
    data: { fullName: "مدیر تست ۱۷.۱", username: `admin171-${stamp}`, passwordHash: "x", role: "ADMIN" },
  });
  const students = await Promise.all(
    [1, 2, 3].map((index) =>
      prisma.user.create({
        data: {
          fullName: `هنرجوی تست ${index} ۱۷.۱`,
          username: `st171-${stamp}-${index}`,
          passwordHash: "x",
          role: "STUDENT",
        },
      })
    )
  );
  const student = students[0];

  const courseA = await prisma.course.create({ data: { title: `دوره الف ۱۷.۱ ${stamp}` } });
  const courseB = await prisma.course.create({ data: { title: `دوره ب ۱۷.۱ ${stamp}` } });
  await prisma.teacherCourse.create({ data: { teacherId: teacherA.id, courseId: courseA.id } });
  await prisma.teacherCourse.create({ data: { teacherId: teacherB.id, courseId: courseB.id } });
  await prisma.courseEnrollment.createMany({
    data: students.map((row) => ({ studentId: row.id, courseId: courseA.id })),
  });

  // ---------- حضور و غیاب ----------
  const session = await prisma.session.create({
    data: { courseId: courseA.id, title: "جلسه تست", sortOrder: 0 },
  });
  const attendanceSession = await prisma.attendanceSession.create({
    data: {
      sessionId: session.id,
      courseId: courseA.id,
      status: "COMPLETED",
      startedAt: now,
      endedAt: new Date(now.getTime() + 60 * 60 * 1000),
      endMode: "MANUAL",
    },
  });
  const attendanceRecords = await Promise.all(
    ["PRESENT", "ABSENT", "LATE"].map((status, index) =>
      prisma.attendanceRecord.create({
        data: {
          attendanceSessionId: attendanceSession.id,
          studentId: students[index].id,
          courseId: courseA.id,
          status,
          source: "MANUAL",
          recordedAt: now,
        },
      })
    )
  );

  const actions = ["SESSION_STARTED", "RECORD_CHANGED", "QR_ROTATED"];
  for (let i = 0; i < 15; i++) {
    await prisma.attendanceAuditLog.create({
      data: {
        attendanceSessionId: attendanceSession.id,
        courseId: courseA.id,
        actorId: teacherA.id,
        actorName: teacherA.fullName,
        actorRole: "TEACHER",
        action: actions[i % actions.length],
        studentId: i % 3 === 0 ? student.id : null,
        studentName: i % 3 === 0 ? student.fullName : null,
        previousStatus: i % 3 === 1 ? "UNRECORDED" : null,
        newStatus: i % 3 === 1 ? "PRESENT" : null,
        details: `مورد شماره ${i}`,
        createdAt: new Date(now.getTime() - i * 1000),
      },
    });
  }

  // ---------- تکالیف ----------
  const assignmentIds: number[] = [];
  for (let i = 0; i < 12; i++) {
    const upcoming = i === 0;
    const closed = i === 1 || i === 2;
    const assignment = await prisma.assignment.create({
      data: {
        courseId: courseA.id,
        title: `تکلیف شماره ${i} ${stamp}`,
        description: `توضیح تکلیف ${i}`,
        maxScore: 20,
        publishedAt: upcoming ? new Date(now.getTime() + 5 * day) : new Date(now.getTime() - 10 * day),
        dueAt: closed ? new Date(now.getTime() - 2 * day) : new Date(now.getTime() + 5 * day),
        createdById: teacherA.id,
      },
    });
    assignmentIds.push(assignment.id);
  }

  const archived = await prisma.assignment.create({
    data: {
      courseId: courseA.id,
      title: `تکلیف آرشیوشده ${stamp}`,
      maxScore: 20,
      publishedAt: new Date(now.getTime() - 40 * day),
      dueAt: new Date(now.getTime() - 30 * day),
      isArchived: true,
      isActive: false,
      archivedAt: now,
      archivedById: teacherA.id,
      createdById: teacherA.id,
    },
  });

  const otherCourseAssignment = await prisma.assignment.create({
    data: {
      courseId: courseB.id,
      title: `تکلیف دوره ب ${stamp}`,
      maxScore: 20,
      publishedAt: new Date(now.getTime() - 5 * day),
      dueAt: new Date(now.getTime() + 5 * day),
      createdById: teacherB.id,
    },
  });

  // تکلیف دارای پاسخ + ارزیابی + نمره
  const submittedAssignment = await prisma.assignment.create({
    data: {
      courseId: courseA.id,
      title: `تکلیف دارای پاسخ ${stamp}`,
      maxScore: 20,
      publishedAt: new Date(now.getTime() - 6 * day),
      dueAt: new Date(now.getTime() + 4 * day),
      createdById: teacherA.id,
    },
  });
  const submission = await prisma.submission.create({
    data: { assignmentId: submittedAssignment.id, studentId: student.id, status: "EVALUATED" },
  });
  const version = await prisma.submissionVersion.create({
    data: { submissionId: submission.id, versionNo: 1, note: "نسخه اول" },
  });
  const evaluation = await prisma.submissionEvaluation.create({
    data: {
      submissionId: submission.id,
      versionId: version.id,
      score: 18,
      maxScore: 20,
      feedback: "خوب",
      evaluatorId: teacherA.id,
      evaluatorName: teacherA.fullName,
    },
  });
  await prisma.studentScore.create({
    data: {
      studentId: student.id,
      courseId: courseA.id,
      assignmentId: submittedAssignment.id,
      submissionId: submission.id,
      evaluationId: evaluation.id,
      score: 18,
      maxScore: 20,
      monthKey: "2026-12",
      submittedAt: now,
    },
  });
  await prisma.scoreHistory.create({
    data: {
      studentId: student.id,
      courseId: courseA.id,
      assignmentId: submittedAssignment.id,
      newScore: 18,
      action: "EVALUATE",
      evaluatorId: teacherA.id,
      evaluatorName: teacherA.fullName,
    },
  });

  // تکلیف دارای فقط فایل راهنما
  const attachmentAssignment = await prisma.assignment.create({
    data: {
      courseId: courseA.id,
      title: `تکلیف دارای فایل ${stamp}`,
      maxScore: 10,
      publishedAt: new Date(now.getTime() - 3 * day),
      dueAt: new Date(now.getTime() + 3 * day),
      createdById: teacherA.id,
      attachments: {
        create: {
          originalName: "guide.pdf",
          storedName: "guide.pdf",
          filePath: "uploads/assignments/test/guide.pdf",
          mimeType: "application/pdf",
          fileSize: 1024,
        },
      },
    },
  });

  // تکلیف دارای فقط سابقه امتیاز (بدون پاسخ فعلی)
  const historyOnlyAssignment = await prisma.assignment.create({
    data: {
      courseId: courseA.id,
      title: `تکلیف دارای سابقه امتیاز ${stamp}`,
      maxScore: 10,
      publishedAt: new Date(now.getTime() - 3 * day),
      dueAt: new Date(now.getTime() + 3 * day),
      createdById: teacherA.id,
    },
  });
  await prisma.scoreHistory.create({
    data: {
      studentId: student.id,
      courseId: courseA.id,
      assignmentId: historyOnlyAssignment.id,
      previousScore: 5,
      newScore: 0,
      action: "EXCLUDE",
      evaluatorId: admin.id,
      evaluatorName: admin.fullName,
    },
  });

  const badgeCountBefore = await prisma.gamificationBadge.count();
  const studentBadgeCountBefore = await prisma.studentBadge.count();
  const attendanceRecordCountBefore = await prisma.attendanceRecord.count();
  const attendanceSessionCountBefore = await prisma.attendanceSession.count();
  const submissionCountBefore = await prisma.submission.count();
  const evaluationCountBefore = await prisma.submissionEvaluation.count();
  const scoreCountBefore = await prisma.studentScore.count();
  const scoreHistoryCountBefore = await prisma.scoreHistory.count();
  const scoreSumBefore = await prisma.studentScore.aggregate({ _sum: { score: true } });

  // ================= ۱) Audit Log حضور و غیاب =================
  const auditPage1 = await listAttendanceAuditLog({ courseId: courseA.id, page: 1 });
  const auditPage2 = await listAttendanceAuditLog({ courseId: courseA.id, page: 2 });
  check("Audit حضور: صفحه ۱ دقیقاً ۱۰ رکورد", auditPage1.items.length === ATTENDANCE_AUDIT_PAGE_SIZE);
  check("Audit حضور: صفحه ۲ دقیقاً ۵ رکورد", auditPage2.items.length === 5);
  check("Audit حضور: شمارش کل = ۱۵", auditPage1.total === 15, auditPage1.total);
  check(
    "Audit حضور: بدون رکورد تکراری بین دو صفحه",
    new Set([...auditPage1.items, ...auditPage2.items].map((item) => item.id)).size === 15
  );
  check("Audit حضور: تعداد صفحات = ۲", auditPage1.totalPages === 2);

  const auditFiltered = await listAttendanceAuditLog({
    courseId: courseA.id,
    sessionId: session.id,
    q: "هنرجوی تست",
    page: 1,
  });
  check("Audit حضور: فیلتر جست‌وجو در دیتابیس اعمال می‌شود", auditFiltered.total === 5, auditFiltered.total);

  const href = attendanceAuditHref(
    "/admin/attendance",
    { aq: "ali", courseId: "3", sessionId: "7", status: "PRESENT" },
    2
  );
  check(
    "Audit حضور: آدرس صفحه، فیلترها و جست‌وجو را حفظ می‌کند",
    href.includes("aq=ali") &&
      href.includes("courseId=3") &&
      href.includes("sessionId=7") &&
      href.includes("status=PRESENT") &&
      href.includes("auditPage=2"),
    href
  );
  check("Audit حضور: صفحه نامعتبر به ۱ برمی‌گردد", parseAttendanceAuditPage("abc") === 1);
  check("Audit حضور: صفحه بزرگ به آخرین صفحه محدود می‌شود", clampAttendanceAuditPage(99, 2) === 2);

  const nonAdminDelete = await deleteAttendanceAuditLogRows({
    actor: teacherA,
    ids: [auditPage1.items[0].id],
    operation: "single",
  });
  check("Audit حضور: مدرس اجازه حذف ندارد", Boolean(nonAdminDelete.error));

  const toDelete = auditPage1.items.slice(0, 3).map((item) => item.id);
  const auditDelete = await deleteAttendanceAuditLogRows({
    actor: admin,
    ids: toDelete,
    operation: "bulk",
  });
  check("Audit حضور: حذف گروهی ۳ رکورد انجام شد", auditDelete.deleted === 3, auditDelete);

  const auditAfterDelete = await listAttendanceAuditLog({ courseId: courseA.id, page: 1 });
  check("Audit حضور: شمارش کل به ۱۲ رسید", auditAfterDelete.total === 12, auditAfterDelete.total);
  check(
    "Audit حضور: حذف سابقه، وضعیت واقعی هنرجویان را تغییر نداد",
    (await prisma.attendanceRecord.count()) === attendanceRecordCountBefore
  );
  check(
    "Audit حضور: حذف سابقه، جلسات حضور را تغییر نداد",
    (await prisma.attendanceSession.count()) === attendanceSessionCountBefore
  );
  check(
    "Audit حضور: وضعیت تک‌تک رکوردها دست‌نخورده است",
    (await prisma.attendanceRecord.findMany({ where: { id: { in: attendanceRecords.map((r) => r.id) } } }))
      .map((r) => r.status)
      .sort()
      .join(",") === "ABSENT,LATE,PRESENT"
  );
  const deletionSettings = await prisma.appSetting.count({
    where: { key: { startsWith: "attendance.audit.deletion." } },
  });
  check("Audit حضور: سابقه حذف در AppSetting ثبت شد", deletionSettings >= 1, deletionSettings);

  // ================= ۲) فهرست تکالیف =================
  const whereA = buildManagedAssignmentWhere({
    courseIds: [courseA.id],
    courseId: courseA.id,
    status: "all",
  });
  const listAll = await listManagedAssignments({ where: whereA.list, page: 1 });
  check(
    "تکالیف: صفحه ۱ دقیقاً ۱۰ تکلیف (بدون آرشیو)",
    listAll.items.length === ASSIGNMENT_PAGE_SIZE,
    listAll.items.length
  );
  check("تکالیف: شمارش کل غیرآرشیو = ۱۵", listAll.total === 15, listAll.total);
  const listPage2 = await listManagedAssignments({ where: whereA.list, page: 2 });
  check("تکالیف: صفحه ۲ شامل ۵ تکلیف", listPage2.items.length === 5, listPage2.items.length);
  check("تکالیف: تعداد صفحات = ۲", listAll.totalPages === 2);
  check(
    "تکالیف: هیچ تکلیف تکراری بین دو صفحه نیست",
    new Set([...listAll.items, ...listPage2.items].map((item) => item.id)).size === 15
  );

  const openWhere = buildManagedAssignmentWhere({
    courseIds: [courseA.id],
    courseId: courseA.id,
    status: "open",
  });
  const openList = await listManagedAssignments({ where: openWhere.list, page: 1 });
  check("تکالیف: فیلتر وضعیت «فعال» سمت دیتابیس ≈ ۱۰", openList.total >= 10, openList.total);

  const upcomingWhere = buildManagedAssignmentWhere({
    courseIds: [courseA.id],
    courseId: courseA.id,
    status: "upcoming",
  });
  const upcomingList = await listManagedAssignments({ where: upcomingWhere.list, page: 1 });
  check("تکالیف: فیلتر «در انتظار انتشار» فقط ۱ مورد", upcomingList.total === 1, upcomingList.total);

  const closedWhere = buildManagedAssignmentWhere({
    courseIds: [courseA.id],
    courseId: courseA.id,
    status: "closed",
  });
  const closedList = await listManagedAssignments({ where: closedWhere.list, page: 1 });
  check("تکالیف: فیلتر «پایان مهلت» فقط ۲ مورد", closedList.total === 2, closedList.total);

  const archivedWhere = buildManagedAssignmentWhere({
    courseIds: [courseA.id],
    courseId: courseA.id,
    status: "archived",
  });
  const archivedList = await listManagedAssignments({ where: archivedWhere.list, page: 1 });
  check("تکالیف: فیلتر آرشیو فقط ۱ مورد", archivedList.total === 1, archivedList.total);

  const searchWhere = buildManagedAssignmentWhere({
    courseIds: [courseA.id],
    courseId: courseA.id,
    status: "all",
    q: "تکلیف شماره 3",
  });
  const searchList = await listManagedAssignments({ where: searchWhere.list, page: 1 });
  check("تکالیف: جست‌وجو در دیتابیس اعمال می‌شود", searchList.total === 1, searchList.total);

  const pageHref = assignmentPageHref(
    "/admin/assignments",
    { q: "ریاضی", courseId: "4", status: "open" },
    3
  );
  check(
    "تکالیف: آدرس صفحه، فیلترها و جست‌وجو را حفظ می‌کند",
    pageHref.includes("q=") && pageHref.includes("courseId=4") && pageHref.includes("status=open") && pageHref.includes("page=3"),
    pageHref
  );
  check("تکالیف: صفحه نامعتبر به ۱ برمی‌گردد", parseAssignmentPage("x") === 1);
  check("تکالیف: وضعیت نامعتبر «همه» می‌شود", parseManagedAssignmentStatus("hack") === "all");

  const summary = await getAssignmentSummary({ base: whereA.base });
  check("تکالیف: آمار «در انتظار ارزیابی» = ۰", summary.pending === 0, summary);
  check("تکالیف: آمار «ارزیابی‌شده» = ۱", summary.evaluated === 1, summary);

  // ---------- محدوده مدرس ----------
  const teacherAWhere = buildManagedAssignmentWhere({
    courseIds: [courseA.id],
    status: "all",
  });
  const teacherAList = await listManagedAssignments({ where: teacherAWhere.list, page: 1 });
  check("مدرس الف: فقط ۱۵ تکلیف دوره خودش (بدون دوره دیگران)", teacherAList.total === 15, teacherAList.total);

  const teacherBWhere = buildManagedAssignmentWhere({
    courseIds: [courseB.id],
    // تلاش برای دیدن دوره دیگر با شناسه دستکاری‌شده
    courseId: courseA.id,
    status: "all",
  });
  const teacherBList = await listManagedAssignments({ where: teacherBWhere.list, page: 1 });
  check(
    "مدرس ب: درخواست دستکاری‌شده به دوره الف دسترسی ندارد",
    teacherBList.total === 1 && teacherBList.items[0].id === otherCourseAssignment.id,
    teacherBList.total
  );

  // ================= ۳) حذف تکلیف =================
  const deleteEmpty = await deleteAssignments({
    actor: admin,
    ids: [assignmentIds[5]],
    operation: "single",
  });
  check("حذف تکلیف: تکلیف بدون وابستگی حذف شد", deleteEmpty.deleted === 1, deleteEmpty);
  check(
    "حذف تکلیف: رکورد تکلیف از دیتابیس پاک شد",
    (await prisma.assignment.count({ where: { id: assignmentIds[5] } })) === 0
  );

  const deleteWithSubmission = await deleteAssignments({
    actor: admin,
    ids: [submittedAssignment.id],
    operation: "single",
  });
  check("حذف تکلیف: تکلیف دارای پاسخ حذف نشد", (deleteWithSubmission.deleted ?? 0) === 0);
  check(
    "حذف تکلیف: دلیل «پاسخ/ارزیابی هنرجو» گزارش شد",
    Boolean(deleteWithSubmission.blocked?.[0]?.reason.includes("پاسخ")),
    deleteWithSubmission.blocked
  );

  const deleteWithAttachment = await deleteAssignments({
    actor: admin,
    ids: [attachmentAssignment.id],
    operation: "single",
  });
  check("حذف تکلیف: تکلیف دارای فایل راهنما حذف نشد", (deleteWithAttachment.deleted ?? 0) === 0);
  check(
    "حذف تکلیف: دلیل «فایل راهنما» گزارش شد",
    Boolean(deleteWithAttachment.blocked?.[0]?.reason.includes("فایل")),
    deleteWithAttachment.blocked
  );

  const deleteHistoryOnly = await deleteAssignments({
    actor: admin,
    ids: [historyOnlyAssignment.id],
    operation: "single",
  });
  check("حذف تکلیف: تکلیف دارای سابقه امتیاز حذف نشد", (deleteHistoryOnly.deleted ?? 0) === 0);

  const deleteArchived = await deleteAssignments({
    actor: admin,
    ids: [archived.id],
    operation: "single",
  });
  check(
    "حذف تکلیف: تکلیف آرشیوشده بدون داده وابسته قابل حذف است",
    (deleteArchived.deleted ?? 0) === 1,
    deleteArchived
  );

  const mixedDelete = await deleteAssignments({
    actor: admin,
    ids: [assignmentIds[6], submittedAssignment.id],
    operation: "bulk",
  });
  check("حذف گروهی: ۱ حذف و ۱ جلوگیری", mixedDelete.deleted === 1 && (mixedDelete.blocked?.length ?? 0) === 1, mixedDelete);

  const teacherCrossDelete = await deleteAssignments({
    actor: teacherB,
    ids: [assignmentIds[7]],
    operation: "bulk",
  });
  check("امنیت: مدرس ب نمی‌تواند تکلیف دوره الف را حذف کند", Boolean(teacherCrossDelete.error));

  const invalidDelete = await deleteAssignments({
    actor: admin,
    ids: [-3],
    operation: "single",
  });
  check("اعتبارسنجی: شناسه نامعتبر رد می‌شود", Boolean(invalidDelete.error));

  // ================= ۴) حفظ اطلاعات و امتیازات =================
  check(
    "حفظ داده: تعداد پاسخ‌ها تغییر نکرد",
    (await prisma.submission.count()) === submissionCountBefore
  );
  check(
    "حفظ داده: تعداد ارزیابی‌ها تغییر نکرد",
    (await prisma.submissionEvaluation.count()) === evaluationCountBefore
  );
  check("حفظ داده: تعداد نمرات تغییر نکرد", (await prisma.studentScore.count()) === scoreCountBefore);
  check(
    "حفظ داده: مجموع امتیازها تغییر نکرد",
    (await prisma.studentScore.aggregate({ _sum: { score: true } }))._sum.score ===
      scoreSumBefore._sum.score
  );
  check(
    "حفظ داده: سوابق امتیاز تغییر نکردند",
    (await prisma.scoreHistory.count()) === scoreHistoryCountBefore
  );
  check(
    "حفظ داده: Badgeهای تعریف‌شده تغییر نکردند",
    (await prisma.gamificationBadge.count()) === badgeCountBefore
  );
  check(
    "حفظ داده: Badgeهای کسب‌شده تغییر نکردند",
    (await prisma.studentBadge.count()) === studentBadgeCountBefore
  );
  check(
    "حفظ داده: رکوردهای حضور و غیاب دست‌نخورده‌اند",
    (await prisma.attendanceRecord.count()) === attendanceRecordCountBefore
  );
  check(
    "حفظ داده: فایل تکلیف حذف‌نشده باقی ماند",
    (await prisma.assignmentAttachment.count({ where: { assignmentId: attachmentAssignment.id } })) === 1
  );
  check(
    "حفظ داده: نمره تکلیف حذف‌نشده باقی ماند",
    (await prisma.studentScore.count({ where: { assignmentId: submittedAssignment.id } })) === 1
  );

  await prisma.$disconnect();
  // در ویندوز، اتصال سراسری lib/db ممکن است فایل را باز نگه دارد؛ پاک‌سازی بهترین‌تلاش است
  await fs.rm(TMP_DB, { force: true }).catch(() => undefined);

  console.log(`\nنتیجه: ${pass} موفق / ${fail} ناموفق`);
  if (fail > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
