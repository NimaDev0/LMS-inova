/**
 * آپدیت ۲۸ — تست انتقال گروهی هنرجویان (Cut & Move)
 *
 *   npx tsx scripts/test-update28-group-transfer.ts
 *
 * روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود؛ دیتابیس اصلی دست نمی‌خورد.
 *
 * پوشش:
 *   ۱) انتقال یک هنرجو
 *   ۲) انتقال چند هنرجو به یک گروه
 *   ۳) خروج واقعی از گروه مبدأ (هیچ عضویت فعالی در گروه قبلی نمی‌ماند)
 *   ۴) عضویت در گروه مقصد
 *   ۵) نبود عضویت فعال هم‌زمان در دو گروه یک دوره
 *   ۶) رد گروه نامعتبر یا متعلق به دوره دیگر / گروه غیرفعال
 *   ۷) رد هنرجوی بدون ثبت‌نام در دوره (بدون اعمال ناقص)
 *   ۸) حفظ نمره، تکلیف، ارسال، ارزیابی و سوابق حضور و غیاب
 *   ۹) Rollback کامل وقتی یکی از به‌روزرسانی‌ها شکست بخورد
 *  ۱۰) اجرای بدون نشست ادمین (بدون تغییر داده)
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import type { PrismaClient } from "@prisma/client";

const TMP_DB = path.join("storage", "bench", "update28-group-transfer-test.db");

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

  // ایمپورت پویا بعد از تنظیم DATABASE_URL تا کلاینت پروژه به کپی وصل شود
  const { db } = await import("../src/lib/db");
  const transfer = await import("../src/lib/student-group-transfer");

  const stamp = Date.now().toString(36);
  const createdUserIds: number[] = [];

  async function makeStudent(label: string) {
    const student = await db.user.create({
      data: {
        fullName: `هنرجوی تست۲۸ ${label} ${stamp}`,
        username: `t28-${label}-${stamp}`,
        passwordHash: "x",
        role: "STUDENT",
      },
    });
    createdUserIds.push(student.id);
    return student;
  }

  try {
    const course = await db.course.create({
      data: {
        title: `دوره تست۲۸ ${stamp}`,
        groups: {
          create: [
            { letter: "A", term: 1, code: "A1" },
            { letter: "B", term: 1, code: "B1" },
            { letter: "Z", term: 1, code: "Z1", isActive: false },
          ],
        },
      },
      include: { groups: true },
    });
    const otherCourse = await db.course.create({
      data: {
        title: `دوره دیگر تست۲۸ ${stamp}`,
        groups: { create: [{ letter: "C", term: 1, code: "C1" }] },
      },
      include: { groups: true },
    });
    const groupA1 = course.groups.find((group) => group.code === "A1")!;
    const groupB1 = course.groups.find((group) => group.code === "B1")!;
    const groupZ1 = course.groups.find((group) => group.code === "Z1")!;
    const groupC1 = otherCourse.groups[0]!;

    const s1 = await makeStudent("s1");
    const s2 = await makeStudent("s2");
    const s3 = await makeStudent("s3");
    const s4 = await makeStudent("s4");
    const s5 = await makeStudent("s5-other-course");
    const s6 = await makeStudent("s6-late");
    const s7 = await makeStudent("s7-late");

    for (const student of [s1, s2, s3, s4]) {
      await db.courseEnrollment.create({
        data: { studentId: student.id, courseId: course.id, groupId: groupA1.id },
      });
    }
    await db.courseEnrollment.create({
      data: { studentId: s5.id, courseId: otherCourse.id, groupId: groupC1.id },
    });

    // ---------- سوابق آموزشی و حضور و غیاب برای بررسی حفظ داده ----------
    const assignment = await db.assignment.create({
      data: {
        courseId: course.id,
        groupId: groupA1.id,
        title: `تکلیف تست۲۸ ${stamp}`,
        maxScore: 100,
        dueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    const submission = await db.submission.create({
      data: { assignmentId: assignment.id, studentId: s1.id },
    });
    const version = await db.submissionVersion.create({
      data: { submissionId: submission.id, versionNo: 1, note: "نسخه اول" },
    });
    const evaluation = await db.submissionEvaluation.create({
      data: {
        submissionId: submission.id,
        versionId: version.id,
        score: 88,
        maxScore: 100,
        evaluatorName: "مدرس تست",
      },
    });
    const score = await db.studentScore.create({
      data: {
        studentId: s1.id,
        courseId: course.id,
        groupId: groupA1.id,
        assignmentId: assignment.id,
        submissionId: submission.id,
        evaluationId: evaluation.id,
        score: 88,
        maxScore: 100,
        monthKey: "2026-12",
        submittedAt: new Date(),
      },
    });

    const session = await db.session.create({
      data: { courseId: course.id, groupId: groupA1.id, title: `جلسه تست۲۸ ${stamp}` },
    });
    const attendanceSession = await db.attendanceSession.create({
      data: { sessionId: session.id, courseId: course.id, groupId: groupA1.id, status: "COMPLETED" },
    });
    for (const student of [s1, s2, s3]) {
      await db.attendanceRecord.create({
        data: {
          attendanceSessionId: attendanceSession.id,
          studentId: student.id,
          courseId: course.id,
          groupId: groupA1.id,
          status: "PRESENT",
          source: "MANUAL",
        },
      });
    }

    async function enrollmentGroupId(studentId: number, courseId: number) {
      const rows = await db.courseEnrollment.findMany({
        where: { studentId, courseId },
        select: { groupId: true },
      });
      return rows.length === 1 ? rows[0]!.groupId : rows.length === 0 ? null : "DUPLICATE";
    }

    // ---------------- ۱) انتقال یک هنرجو ----------------
    const single = await transfer.runGroupTransfer({
      studentIds: [s1.id],
      courseId: course.id,
      groupId: groupB1.id,
    });
    check("۱) انتقال یک هنرجو موفق است", single.ok, single);
    check(
      "۱) هنرجو در گروه مقصد است",
      (await enrollmentGroupId(s1.id, course.id)) === groupB1.id
    );
    if (single.ok) {
      check("۱) کد گروه مبدأ در نتیجه درست است", single.moved[0]?.fromGroupCode === "A1", single.moved);
      check("۱) تعداد منتقل‌شده ۱ است", single.moved.length === 1);
    }

    // ---------------- ۲) انتقال چند هنرجو ----------------
    const multi = await transfer.runGroupTransfer({
      studentIds: [s2.id, s3.id, s4.id],
      courseId: course.id,
      groupId: groupB1.id,
    });
    check("۲) انتقال سه هنرجو موفق است", multi.ok && multi.moved.length === 3, multi);

    // ---------------- ۳) خروج واقعی از گروه مبدأ ----------------
    const leftInSource = await db.courseEnrollment.count({
      where: { courseId: course.id, groupId: groupA1.id },
    });
    check("۳) هیچ عضویت فعالی در گروه مبدأ نمانده است", leftInSource === 0, leftInSource);

    // ---------------- ۴) عضویت در گروه مقصد ----------------
    const inTarget = await db.courseEnrollment.count({
      where: { courseId: course.id, groupId: groupB1.id },
    });
    check("۴) هر چهار هنرجو در گروه مقصد هستند", inTarget === 4, inTarget);

    // دو هنرجو برای تست‌های بعدی (اعتبارسنجی و Rollback) در گروه مبدأ می‌مانند
    for (const student of [s6, s7]) {
      await db.courseEnrollment.create({
        data: { studentId: student.id, courseId: course.id, groupId: groupA1.id },
      });
    }

    // ---------------- ۵) نبود عضویت فعال هم‌زمان ----------------
    const perStudent = await Promise.all(
      [s1.id, s2.id, s3.id, s4.id].map((id) =>
        db.courseEnrollment.findMany({ where: { studentId: id, courseId: course.id } })
      )
    );
    check(
      "۵) برای هر هنرجو/دوره فقط یک عضویت فعال وجود دارد",
      perStudent.every((rows) => rows.length === 1 && rows[0]!.groupId === groupB1.id)
    );

    // ---------------- ۶) گروه نامعتبر / دوره دیگر / غیرفعال ----------------
    const wrongCourse = await transfer.runGroupTransfer({
      studentIds: [s1.id],
      courseId: course.id,
      groupId: groupC1.id,
    });
    check(
      "۶) گروه متعلق به دوره دیگر رد می‌شود",
      !wrongCourse.ok && wrongCourse.code === "TARGET_NOT_IN_COURSE",
      wrongCourse
    );

    const inactiveTarget = await transfer.runGroupTransfer({
      studentIds: [s1.id],
      courseId: course.id,
      groupId: groupZ1.id,
    });
    check(
      "۶) گروه مقصد غیرفعال رد می‌شود",
      !inactiveTarget.ok && inactiveTarget.code === "TARGET_INACTIVE",
      inactiveTarget
    );

    const missingGroup = await transfer.runGroupTransfer({
      studentIds: [s1.id],
      courseId: course.id,
      groupId: 999_999_999,
    });
    check("۶) گروه ناموجود رد می‌شود", !missingGroup.ok, missingGroup);
    check(
      "۶) رد شدن‌ها هیچ تغییری در عضویت نداشته است",
      (await enrollmentGroupId(s1.id, course.id)) === groupB1.id
    );

    // ---------------- ۷) هنرجوی بدون ثبت‌نام در دوره ----------------
    const mixed = await transfer.runGroupTransfer({
      studentIds: [s6.id, s5.id],
      courseId: course.id,
      groupId: groupB1.id,
    });
    check(
      "۷) شناسه بدون ثبت‌نام در دوره کل عملیات را متوقف می‌کند",
      !mixed.ok && mixed.code === "INVALID_STUDENTS",
      mixed
    );
    check(
      "۷) هنرجوی معتبر همراه هم جابه‌جا نشده است (بدون اعمال ناقص)",
      (await enrollmentGroupId(s6.id, course.id)) === groupA1.id
    );

    // ---------------- ۸) حفظ سوابق آموزشی و حضور و غیاب ----------------
    const attendanceAfter = await db.attendanceRecord.findMany({
      where: { attendanceSessionId: attendanceSession.id },
      select: { studentId: true, groupId: true, status: true },
      orderBy: { studentId: "asc" },
    });
    check(
      "۸) گروه تاریخی حضور و غیاب تغییر نکرده است",
      attendanceAfter.length === 3 && attendanceAfter.every((row) => row.groupId === groupA1.id),
      attendanceAfter
    );
    const scoreAfter = await db.studentScore.findUnique({ where: { id: score.id } });
    check(
      "۸) نمره و گروه نمره دست‌نخورده است",
      scoreAfter?.score === 88 && scoreAfter?.groupId === groupA1.id,
      scoreAfter
    );
    const submissionAfter = await db.submission.findUnique({
      where: { id: submission.id },
      include: { evaluations: true, versions: true },
    });
    check(
      "۸) ارسال، نسخه‌ها و ارزیابی تکلیف حفظ شده است",
      submissionAfter?.status === "SUBMITTED" &&
        submissionAfter.versions.length === 1 &&
        submissionAfter.evaluations.length === 1 &&
        submissionAfter.evaluations[0]!.score === 88,
      submissionAfter
    );
    const assignmentAfter = await db.assignment.findUnique({ where: { id: assignment.id } });
    check(
      "۸) تکلیف دوره حذف نشده است",
      Boolean(assignmentAfter?.title.startsWith("تکلیف تست۲۸"))
    );

    // ---------------- ۹) Rollback کامل ----------------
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
      studentIds: [s6.id, s7.id],
      courseId: course.id,
      groupId: groupB1.id,
      client: failingClient as unknown as PrismaClient,
    });
    check("۹) شکست وسط عملیات گزارش می‌شود", !rollback.ok, rollback);
    check("۹) به‌روزرسانی دوم اجرا شده و خطا داده است", updateCalls === 2, updateCalls);
    check(
      "۹) Rollback کامل: هیچ‌کدام از دو هنرجو جابه‌جا نشده‌اند",
      (await enrollmentGroupId(s6.id, course.id)) === groupA1.id &&
        (await enrollmentGroupId(s7.id, course.id)) === groupA1.id
    );

    // انتقال تکراری به گروه فعلی
    const duplicate = await transfer.runGroupTransfer({
      studentIds: [s1.id],
      courseId: course.id,
      groupId: groupB1.id,
    });
    check(
      "۹) انتقال تکراری به گروه فعلی انجام نمی‌شود",
      !duplicate.ok && duplicate.code === "NOTHING_TO_MOVE",
      duplicate
    );

    // ---------------- ۱۰) بدون نشست ادمین ----------------
    let blocked = false;
    try {
      const actions = await import("../src/actions/students");
      const result = await actions.bulkTransferStudentGroupAction({
        studentIds: [s6.id, s7.id],
        courseId: course.id,
        groupId: groupB1.id,
      });
      blocked = Boolean(result.error);
    } catch {
      blocked = true;
    }
    check("۱۰) اجرای عملیات بدون نشست ادمین مسدود است", blocked);
    check(
      "۱۰) تلاش بدون دسترسی هیچ تغییری ثبت نکرده است",
      (await enrollmentGroupId(s6.id, course.id)) === groupA1.id &&
        (await enrollmentGroupId(s7.id, course.id)) === groupA1.id
    );
  } finally {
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
