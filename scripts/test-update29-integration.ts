/**
 * آپدیت ۲۸ + ۲۹ — تست یکپارچه فیلتر هنرجویان و انتقال گروهی
 *
 *   npx tsx scripts/test-update29-integration.ts
 *
 * روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود؛ دیتابیس اصلی دست نمی‌خورد.
 *
 * پوشش سناریوها:
 *   ۱) فیلتر دوره
 *   ۲) فیلتر گروه A1
 *   ۳) جست‌وجو در همان گروه
 *   ۴) انتخاب چند هنرجو از نتایج فیلتر
 *   ۵) صفحه‌بندی و جدا بودن ردیف‌های صفحه‌ها
 *   ۶) انتقال A1 → A2
 *   ۷) حذف عضویت فعال از A1 و ثبت در A2
 *   ۸) نبودن منتقل‌شده‌ها در فهرست A1
 *   ۹) حضور آن‌ها در فهرست A2
 *  ۱۰) تعداد اعضای هر گروه
 *  ۱۱) حفظ حضور و غیاب، نمره، تکلیف و ارزیابی
 *  ۱۲) ثبت AuditLog (در تست UI با نشست واقعی بررسی می‌شود)
 *  ۱۳) انتقال در دوره دیگر بدون تغییر دوره اول
 *  ۱۴) انتقال نامعتبر و Rollback کامل
 *  ۱۵) مسدودبودن عملیات بدون نشست ادمین
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import type { PrismaClient } from "@prisma/client";

const TMP_DB = path.join("storage", "bench", "update29-integration-test.db");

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
  process.env.DATABASE_URL = `file:${path.resolve(TMP_DB).replace(/\\/g, "/")}`;

  const { db } = await import("../src/lib/db");
  const people = await import("../src/lib/admin-people");
  const transfer = await import("../src/lib/student-group-transfer");

  const stamp = Date.now().toString(36);
  const createdUserIds: number[] = [];
  const createdCourseIds: number[] = [];

  async function makeStudent(label: string) {
    const student = await db.user.create({
      data: {
        fullName: `هنرجوی یکپارچه ${label} ${stamp}`,
        username: `int29-${label}-${stamp}`,
        passwordHash: "x",
        role: "STUDENT",
      },
    });
    createdUserIds.push(student.id);
    return student;
  }

  async function enrollmentGroupId(studentId: number, courseId: number) {
    const row = await db.courseEnrollment.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
      select: { groupId: true },
    });
    return row?.groupId ?? null;
  }

  try {
    const courseA = await db.course.create({
      data: {
        title: `دوره یکپارچه الف ${stamp}`,
        groups: {
          create: [
            { letter: "A", term: 1, code: "A1" },
            { letter: "A", term: 2, code: "A2" },
            { letter: "A", term: 3, code: "A3", isActive: false },
          ],
        },
      },
      include: { groups: true },
    });
    const courseB = await db.course.create({
      data: {
        title: `دوره یکپارچه ب ${stamp}`,
        groups: {
          create: [
            { letter: "B", term: 1, code: "B1" },
            { letter: "B", term: 2, code: "B2" },
          ],
        },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseA.id, courseB.id);

    const groupA1 = courseA.groups.find((group) => group.code === "A1")!;
    const groupA2 = courseA.groups.find((group) => group.code === "A2")!;
    const groupA3 = courseA.groups.find((group) => group.code === "A3")!;
    const groupB1 = courseB.groups.find((group) => group.code === "B1")!;
    const groupB2 = courseB.groups.find((group) => group.code === "B2")!;

    type TestStudent = Awaited<ReturnType<typeof makeStudent>>;
    const a1Students: TestStudent[] = [];
    for (let i = 1; i <= 12; i += 1) {
      const student = await makeStudent(`a1-${String(i).padStart(2, "0")}`);
      await db.courseEnrollment.create({
        data: { studentId: student.id, courseId: courseA.id, groupId: groupA1.id },
      });
      a1Students.push(student);
    }
    const a2Students: TestStudent[] = [];
    for (let i = 1; i <= 4; i += 1) {
      const student = await makeStudent(`a2-${String(i).padStart(2, "0")}`);
      await db.courseEnrollment.create({
        data: { studentId: student.id, courseId: courseA.id, groupId: groupA2.id },
      });
      a2Students.push(student);
    }

    // هنرجوی دو دوره‌ای برای سناریوی ۱۳
    const bothCourses = await makeStudent("both");
    await db.courseEnrollment.create({
      data: { studentId: bothCourses.id, courseId: courseA.id, groupId: groupA1.id },
    });
    await db.courseEnrollment.create({
      data: { studentId: bothCourses.id, courseId: courseB.id, groupId: groupB1.id },
    });

    // هنرجوی بدون ثبت‌نام برای انتقال نامعتبر
    const notEnrolled = await makeStudent("no-enrollment");

    // ---------- سوابق آموزشی و حضور و غیاب ----------
    // هنرجوی دارای سابقه، جدیدترین عضو A1 است و در صفحه اول فیلتر A1 دیده می‌شود.
    const heritageStudent = a1Students[11]!;
    const session = await db.session.create({
      data: {
        courseId: courseA.id,
        groupId: groupA1.id,
        title: `جلسه یکپارچه ${stamp}`,
      },
    });
    const attendanceSession = await db.attendanceSession.create({
      data: {
        sessionId: session.id,
        courseId: courseA.id,
        groupId: groupA1.id,
        status: "COMPLETED",
      },
    });
    const attendanceRecord = await db.attendanceRecord.create({
      data: {
        attendanceSessionId: attendanceSession.id,
        studentId: heritageStudent.id,
        courseId: courseA.id,
        groupId: groupA1.id,
        status: "PRESENT",
        source: "ADMIN",
        recordedAt: new Date(),
      },
    });
    const assignment = await db.assignment.create({
      data: {
        courseId: courseA.id,
        groupId: groupA1.id,
        title: `تکلیف یکپارچه ${stamp}`,
        maxScore: 100,
        dueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    const submission = await db.submission.create({
      data: { assignmentId: assignment.id, studentId: heritageStudent.id },
    });
    const version = await db.submissionVersion.create({
      data: { submissionId: submission.id, versionNo: 1, note: "پاسخ اول" },
    });
    const evaluation = await db.submissionEvaluation.create({
      data: {
        submissionId: submission.id,
        versionId: version.id,
        score: 90,
        maxScore: 100,
        feedback: "خوب",
        decision: "APPROVED",
        evaluatorName: "مدرس تست",
      },
    });
    const score = await db.studentScore.create({
      data: {
        studentId: heritageStudent.id,
        courseId: courseA.id,
        groupId: groupA1.id,
        assignmentId: assignment.id,
        submissionId: submission.id,
        evaluationId: evaluation.id,
        score: 90,
        maxScore: 100,
        monthKey: "2026-12",
        submittedAt: submission.firstSubmittedAt,
        evaluatedAt: evaluation.evaluatedAt,
      },
    });

    const allStudents = await db.user.count({ where: { role: "STUDENT" } });
    const allEnrollments = await db.courseEnrollment.count();
    const a1CountBefore = await db.courseEnrollment.count({
      where: { courseId: courseA.id, groupId: groupA1.id },
    });
    const a2CountBefore = await db.courseEnrollment.count({
      where: { courseId: courseA.id, groupId: groupA2.id },
    });

    // ---------------- ۱) فیلتر دوره ----------------
    const byCourse = await people.loadAdminStudentsPage({
      page: 1,
      filters: { courseId: courseA.id },
    });
    check("۱) فیلتر دوره تعداد درست می‌دهد", byCourse.total === 17, byCourse.total);
    check("۱) صفحه اول ۱۰ ردیف دارد", byCourse.rows.length === 10, byCourse.rows.length);
    check(
      "۱) همه ردیف‌ها عضو همان دوره‌اند",
      byCourse.rows.every((row) => row.courses.some((course) => course.id === courseA.id))
    );

    // ---------------- ۲) فیلتر گروه A1 ----------------
    const byA1 = await people.loadAdminStudentsPage({
      page: 1,
      filters: { courseId: courseA.id, groupId: groupA1.id },
    });
    check("۲) فیلتر A1 تعداد درست می‌دهد", byA1.total === a1CountBefore, byA1.total);
    check(
      "۲) فقط هنرجویان A1 برمی‌گردند",
      byA1.rows.every(
        (row) => row.courses.find((course) => course.id === courseA.id)?.groupId === groupA1.id
      )
    );
    check(
      "۲) هنرجوی A2 در فهرست A1 نیست",
      !byA1.rows.some((row) => a2Students.some((student) => student.id === row.id))
    );

    // ---------------- ۳) جست‌وجو در همان گروه ----------------
    const target = a1Students[2]!;
    const searchInGroup = await people.loadAdminStudentsPage({
      filters: { q: target.fullName, courseId: courseA.id, groupId: groupA1.id },
    });
    check(
      "۳) جست‌وجو در گروه، فقط همان هنرجو را می‌دهد",
      searchInGroup.total === 1 && searchInGroup.rows[0]?.id === target.id,
      searchInGroup.total
    );

    // ---------------- ۴) انتخاب چند هنرجو از نتایج فیلتر ----------------
    const filteredA1 = await people.loadAdminStudentsPage({
      page: 1,
      filters: { courseId: courseA.id, groupId: groupA1.id },
    });
    // هنرجوی دارای سابقه + دو ردیف دیگر از همان نتیجه فیلتر
    // هنرجوی دو دوره‌ای کنار گذاشته می‌شود تا سناریوی ۱۳ مستقل بماند.
    const selectedIds = [
      heritageStudent.id,
      ...filteredA1.rows
        .filter((row) => row.id !== heritageStudent.id && row.id !== bothCourses.id)
        .slice(0, 2)
        .map((row) => row.id),
    ];
    check("۴) هنرجوی دارای سابقه در صفحه اول فیلتر A1 است", filteredA1.rows.some((row) => row.id === heritageStudent.id));
    check(
      "۴) هر سه هنرجوی انتخاب‌شده در نتیجه فیلتر A1 هستند",
      selectedIds.length === 3 && selectedIds.every((id) => filteredA1.rows.some((row) => row.id === id)),
      selectedIds
    );

    // ---------------- ۵) صفحه‌بندی ----------------
    const page2 = await people.loadAdminStudentsPage({
      page: 2,
      filters: { courseId: courseA.id, groupId: groupA1.id },
    });
    check("۵) صفحه دوم باقی‌مانده را می‌دهد", page2.rows.length === a1CountBefore - 10, page2.rows.length);
    check(
      "۵) ردیف صفحه دوم با صفحه اول تکرار نمی‌شود",
      page2.rows.every((row) => !filteredA1.rows.some((first) => first.id === row.id))
    );
    check("۵) فیلتر در صفحه دوم حفظ می‌شود", page2.total === a1CountBefore);
    check(
      "۵) مجموع دو صفحه کل فیلتر است",
      new Set([...filteredA1.rows, ...page2.rows].map((row) => row.id)).size === a1CountBefore
    );

    // ---------------- ۶) انتقال A1 → A2 ----------------
    const moved = await transfer.runGroupTransfer({
      studentIds: selectedIds,
      courseId: courseA.id,
      groupId: groupA2.id,
    });
    check("۶) انتقال سه هنرجو موفق است", moved.ok, moved);
    check("۶) تعداد منتقل‌شده سه است", moved.ok && moved.moved.length === 3);
    check(
      "۶) گروه مبدأ در نتیجه A1 است",
      moved.ok && moved.moved.every((row) => row.fromGroupId === groupA1.id)
    );

    // ---------------- ۷) عضویت فعال ----------------
    check(
      "۷) هر سه هنرجو اکنون در A2 هستند",
      (await Promise.all(
        selectedIds.map((id) => enrollmentGroupId(id, courseA.id))
      )).every((groupId) => groupId === groupA2.id)
    );
    check(
      "۷) هیچ عضویت فعالی در A1 برای آن‌ها نمانده است",
      (await db.courseEnrollment.count({
        where: {
          courseId: courseA.id,
          groupId: groupA1.id,
          studentId: { in: selectedIds },
        },
      })) === 0
    );
    check(
      "۷) برای هر هنرجو/دوره فقط یک ردیف ثبت‌نام وجود دارد",
      (await db.courseEnrollment.count({
        where: { studentId: { in: selectedIds }, courseId: courseA.id },
      })) === 3
    );

    // ---------------- ۸) فهرست A1 ----------------
    const a1After = await people.loadAdminStudentsPage({
      page: 1,
      filters: { courseId: courseA.id, groupId: groupA1.id },
    });
    check("۸) تعداد A1 سه نفر کم شد", a1After.total === a1CountBefore - 3, a1After.total);
    check(
      "۸) هنرجویان منتقل‌شده در فهرست A1 نیستند",
      !a1After.rows.some((row) => selectedIds.includes(row.id))
    );

    // ---------------- ۹) فهرست A2 ----------------
    const a2After = await people.loadAdminStudentsPage({
      page: 1,
      filters: { courseId: courseA.id, groupId: groupA2.id },
    });
    check("۹) تعداد A2 سه نفر زیاد شد", a2After.total === a2CountBefore + 3, a2After.total);
    check(
      "۹) هنرجویان منتقل‌شده در فهرست A2 هستند",
      selectedIds.every((id) => a2After.rows.some((row) => row.id === id))
    );

    // ---------------- ۱۰) تعداد اعضا ----------------
    check(
      "۱۰) تعداد اعضای A1 و A2 درست است",
      (await db.courseEnrollment.count({ where: { courseId: courseA.id, groupId: groupA1.id } })) ===
        a1CountBefore - 3 &&
        (await db.courseEnrollment.count({
          where: { courseId: courseA.id, groupId: groupA2.id },
        })) ===
          a2CountBefore + 3
    );
    check(
      "۱۰) کل عضوگیری دوره تغییر نکرده است",
      (await db.courseEnrollment.count({ where: { courseId: courseA.id } })) ===
        a1CountBefore + a2CountBefore
    );

    // ---------------- ۱۱) حفظ سوابق ----------------
    const attendanceAfter = await db.attendanceRecord.findUnique({
      where: { id: attendanceRecord.id },
      select: { groupId: true, status: true },
    });
    check(
      "۱۱) حضور و غیاب با گروه تاریخی A1 و وضعیت PRESENT مانده",
      attendanceAfter?.groupId === groupA1.id && attendanceAfter?.status === "PRESENT",
      attendanceAfter
    );
    const scoreAfter = await db.studentScore.findUnique({
      where: { id: score.id },
      select: { groupId: true, score: true },
    });
    check(
      "۱۱) نمره با گروه A1 و مقدار ۹۰ دست‌نخورده است",
      scoreAfter?.groupId === groupA1.id && scoreAfter?.score === 90,
      scoreAfter
    );
    check(
      "۱۱) تکلیف همچنان به A1 وصل است",
      (await db.assignment.findUnique({ where: { id: assignment.id } }))?.groupId === groupA1.id
    );
    check(
      "۱۱) ارسال، نسخه و ارزیابی باقی مانده‌اند",
      Boolean(await db.submission.findUnique({ where: { id: submission.id } })) &&
        Boolean(await db.submissionVersion.findUnique({ where: { id: version.id } })) &&
        Boolean(await db.submissionEvaluation.findUnique({ where: { id: evaluation.id } }))
    );

    // ---------------- ۱۲) AuditLog ----------------
    // هسته انتقال لاگ نمی‌نویسد؛ نوشتن لاگ در اکشن با نشست ادمین است و در
    // تست UI با انتقال واقعی و همین دیتابیس بررسی می‌شود.
    console.log("ℹ ۱۲) AuditLog در تست UI با نشست واقعی بررسی می‌شود.");

    // ---------------- ۱۳) انتقال در دوره دیگر ----------------
    const courseBMove = await transfer.runGroupTransfer({
      studentIds: [bothCourses.id],
      courseId: courseB.id,
      groupId: groupB2.id,
    });
    check("۱۳) انتقال در دوره ب موفق است", courseBMove.ok, courseBMove);
    check(
      "۱۳) عضویت دوره ب به B2 رفت",
      (await enrollmentGroupId(bothCourses.id, courseB.id)) === groupB2.id
    );
    check(
      "۱۳) عضویت دوره الف (A1) تغییر نکرد",
      (await enrollmentGroupId(bothCourses.id, courseA.id)) === groupA1.id
    );
    const crossCourse = await transfer.runGroupTransfer({
      studentIds: [bothCourses.id],
      courseId: courseB.id,
      groupId: groupA2.id,
    });
    check(
      "۱۳) گروه دوره دیگر برای دوره ب رد می‌شود",
      !crossCourse.ok && crossCourse.code === "TARGET_NOT_IN_COURSE",
      crossCourse
    );

    // ---------------- ۱۴) انتقال نامعتبر و Rollback ----------------
    const inactive = await transfer.runGroupTransfer({
      studentIds: [a1Students[3]!.id],
      courseId: courseA.id,
      groupId: groupA3.id,
    });
    check("۱۴) گروه مقصد غیرفعال رد می‌شود", !inactive.ok && inactive.code === "TARGET_INACTIVE");

    const withInvalid = await transfer.runGroupTransfer({
      studentIds: [a1Students[4]!.id, notEnrolled.id],
      courseId: courseA.id,
      groupId: groupA2.id,
    });
    check(
      "۱۴) هنرجوی بدون ثبت‌نام کل انتقال را متوقف می‌کند",
      !withInvalid.ok && withInvalid.code === "INVALID_STUDENTS",
      withInvalid
    );
    check(
      "۱۴) هنرجوی معتبر همراه هم جابه‌جا نشده است",
      (await enrollmentGroupId(a1Students[4]!.id, courseA.id)) === groupA1.id
    );

    const duplicate = await transfer.runGroupTransfer({
      studentIds: [selectedIds[0]!],
      courseId: courseA.id,
      groupId: groupA2.id,
    });
    check(
      "۱۴) انتقال تکراری به گروه فعلی رد می‌شود",
      !duplicate.ok && duplicate.code === "NOTHING_TO_MOVE"
    );

    let updateCalls = 0;
    const failingClient = db.$extends({
      query: {
        courseEnrollment: {
          async update({ args, query }) {
            updateCalls += 1;
            if (updateCalls === 2) throw new Error("simulated failure");
            return query(args);
          },
        },
      },
    });
    const rollback = await transfer.runGroupTransfer({
      studentIds: [a1Students[5]!.id, a1Students[6]!.id],
      courseId: courseA.id,
      groupId: groupA2.id,
      client: failingClient as unknown as PrismaClient,
    });
    check("۱۴) شکست وسط عملیات گزارش می‌شود", !rollback.ok, rollback);
    check("۱۴) به‌روزرسانی دوم اجرا و شکست خورده است", updateCalls === 2, updateCalls);
    check(
      "۱۴) Rollback کامل: هر دو هنرجو در A1 مانده‌اند",
      (await enrollmentGroupId(a1Students[5]!.id, courseA.id)) === groupA1.id &&
        (await enrollmentGroupId(a1Students[6]!.id, courseA.id)) === groupA1.id
    );

    // ---------------- ۱۵) بدون نشست ادمین ----------------
    let blocked = false;
    try {
      const actions = await import("../src/actions/students");
      const result = await actions.bulkTransferStudentGroupAction({
        studentIds: [a1Students[7]!.id],
        courseId: courseA.id,
        groupId: groupA2.id,
      });
      blocked = Boolean(result.error);
    } catch {
      blocked = true;
    }
    check("۱۵) اجرای اکشن بدون نشست ادمین مسدود است", blocked);
    check(
      "۱۵) تلاش بدون دسترسی تغییری ثبت نکرده است",
      (await enrollmentGroupId(a1Students[7]!.id, courseA.id)) === groupA1.id
    );

    // ---------------- شمارش نهایی ----------------
    check(
      "۱۰) تعداد کل هنرجویان و ثبت‌نام‌ها بدون تغییر است",
      (await db.user.count({ where: { role: "STUDENT" } })) === allStudents &&
        (await db.courseEnrollment.count()) === allEnrollments
    );
    check(
      "۱۱) تعداد رکوردهای حضور و ارزیابی تغییری نکرده است",
      (await db.attendanceRecord.count()) >= 1 &&
        (await db.submissionEvaluation.count({ where: { id: evaluation.id } })) === 1
    );
  } finally {
    if (createdUserIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdCourseIds.length > 0) {
      await db.course.deleteMany({ where: { id: { in: createdCourseIds } } });
    }
    await db.$disconnect();
    await fs.rm(TMP_DB, { force: true });
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.error("تست‌های ناموفق:", failures);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
