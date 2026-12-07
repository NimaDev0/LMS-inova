/**
 * اصلاحیه — تست «آخرین نشان‌های کسب‌شده» پنل مدرس
 *
 * روی یک کپی ایزوله از دیتابیس اجرا می‌شود (هیچ نوشتنی روی dev.db اصلی نیست):
 *   npm run test:teacher-badges
 *
 * پوشش تست:
 *   ۱) صفحه‌بندی سمت سرور: ۱۰ مورد در هر صفحه، تعداد صفحات، ترتیب پایدار
 *   ۲) محدودیت دامنه: مدرس فقط نشان هنرجویان دوره‌های خودش را می‌بیند/حذف می‌کند
 *   ۳) حذف تکی و حذف گروهی (Multi-select)
 *   ۴) دسترسی: نقش غیرمدرس، مدرس غیرفعال و شناسه خارج از دامنه رد می‌شوند
 *   ۵) حفظ سایر داده‌ها: هنرجو، ثبت‌نام، امتیازها، تکالیف و سایر نشان‌ها دست‌نخورده
 */
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const TMP_DB = path.join("storage", "bench", "teacher-badges-test.db");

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
  const dbUrl = `file:${path.resolve(TMP_DB)}`;
  process.env.DATABASE_URL = dbUrl;

  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

  const shared = await import("../src/lib/teacher-badges-shared");
  const badges = await import("../src/lib/teacher-badges");
  const { parseServerPage } = await import("../src/lib/pagination");

  const stamp = Date.now().toString(36);
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();

  try {
    // ---------- داده آزمایشی ----------
    const teacherA = await prisma.user.create({
      data: { fullName: `مدرس نشان الف ${stamp}`, username: `tA-badge-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });
    const teacherB = await prisma.user.create({
      data: { fullName: `مدرس نشان ب ${stamp}`, username: `tB-badge-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });
    const teacherInactive = await prisma.user.create({
      data: {
        fullName: `مدرس غیرفعال ${stamp}`,
        username: `tI-badge-${stamp}`,
        passwordHash: "x",
        role: "TEACHER",
        isActive: false,
      },
    });

    const students = await prisma.user.createManyAndReturn({
      data: Array.from({ length: 23 }, (_, i) => ({
        fullName: `هنرجوی نشان ${i + 1} ${stamp}`,
        username: `st-badge-${stamp}-${i + 1}`,
        passwordHash: "x",
        role: "STUDENT",
      })),
      select: { id: true },
    });
    const outsider = await prisma.user.create({
      data: { fullName: `هنرجوی بیرونی ${stamp}`, username: `st-out-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });

    const courseA = await prisma.course.create({ data: { title: `دوره نشان الف ${stamp}` } });
    const courseB = await prisma.course.create({ data: { title: `دوره نشان ب ${stamp}` } });
    await prisma.teacherCourse.createMany({
      data: [
        { teacherId: teacherA.id, courseId: courseA.id },
        { teacherId: teacherB.id, courseId: courseB.id },
      ],
    });
    await prisma.courseEnrollment.createMany({
      data: students.map((row) => ({ studentId: row.id, courseId: courseA.id })),
    });
    // دو هنرجو در هر دو دوره هم ثبت‌نام‌اند تا «متمایز» بودن شمارش بررسی شود
    await prisma.courseEnrollment.createMany({
      data: students.slice(0, 2).map((row) => ({ studentId: row.id, courseId: courseB.id })),
    });
    await prisma.courseEnrollment.create({ data: { studentId: outsider.id, courseId: courseB.id } });

    const badge = await prisma.gamificationBadge.create({
      data: {
        code: `QA-BADGE-${stamp}`,
        title: `نشان آزمایشی ${stamp}`,
        kind: "SUCCESS_COUNT",
        threshold: 1,
        isActive: true,
      },
    });

    const awardsA = await prisma.studentBadge.createManyAndReturn({
      data: students.map((row, index) => ({
        studentId: row.id,
        badgeId: badge.id,
        awardedAt: new Date(now - index * day),
        dedupeKey: `qa-a-${stamp}-${row.id}`,
      })),
      select: { id: true, studentId: true },
    });
    const awardsB = await prisma.studentBadge.createManyAndReturn({
      data: [outsider.id, students[0].id].map((studentId, index) => ({
        studentId,
        badgeId: badge.id,
        awardedAt: new Date(now - 30 * day - index * day),
        dedupeKey: `qa-b-${stamp}-${studentId}`,
      })),
      select: { id: true, studentId: true },
    });
    const outsiderAward = awardsB[0];

    // سوابق آموزشی که نباید تغییر کنند
    const assignment = await prisma.assignment.create({
      data: {
        courseId: courseA.id,
        title: `تکلیف نشان ${stamp}`,
        maxScore: 20,
        dueAt: new Date(now + day),
      },
    });
    const beforeScores = await prisma.studentScore.create({
      data: {
        studentId: students[0].id,
        courseId: courseA.id,
        assignmentId: assignment.id,
        score: 18,
        maxScore: 20,
        monthKey: "1405-09",
        submittedAt: new Date(now - day),
      },
    });
    const beforeStudentCount = await prisma.user.count();
    const beforeScoreCount = await prisma.studentScore.count();
    const beforeAssignmentCount = await prisma.assignment.count();
    const beforeEnrollmentCount = await prisma.courseEnrollment.count();

    // ---------- ۱) کمک‌کننده‌های صفحه‌بندی ----------
    console.log("\n[1] صفحه‌بندی سمت سرور");
    check("اندازه هر صفحه ۱۰ مورد است", shared.TEACHER_BADGE_PAGE_SIZE === 10);
    check("۰ مورد → یک صفحه", shared.teacherBadgeTotalPages(0) === 1);
    check("۱۰ مورد → یک صفحه", shared.teacherBadgeTotalPages(10) === 1);
    check("۱۱ مورد → دو صفحه", shared.teacherBadgeTotalPages(11) === 2);
    check("۲۳ مورد → سه صفحه", shared.teacherBadgeTotalPages(23) === 3);
    check(
      "آدرس صفحه ۱ بدون پارامتر",
      shared.teacherBadgePageHref("/teacher/badges", 1) === "/teacher/badges"
    );
    check(
      "آدرس صفحه ۲ پارامتر page دارد",
      shared.teacherBadgePageHref("/teacher/badges", 2) === "/teacher/badges?page=2"
    );
    check("پارامتر غیرعددی → صفحه ۱", parseServerPage("abc") === 1);

    // ---------- ۲) دامنه دسترسی و صفحه‌بندی داده ----------
    console.log("\n[2] دامنه مدرس و داده هر صفحه");
    const page1 = await badges.loadTeacherBadgeAwards({ teacherId: teacherA.id, page: 1 });
    const page3 = await badges.loadTeacherBadgeAwards({ teacherId: teacherA.id, page: 3 });
    // ۲۳ هنرجو در دوره الف + یک نشان اضافی که هنرجوی مشترک از دوره ب دارد
    check("تعداد کل فقط نشان‌های هنرجویان دوره مدرس است (۲۴)", page1.total === 24, page1.total);
    check("هنرجویان متمایز دوره‌ها ۲۳ نفرند", page1.studentCount === 23, page1.studentCount);
    check("صفحه ۱ دقیقاً ۱۰ مورد دارد", page1.rows.length === 10, page1.rows.length);
    check("صفحه ۳ چهار مورد دارد", page3.rows.length === 4, page3.rows.length);
    check("کل صفحات ۳ است", page1.totalPages === 3, page1.totalPages);
    check("صفحه بزرگ‌تر از کل به آخرین صفحه محدود می‌شود", (await badges.loadTeacherBadgeAwards({ teacherId: teacherA.id, page: 99 })).page === 3);
    check(
      "نشان هنرجوی بیرون از دامنه در فهرست مدرس الف نیست",
      !page1.rows.some((row) => row.studentId === outsider.id) &&
        !page3.rows.some((row) => row.studentId === outsider.id)
    );
    check(
      "هر مورد همراه نام هنرجو و عنوان نشان است (بدون N+1)",
      page1.rows.every((row) => Boolean(row.studentName) && Boolean(row.badgeTitle))
    );
    const idsAcrossPages = [...page1.rows, ...page3.rows].map((row) => row.id);
    check("تکرار بین صفحه‌ها نیست", new Set(idsAcrossPages).size === idsAcrossPages.length);
    check(
      "ترتیب نزولی زمان اعطا است",
      page1.rows.every((row, index) => index === 0 || page1.rows[index - 1].awardedAt >= row.awardedAt)
    );
    const outsiderScope = await badges.loadTeacherBadgeAwards({ teacherId: teacherB.id, page: 1 });
    check("مدرس ب فقط نشان هنرجویان خودش را می‌بیند (۴)", outsiderScope.total === 4, outsiderScope.total);

    // ---------- ۳) محدودیت نقش ----------
    console.log("\n[3] سطح دسترسی");
    const studentActor = await badges.deleteTeacherBadgeAwards({
      actor: { id: students[0].id, fullName: "هنرجو", role: "STUDENT", isActive: true },
      ids: [awardsA[0].id],
      operation: "single",
    });
    check("نقش هنرجو اجازه حذف ندارد", Boolean(studentActor.error) && studentActor.deleted === undefined);
    const inactiveActor = await badges.deleteTeacherBadgeAwards({
      actor: { id: teacherInactive.id, fullName: "مدرس غیرفعال", role: "TEACHER", isActive: false },
      ids: [awardsA[0].id],
      operation: "single",
    });
    check("مدرس غیرفعال اجازه حذف ندارد", Boolean(inactiveActor.error));
    const crossScope = await badges.deleteTeacherBadgeAwards({
      actor: { id: teacherA.id, fullName: teacherA.fullName, role: "TEACHER", isActive: true },
      ids: [outsiderAward.id],
      operation: "single",
    });
    check("حذف نشان خارج از دامنه رد می‌شود", Boolean(crossScope.error));
    check(
      "رکورد خارج از دامنه حذف نشده است",
      (await prisma.studentBadge.count({ where: { id: outsiderAward.id } })) === 1
    );
    const mixed = await badges.deleteTeacherBadgeAwards({
      actor: { id: teacherA.id, fullName: teacherA.fullName, role: "TEACHER", isActive: true },
      ids: [awardsA[0].id, outsiderAward.id],
      operation: "bulk",
    });
    check("درخواست ترکیبی مجاز/غیرمجاز کامل رد می‌شود", Boolean(mixed.error));
    check(
      "در درخواست ترکیبی هیچ رکوردی حذف نشد",
      (await prisma.studentBadge.count({ where: { id: { in: [awardsA[0].id, outsiderAward.id] } } })) === 2
    );
    const tooMany = await badges.deleteTeacherBadgeAwards({
      actor: { id: teacherA.id, fullName: teacherA.fullName, role: "TEACHER", isActive: true },
      ids: Array.from({ length: shared.TEACHER_BADGE_DELETE_LIMIT + 1 }, (_, i) => i + 1),
      operation: "bulk",
    });
    check("سقف تعداد در حذف گروهی رعایت می‌شود", Boolean(tooMany.error));
    const invalid = await badges.deleteTeacherBadgeAwards({
      actor: { id: teacherA.id, fullName: teacherA.fullName, role: "TEACHER", isActive: true },
      ids: [],
      operation: "bulk",
    });
    check("درخواست بدون شناسه رد می‌شود", Boolean(invalid.error));

    // ---------- ۴) حذف تکی ----------
    console.log("\n[4] حذف تکی");
    // هنرجوی مشترک دو نشان دارد؛ یکی حذف می‌شود و دیگری باید بماند
    const singleTarget = awardsA[0];
    const single = await badges.deleteTeacherBadgeAwards({
      actor: { id: teacherA.id, fullName: teacherA.fullName, role: "TEACHER", isActive: true },
      ids: [singleTarget.id],
      operation: "single",
    });
    check("حذف تکی موفق است", !single.error && single.deleted === 1, single);
    check(
      "همان رکورد حذف شد",
      (await prisma.studentBadge.count({ where: { id: singleTarget.id } })) === 0
    );
    check(
      "سایر نشان‌های همان هنرجو باقی مانده‌اند",
      (await prisma.studentBadge.count({ where: { studentId: singleTarget.studentId } })) >= 1
    );
    const afterSingle = await badges.loadTeacherBadgeAwards({ teacherId: teacherA.id, page: 1 });
    check("شمارش کل پس از حذف تکی ۲۳ است", afterSingle.total === 23, afterSingle.total);
    const repeat = await badges.deleteTeacherBadgeAwards({
      actor: { id: teacherA.id, fullName: teacherA.fullName, role: "TEACHER", isActive: true },
      ids: [singleTarget.id],
      operation: "single",
    });
    check("حذف تکراری خطا می‌دهد (بدون حذف داده دیگر)", Boolean(repeat.error));

    // ---------- ۵) حذف گروهی ----------
    console.log("\n[5] حذف گروهی");
    const bulkTargets = [awardsA[10].id, awardsA[11].id, awardsA[12].id];
    const bulk = await badges.deleteTeacherBadgeAwards({
      actor: { id: teacherA.id, fullName: teacherA.fullName, role: "TEACHER", isActive: true },
      ids: bulkTargets,
      operation: "bulk",
    });
    check("حذف گروهی هر سه رکورد را حذف می‌کند", !bulk.error && bulk.deleted === 3, bulk);
    check(
      "رکوردهای گروهی حذف شده‌اند",
      (await prisma.studentBadge.count({ where: { id: { in: bulkTargets } } })) === 0
    );
    const afterBulk = await badges.loadTeacherBadgeAwards({ teacherId: teacherA.id, page: 1 });
    check("شمارش کل پس از حذف گروهی ۲۰ است", afterBulk.total === 20, afterBulk.total);
    check("تعداد صفحات پس از حذف ۲ است", afterBulk.totalPages === 2, afterBulk.totalPages);

    // ---------- ۶) حفظ سایر داده‌ها ----------
    console.log("\n[6] سایر داده‌های آموزشی");
    check("هنرجوی حذف‌شده حساب خود را دارد", (await prisma.user.count()) === beforeStudentCount);
    check("امتیازها دست‌نخورده‌اند", (await prisma.studentScore.count()) === beforeScoreCount);
    check("تکالیف دست‌نخورده‌اند", (await prisma.assignment.count()) === beforeAssignmentCount);
    check("ثبت‌نام‌ها دست‌نخورده‌اند", (await prisma.courseEnrollment.count()) === beforeEnrollmentCount);
    check(
      "امتیاز همان هنرجو بدون تغییر است",
      (await prisma.studentScore.findUnique({ where: { id: beforeScores.id } }))?.score === 18
    );
    check(
      "نشان‌های هنرجویان دوره دیگر بدون تغییرند",
      (await prisma.studentBadge.count({ where: { id: { in: awardsB.map((row) => row.id) } } })) === 2
    );
    check(
      "نشان هنرجویان هنوز در دیتابیس وجود دارد",
      (await prisma.studentBadge.count({ where: { studentId: { in: students.map((row) => row.id) } } })) === 20
    );
  } finally {
    await prisma.$disconnect();
  }

  console.log(`\n${pass} تست موفق، ${fail} تست ناموفق`);
  if (fail > 0) {
    console.error("ناموفق‌ها:", failures.join(" | "));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
