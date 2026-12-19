/**
 * تست اصلاح گیرندگان اعلان ارسال تکلیف — روی کپی موقت دیتابیس
 *
 * اجرا: npx tsx scripts/test-assignment-submission-notifications.ts
 * دیتابیس اصلی (prisma/dev.db) خوانده نمی‌شود؛ فقط کپی موقت در پوشه temp استفاده می‌شود.
 */
import path from "node:path";
import os from "node:os";
import { promises as fs, copyFileSync } from "node:fs";

const STAMP = Date.now().toString(36);

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`✔ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.error(`✘ ${name}`, extra ?? "");
  }
}

function sameIds(actual: number[], expected: number[]): boolean {
  const a = [...actual].sort((x, y) => x - y);
  const b = [...expected].sort((x, y) => x - y);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function main() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "inova-notif-test-"));
  const tmpDb = path.join(tmpDir, "dev-copy.db");
  copyFileSync(path.resolve("prisma/dev.db"), tmpDb);
  process.env.DATABASE_URL = `file:${tmpDb.replace(/\\/g, "/")}`;

  // ایمپورت پس از تنظیم DATABASE_URL
  const { db } = await import("../src/lib/db");
  const { resolveSubmissionRecipientTeacherIds } = await import(
    "../src/lib/assignment-notifications"
  );
  const { notify, notifyMany, NOTIFICATION_TYPES } = await import("../src/lib/notifications");
  const { STUDENT_ASSIGNMENT_WHERE } = await import("../src/lib/assignments");

  async function makeUser(label: string, role: "ADMIN" | "TEACHER" | "STUDENT") {
    return db.user.create({
      data: {
        fullName: `تست اعلان ${label} ${STAMP}`,
        username: `tnotif-${label}-${STAMP}`,
        passwordHash: "test-only-not-a-real-hash",
        role,
        isActive: true,
      },
    });
  }

  try {
    // ---------- داده تست ----------
    const teacherA1 = await makeUser("teacherA1", "TEACHER");
    const teacherA2 = await makeUser("teacherA2", "TEACHER");
    const teacherCourseLevel = await makeUser("teacherCourseLevel", "TEACHER");
    const admin = await makeUser("admin", "ADMIN");
    const studentA1 = await makeUser("studentA1", "STUDENT");
    const studentA2 = await makeUser("studentA2", "STUDENT");
    const outsiderStudent = await makeUser("outsider", "STUDENT");

    const course = await db.course.create({
      data: { title: `دوره تست اعلان ${STAMP}`, isActive: true },
    });
    const groupA1 = await db.courseGroup.create({
      data: { courseId: course.id, letter: "A", term: 1, code: "A1", isActive: true },
    });
    const groupA2 = await db.courseGroup.create({
      data: { courseId: course.id, letter: "A", term: 2, code: "A2", isActive: true },
    });

    await db.teacherCourse.createMany({
      data: [
        { teacherId: teacherA1.id, courseId: course.id, groupId: groupA1.id },
        { teacherId: teacherA2.id, courseId: course.id, groupId: groupA2.id },
        // مدرس با تخصیص در سطح کل دوره (بدون گروه) نباید برای تکلیف گروه‌دار اعلان بگیرد
        { teacherId: teacherCourseLevel.id, courseId: course.id, groupId: null },
      ],
    });

    await db.courseEnrollment.createMany({
      data: [
        { studentId: studentA1.id, courseId: course.id, groupId: groupA1.id },
        { studentId: studentA2.id, courseId: course.id, groupId: groupA2.id },
      ],
    });

    const dueAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const assignmentA1 = await db.assignment.create({
      data: {
        courseId: course.id,
        groupId: groupA1.id,
        title: `تکلیف A1 ${STAMP}`,
        maxScore: 100,
        publishedAt: new Date(Date.now() - 3600 * 1000),
        dueAt,
        isActive: true,
      },
    });
    const assignmentA2 = await db.assignment.create({
      data: {
        courseId: course.id,
        groupId: groupA2.id,
        title: `تکلیف A2 ${STAMP}`,
        maxScore: 100,
        publishedAt: new Date(Date.now() - 3600 * 1000),
        dueAt,
        isActive: true,
      },
    });
    const legacyAssignment = await db.assignment.create({
      data: {
        courseId: course.id,
        groupId: null,
        title: `تکلیف قدیمی بدون گروه ${STAMP}`,
        maxScore: 100,
        publishedAt: new Date(Date.now() - 3600 * 1000),
        dueAt,
        isActive: true,
      },
    });

    // ---------- سناریو ۱ و ۳ ----------
    const r1 = await resolveSubmissionRecipientTeacherIds({
      courseId: course.id,
      assignmentGroupId: assignmentA1.groupId,
      studentId: studentA1.id,
    });
    check("۱) تکلیف A1 + هنرجوی A1 فقط مدرس A1 را انتخاب می‌کند", sameIds(r1, [teacherA1.id]), r1);
    check("۳) هنرجوی A1 به مدرس A2 اعلان نمی‌دهد", !r1.includes(teacherA2.id), r1);
    check("مدرس بدون گروه دوره برای تکلیف گروه‌دار اعلان نمی‌گیرد", !r1.includes(teacherCourseLevel.id), r1);
    check("ادمین در گیرندگان اعلان تکلیف نیست", !r1.includes(admin.id), r1);

    // ---------- سناریو ۲ و ۴ ----------
    const r2 = await resolveSubmissionRecipientTeacherIds({
      courseId: course.id,
      assignmentGroupId: assignmentA2.groupId,
      studentId: studentA2.id,
    });
    check("۲) تکلیف A2 + هنرجوی A2 فقط مدرس A2 را انتخاب می‌کند", sameIds(r2, [teacherA2.id]), r2);
    check("۴) هنرجوی A2 به مدرس A1 اعلان نمی‌دهد", !r2.includes(teacherA1.id), r2);

    // ---------- داده قدیمی: تکلیف بدون گروه → گروه از ثبت‌نام هنرجو ----------
    const rLegacy = await resolveSubmissionRecipientTeacherIds({
      courseId: course.id,
      assignmentGroupId: legacyAssignment.groupId,
      studentId: studentA1.id,
    });
    check("تکلیف بدون گروه: گروه از ثبت‌نام هنرجو خوانده می‌شود", sameIds(rLegacy, [teacherA1.id]), rLegacy);

    // ---------- سناریو ۵: یک مدرس مسئول چند گروه ----------
    const course2 = await db.course.create({
      data: { title: `دوره چندگروه ${STAMP}`, isActive: true },
    });
    const g1 = await db.courseGroup.create({
      data: { courseId: course2.id, letter: "A", term: 1, code: "A1", isActive: true },
    });
    const g2 = await db.courseGroup.create({
      data: { courseId: course2.id, letter: "A", term: 2, code: "A2", isActive: true },
    });
    const g3 = await db.courseGroup.create({
      data: { courseId: course2.id, letter: "B", term: 1, code: "B1", isActive: true },
    });
    await db.teacherCourse.createMany({
      data: [
        { teacherId: teacherA1.id, courseId: course2.id, groupId: g1.id },
        { teacherId: teacherA1.id, courseId: course2.id, groupId: g2.id },
        { teacherId: teacherA2.id, courseId: course2.id, groupId: g3.id },
      ],
    });
    const s3 = await makeUser("studentC2G1", "STUDENT");
    const s4 = await makeUser("studentC2G2", "STUDENT");
    const s5 = await makeUser("studentC2G3", "STUDENT");
    await db.courseEnrollment.createMany({
      data: [
        { studentId: s3.id, courseId: course2.id, groupId: g1.id },
        { studentId: s4.id, courseId: course2.id, groupId: g2.id },
        { studentId: s5.id, courseId: course2.id, groupId: g3.id },
      ],
    });
    const [rG1, rG2, rG3] = await Promise.all([
      resolveSubmissionRecipientTeacherIds({
        courseId: course2.id,
        assignmentGroupId: g1.id,
        studentId: s3.id,
      }),
      resolveSubmissionRecipientTeacherIds({
        courseId: course2.id,
        assignmentGroupId: g2.id,
        studentId: s4.id,
      }),
      resolveSubmissionRecipientTeacherIds({
        courseId: course2.id,
        assignmentGroupId: g3.id,
        studentId: s5.id,
      }),
    ]);
    check("۵) مدرس چندگروه: گروه A1 فقط مدرس خودش", sameIds(rG1, [teacherA1.id]), rG1);
    check("۵) مدرس چندگروه: گروه A2 فقط مدرس خودش", sameIds(rG2, [teacherA1.id]), rG2);
    check("۵) مدرس چندگروه: گروه B1 فقط مدرس B1 (نه مدرس A1/A2)", sameIds(rG3, [teacherA2.id]), rG3);

    // ---------- سناریو ۶: جلوگیری از اعلان تکراری ----------
    const base = `notif:submission:test-${STAMP}:s1:v1`;
    await notifyMany([teacherA1.id, teacherA1.id, teacherA2.id], {
      type: NOTIFICATION_TYPES.SUBMISSION_RECEIVED,
      title: "پاسخ جدید",
      body: "تست",
      href: `/teacher/assignments/${assignmentA1.id}`,
      dedupeBase: base,
    });
    await notifyMany([teacherA1.id, teacherA2.id], {
      type: NOTIFICATION_TYPES.SUBMISSION_RECEIVED,
      title: "پاسخ جدید",
      body: "تست",
      href: `/teacher/assignments/${assignmentA1.id}`,
      dedupeBase: base,
    });
    const v1Rows = await db.notification.findMany({
      where: { dedupeKey: { startsWith: base } },
      select: { userId: true, dedupeKey: true },
    });
    check(
      "۶) فراخوانی تکراری همان نسخه فقط یک اعلان برای هر مدرس می‌سازد",
      v1Rows.length === 2 &&
        v1Rows.some((r) => r.userId === teacherA1.id) &&
        v1Rows.some((r) => r.userId === teacherA2.id),
      v1Rows
    );
    await notifyMany([teacherA1.id], {
      type: NOTIFICATION_TYPES.SUBMISSION_RESUBMITTED,
      title: "ارسال مجدد",
      dedupeBase: `notif:submission:test-${STAMP}:s1:v2`,
    });
    const v2Count = await db.notification.count({
      where: { dedupeKey: `notif:submission:test-${STAMP}:s1:v2:u${teacherA1.id}` },
    });
    check("۶) نسخه جدید ارسال یک اعلان جدا و یکتا می‌سازد (رفتار فعلی)", v2Count === 1, v2Count);

    // ---------- سناریو ۷: سیاست اعلان ادمین بدون تغییر ----------
    const adminNotifications = await db.notification.count({
      where: { userId: admin.id, dedupeKey: { contains: STAMP } },
    });
    check("۷) اعلان ادمین در این سناریوها تغییری نمی‌کند (بدون اعلان ادمین)", adminNotifications === 0);

    // ---------- سناریو ۸: سایر اعلان‌ها ----------
    const publishKey = `notif:publish:test-${STAMP}:u${studentA1.id}`;
    const first = await notify({
      userId: studentA1.id,
      type: NOTIFICATION_TYPES.ASSIGNMENT_PUBLISHED,
      title: "تکلیف جدید",
      dedupeKey: publishKey,
    });
    const second = await notify({
      userId: studentA1.id,
      type: NOTIFICATION_TYPES.ASSIGNMENT_PUBLISHED,
      title: "تکلیف جدید",
      dedupeKey: publishKey,
    });
    check("۸) اعلان انتشار تکلیف و dedupe آن بدون تغییر کار می‌کند", first === true && second === false);

    // ---------- سناریو ۹: دسترسی مستقیم و درخواست غیرمجاز ----------
    const visibleA1 = await db.assignment.findFirst({
      where: { id: assignmentA1.id, ...STUDENT_ASSIGNMENT_WHERE(studentA1.id) },
      select: { id: true },
    });
    const forbiddenA2 = await db.assignment.findFirst({
      where: { id: assignmentA2.id, ...STUDENT_ASSIGNMENT_WHERE(studentA1.id) },
      select: { id: true },
    });
    const outsiderA1 = await db.assignment.findFirst({
      where: { id: assignmentA1.id, ...STUDENT_ASSIGNMENT_WHERE(outsiderStudent.id) },
      select: { id: true },
    });
    check("۹) هنرجوی A1 فقط تکلیف A1 را می‌بیند", visibleA1 !== null);
    check("۹) هنرجوی A1 به تکلیف A2 دسترسی مستقیم ندارد", forbiddenA2 === null);
    check("۹) هنرجوی غیرعضو به تکلیف دسترسی ندارد", outsiderA1 === null);

    const routeSource = await fs.readFile(
      path.resolve("src/app/api/submissions/route.ts"),
      "utf8"
    );
    check(
      "۹) مسیر ارسال گروه را از ورودی کلاینت (form.get(\"groupId\")) نمی‌خواند",
      !/form\.get\(\s*["']groupId["']\s*\)/.test(routeSource)
    );
    check(
      "۹) مسیر ارسال دیگر از teacherCourse بر اساس کل دوره انتخاب گیرنده نمی‌کند",
      !/db\.teacherCourse\.findMany/.test(routeSource)
    );
  } finally {
    await db.$disconnect();
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.error("موارد ناموفق:", failures);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
