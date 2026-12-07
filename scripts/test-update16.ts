/**
 * تست‌های صحت و دسترسی کارنامه (آپدیت ۱۶)
 *
 * اجرا (فقط روی کپی کاری دیتابیس):
 *   DATABASE_URL="file:../../storage/bench/update16/work.db" npx tsx scripts/test-update16.ts
 *
 * پیش‌نیاز: اجرای scripts/update16-fixtures.mjs روی همان کپی.
 */
import { PrismaClient } from "@prisma/client";
import { getReportCard } from "../src/lib/report-card";

const url = process.env.DATABASE_URL ?? "";
if (!/storage[\\/]bench[\\/]update16[\\/]/.test(url)) {
  console.error("REFUSED: DATABASE_URL must point inside storage/bench/update16 — got:", url);
  process.exit(1);
}

const db = new PrismaClient();

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`  ✓ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.error(`  ✗ ${name}`, extra === undefined ? "" : JSON.stringify(extra));
  }
}

async function main() {
  const studentA = await db.user.findUniqueOrThrow({ where: { username: "qa.u16.student" } });
  const studentB = await db.user.findUniqueOrThrow({ where: { username: "qa.u16.student2" } });

  console.log("\n[۱] کارنامه کلی هنرجوی الف");
  const report = await getReportCard(studentA.id);
  check("کارنامه ساخته می‌شود", Boolean(report));
  if (!report) return;

  const course = report.courses.find((row) => row.title.startsWith("[QA-U16]"));
  check("دوره آزمایشی در کارنامه هست", Boolean(course));
  if (!course) return;

  check("تعداد دوره‌ها = ۱", report.summary.courseCount === 1, report.summary.courseCount);
  check(
    "تکالیف قابل مشاهده = ۴ (بایگانی و تکلیف هنرجوی دیگر حذف شده‌اند)",
    course.assignmentCount === 4,
    course.assignmentCount
  );
  check("ارزیابی معتبر = ۲", course.evaluatedCount === 2, course.evaluatedCount);
  check("در انتظار ارزیابی = ۱", course.pendingCount === 1, course.pendingCount);
  check("ارسال‌نشده = ۱", course.notSubmittedCount === 1, course.notSubmittedCount);
  check("مجموع نمره = ۷۷ (۱۷ + ۶۰)", course.scoreTotal === 77, course.scoreTotal);
  check("مجموع سقف ارزیابی‌شده = ۱۲۰ (۲۰ + ۱۰۰)", course.scoreMaxTotal === 120, course.scoreMaxTotal);
  check("درصد = ۶۴٫۲", course.percent === 64.2, course.percent);
  check("بازخوردها = ۲", course.feedbackCount === 2, course.feedbackCount);
  check(
    "تکلیف ارزیابی‌نشده صفر محسوب نشده",
    course.scoreTotal === 77 && course.evaluatedCount === 2
  );
  check(
    "تکلیف بایگانی‌شده با امتیاز خارج‌شده در محاسبات نیست",
    course.scoreMaxTotal === 120
  );
  check("تکلیف مخصوص هنرجوی دیگر دیده نمی‌شود", course.assignmentCount === 4);

  console.log("\n[۲] حضور و غیاب");
  check("فقط جلسه برگزارشده شمرده می‌شود", course.attendance.heldSessions === 1, course.attendance);
  check("PRESENT = ۱", course.attendance.PRESENT === 1, course.attendance.PRESENT);
  check("LATE = ۱", course.attendance.LATE === 1, course.attendance.LATE);
  check("UNRECORDED = ۱", course.attendance.UNRECORDED === 1, course.attendance.UNRECORDED);
  check("ABSENT = ۰ (UNRECORDED غیبت نیست)", course.attendance.ABSENT === 0);
  check("خلاصه کلی حضور با دوره هم‌خوان است", report.summary.attendance.PRESENT === 1);
  check(
    "جلسه SCHEDULED و ACTIVE در شمارش برگزارشده نیستند",
    report.summary.attendance.heldSessions === 1
  );

  console.log("\n[۳] وضعیت کارنامه");
  check("برچسب وضعیت = دارای ارزیابی", course.status === "EVALUATED", course.status);
  check("وضعیت کلی کارنامه = دارای ارزیابی", report.summary.status === "EVALUATED");

  console.log("\n[۴] جزئیات نمرات");
  const detail = await getReportCard(studentA.id, { courseId: course.id, withGrades: true });
  const detailCourse = detail?.courses[0];
  check("جزئیات دوره بارگذاری می‌شود", Boolean(detailCourse));
  const grades = detailCourse?.grades ?? [];
  check("چهار ردیف نمره", grades.length === 4, grades.length);

  const g1 = grades.find((row) => row.maxScore === 20);
  const g2 = grades.find((row) => row.maxScore === 100);
  const g3 = grades.find((row) => row.maxScore === 10);
  const g4 = grades.find((row) => row.maxScore === 5);

  check("نمره تکلیف سقف ۲۰ = ۱۷", g1?.score === 17, g1);
  check("سقف نمره از خود تکلیف خوانده می‌شود", g1?.maxScore === 20 && g2?.maxScore === 100);
  check(
    "چند ارزیابی: فقط نمره نهایی معتبر = ۶۰",
    g2?.score === 60,
    g2?.score
  );
  check(
    "بازخورد ارزیابی نهایی نمایش داده می‌شود",
    g2?.feedback === "نسخه اصلاح‌شده پذیرفته شد.",
    g2?.feedback
  );
  check("تاریخ ارزیابی ثبت شده است", Boolean(g2?.evaluatedAt));
  check("تکلیف ارزیابی‌نشده نمره ندارد", g3?.score === null && g3?.submissionStatus === "SUBMITTED", g3);
  check("تکلیف ارسال‌نشده نمره ندارد", g4?.score === null && g4?.submissionStatus === null, g4);
  check(
    "نمرات تکراری/بی‌اعتبار در مجموع نیست",
    (detailCourse?.scoreTotal ?? 0) === 77
  );

  console.log("\n[۵] دسترسی داده");
  const otherCourse = await db.course.findFirst({
    where: { id: { not: course.id } },
    select: { id: true },
  });
  if (otherCourse) {
    const foreign = await getReportCard(studentA.id, { courseId: otherCourse.id, withGrades: true });
    check("دوره‌ای که هنرجو در آن ثبت‌نام نکرده، کارنامه نمی‌دهد", foreign === null);
  }
  const cardOfB = await getReportCard(studentB.id);
  check("کارنامه هنرجوی دیگر مستقل است", Boolean(cardOfB));
  check(
    "داده هنرجوی دیگر در کارنامه الف نیست",
    !(report.courses[0]?.grades ?? []).some((row) => row.title.includes("هنرجوی دیگر"))
  );
  check(
    "کارنامه هنرجوی ب فقط تکلیف مجاز خودش را می‌بیند",
    cardOfB?.courses[0]?.assignmentCount === 5,
    cardOfB?.courses[0]?.assignmentCount
  );
  check(
    "درصد هنرجوی ب = ۹۱٫۷ (۱۱ از ۱۲)",
    cardOfB?.courses[0]?.percent === 91.7,
    cardOfB?.courses[0]?.percent
  );

  const missing = await db.user.findFirst({ where: { username: "no-such-user-u16" } });
  check("شناسه ناموجود کارنامه نمی‌دهد", missing === null && (await getReportCard(999_999)) === null);

  console.log("\n[۶] دستاوردها جدا از نمرات درسی");
  check(
    "امتیاز گیمیفیکیشن با درصد درسی مخلوط نشده",
    report.achievements.gamificationScore === 77 &&
      report.summary.scoreTotal === 77 &&
      report.summary.percent === 64.2,
    {
      gamification: report.achievements.gamificationScore,
      percent: report.summary.percent,
    }
  );
}

main()
  .catch((error) => {
    console.error("TEST ERROR:", error);
    fail += 1;
  })
  .finally(async () => {
    await db.$disconnect();
    console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
    if (failures.length > 0) console.log("ناموفق‌ها:", failures.join(" | "));
    process.exit(fail === 0 ? 0 : 1);
  });
