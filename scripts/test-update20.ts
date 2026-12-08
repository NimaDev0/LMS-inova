/**
 * آپدیت ۲۰ — تست «بارگذاری بیشتر» دوره‌ها و صفحه‌بندی تکالیف در سه پنل
 *
 *   npm run test:update20
 *
 * روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود؛ دیتابیس اصلی دست نمی‌خورد.
 *
 * پوشش:
 *   ۱) دوره‌های ادمین: ۶ مورد در بار اول، ۶ مورد در هر بار، بدون تکرار/جاافتادن
 *   ۲) جست‌وجوی سمت سرور دوره‌های ادمین و شروع دوباره از ابتدا
 *   ۳) دوره‌های مدرس: فقط دوره‌های خودش، ۶ مورد در هر بار
 *   ۴) دوره‌های هنرجو: فقط دوره‌های فعال خودش، ۶ مورد در هر بار
 *   ۵) تکالیف هنرجو: صفحه‌بندی ۱۰ موردی سمت سرور + فیلتر وضعیت + آمار
 *   ۶) تکالیف ادمین/مدرس: همان صفحه‌بندی ۱۰ موردی (حفظ رفتار فعلی)
 *   ۷) اعتبارسنجی پارامترها و ثابت‌ها
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.join("storage", "bench", "update20-test.db");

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

  // ایمپورت پویا بعد از تنظیم DATABASE_URL تا کلاینت پروژه به کپی وصل شود
  const { db } = await import("../src/lib/db");
  const courseListing = await import("../src/lib/course-listing");
  const courseTypes = await import("../src/lib/course-listing-types");
  const studentAssignments = await import("../src/lib/student-assignments");
  const assignmentAdmin = await import("../src/lib/assignment-admin");
  const assignmentShared = await import("../src/lib/assignment-admin-shared");

  const stamp = Date.now().toString(36);
  const marker = `zzq-${stamp}`;

  try {
    // ---------------- داده آزمایشی ----------------
    const teacherA = await db.user.create({
      data: { fullName: `مدرس آ ${stamp}`, username: `u20-ta-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });
    const teacherB = await db.user.create({
      data: { fullName: `مدرس ب ${stamp}`, username: `u20-tb-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });

    // ۱۴ دوره؛ ۹ تا برای مدرس A، ۳ تا برای مدرس B، ۲ تا بدون مدرس
    const courses: { id: number; title: string }[] = [];
    for (let i = 1; i <= 14; i++) {
      courses.push(
        await db.course.create({
          data: { title: `دوره ${marker}-${String(i).padStart(2, "0")}`, description: "توضیح دوره" },
        })
      );
    }
    await db.teacherCourse.createMany({
      data: [
        ...courses.slice(0, 9).map((course) => ({ teacherId: teacherA.id, courseId: course.id })),
        ...courses.slice(9, 12).map((course) => ({ teacherId: teacherB.id, courseId: course.id })),
      ],
    });

    const studentA = await db.user.create({
      data: { fullName: `هنرجوی آ ${stamp}`, username: `u20-sa-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    const studentB = await db.user.create({
      data: { fullName: `هنرجوی ب ${stamp}`, username: `u20-sb-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });

    // هنرجوی A در ۸ دوره ثبت‌نام دارد؛ یکی از آن‌ها غیرفعال می‌شود
    const enrolled = courses.slice(0, 8);
    await db.courseEnrollment.createMany({
      data: enrolled.map((course) => ({ studentId: studentA.id, courseId: course.id })),
    });
    await db.course.update({ where: { id: enrolled[7]!.id }, data: { isActive: false } });
    await db.courseEnrollment.create({
      data: { studentId: studentB.id, courseId: courses[13]!.id },
    });

    // ۲۳ تکلیف در دوره اول برای هنرجوی A
    const courseA = enrolled[0]!;
    const now = Date.now();
    const statuses: ("NONE" | "SUBMITTED" | "NEEDS_REVISION" | "EVALUATED")[] = [
      ...Array.from({ length: 8 }, () => "NONE" as const),
      ...Array.from({ length: 6 }, () => "SUBMITTED" as const),
      ...Array.from({ length: 4 }, () => "NEEDS_REVISION" as const),
      ...Array.from({ length: 5 }, () => "EVALUATED" as const),
    ];
    const assignmentRows: { id: number; status: string }[] = [];
    for (let i = 0; i < statuses.length; i++) {
      const assignment = await db.assignment.create({
        data: {
          courseId: courseA.id,
          title: `تکلیف ${marker}-${String(i + 1).padStart(2, "0")}`,
          description: "شرح تکلیف",
          maxScore: 20,
          publishedAt: new Date(now - 7 * 24 * 60 * 60 * 1000),
          dueAt: new Date(now + (i + 1) * 60 * 60 * 1000),
        },
      });
      const status = statuses[i]!;
      if (status !== "NONE") {
        await db.submission.create({
          data: { assignmentId: assignment.id, studentId: studentA.id, status },
        });
      }
      assignmentRows.push({ id: assignment.id, status });
    }

    // ---------------- ۱) ثابت‌ها ----------------
    check("اندازه صفحه دوره‌ها ۶ است", courseTypes.COURSE_PAGE_SIZE === 6, courseTypes.COURSE_PAGE_SIZE);
    check(
      "اندازه صفحه تکالیف هنرجو ۱۰ است",
      studentAssignments.STUDENT_ASSIGNMENT_PAGE_SIZE === 10
    );
    check("اندازه صفحه تکالیف ادمین/مدرس ۱۰ است", assignmentShared.ASSIGNMENT_PAGE_SIZE === 10);
    check("شروع نامعتبر صفر می‌شود", courseTypes.normalizeCourseOffset(-3) === 0);
    check("شروع اعشاری صفر می‌شود", courseTypes.normalizeCourseOffset(2.5) === 0);
    check("عبارت جست‌وجو یکدست می‌شود", courseTypes.normalizeCourseQuery("  دوره   تست ") === "دوره تست");
    check("عبارت جست‌وجوی خالی خالی می‌ماند", courseTypes.normalizeCourseQuery(undefined) === "");

    // ---------------- ۲) دوره‌های ادمین: بارگذاری بیشتر ----------------
    const adminFirst = await courseListing.loadAdminCoursesChunk();
    check("ادمین/دوره: بار اول دقیقاً ۶ رکورد", adminFirst.rows.length === 6, adminFirst.rows.length);
    check("ادمین/دوره: شماره شروع بعدی ۶ است", adminFirst.nextOffset === 6, adminFirst.nextOffset);
    check("ادمین/دوره: تعداد کل برگردانده می‌شود", adminFirst.total >= 14, adminFirst.total);

    const adminSecond = await courseListing.loadAdminCoursesChunk({ offset: adminFirst.nextOffset! });
    check("ادمین/دوره: بار دوم ۶ رکورد", adminSecond.rows.length === 6, adminSecond.rows.length);
    check(
      "ادمین/دوره: هیچ رکورد تکراری بین دو بار نیست",
      adminSecond.rows.every((row) => adminFirst.rows.every((first) => first.id !== row.id))
    );

    const seenCourseIds = new Map<number, number>();
    let offset: number | null = 0;
    let batches = 0;
    while (offset !== null && batches < 500) {
      const chunk = await courseListing.loadAdminCoursesChunk({ offset });
      check(
        `ادمین/دوره: هر بار حداکثر ۶ رکورد (بار ${batches + 1})`,
        chunk.rows.length <= 6,
        chunk.rows.length
      );
      for (const row of chunk.rows) seenCourseIds.set(row.id, (seenCourseIds.get(row.id) ?? 0) + 1);
      offset = chunk.nextOffset;
      batches += 1;
    }
    check("ادمین/دوره: زنجیره بارگذاری پایان می‌یابد", offset === null);
    check(
      "ادمین/دوره: هیچ رکوردی دو بار نیامده",
      [...seenCourseIds.values()].every((count) => count === 1)
    );
    check(
      "ادمین/دوره: مجموع بارگذاری برابر total",
      seenCourseIds.size === adminFirst.total,
      `${seenCourseIds.size} vs ${adminFirst.total}`
    );

    const beyond = await courseListing.loadAdminCoursesChunk({ offset: 100_000 });
    check("ادمین/دوره: شروع خارج از بازه → فهرست خالی", beyond.rows.length === 0 && beyond.nextOffset === null);

    // ---------------- ۳) جست‌وجوی دوره‌های ادمین ----------------
    const search = await courseListing.loadAdminCoursesChunk({ q: marker });
    check("جست‌وجوی ادمین: فقط دوره‌های منطبق (۱۴)", search.total === 14, search.total);
    check("جست‌وجوی ادمین: صفحه اول ۶ نتیجه", search.rows.length === 6, search.rows.length);
    check(
      "جست‌وجوی ادمین: همه نتایج شامل عبارت‌اند",
      search.rows.every((row) => row.title.includes(marker) || row.description.includes(marker))
    );

    const searchSecond = await courseListing.loadAdminCoursesChunk({
      q: marker,
      offset: search.nextOffset!,
    });
    check(
      "جست‌وجوی ادمین: صفحه دوم نتیجه تکراری ندارد",
      searchSecond.rows.every((row) => search.rows.every((first) => first.id !== row.id))
    );

    // جست‌وجوی عبارت جدید از ابتدا شروع می‌شود و نتایج قبلی را تکرار نمی‌کند
    const exact = await courseListing.loadAdminCoursesChunk({ q: `${marker}-03` });
    check("جست‌وجوی ادمین: عبارت دقیق یک نتیجه دارد", exact.total === 1, exact.total);
    check(
      "جست‌وجوی ادمین: نتیجه عبارت دقیق همان دوره است",
      exact.rows[0]?.title === courses[2]!.title,
      exact.rows[0]?.title
    );
    check("جست‌وجوی ادمین: نتیجه یکتاسر نیازی به بارگذاری بیشتر ندارد", exact.nextOffset === null);

    const spaced = await courseListing.loadAdminCoursesChunk({ q: `   ${marker}   ` });
    check("جست‌وجوی ادمین: فاصله اضافه نتیجه را تغییر نمی‌دهد", spaced.total === 14, spaced.total);

    const none = await courseListing.loadAdminCoursesChunk({ q: `no-such-${marker}` });
    check("جست‌وجوی ادمین: عبارت بی‌نتیجه → صفر", none.total === 0 && none.rows.length === 0);

    // ---------------- ۴) دوره‌های مدرس ----------------
    const teacherFirst = await courseListing.loadTeacherCoursesChunk({ teacherId: teacherA.id });
    check("مدرس/دوره: فقط ۹ دوره خودش", teacherFirst.total === 9, teacherFirst.total);
    check("مدرس/دوره: بار اول ۶ رکورد", teacherFirst.rows.length === 6, teacherFirst.rows.length);
    check("مدرس/دوره: شماره شروع بعدی ۶", teacherFirst.nextOffset === 6, teacherFirst.nextOffset);
    check(
      "مدرس/دوره: همه ردیف‌ها در محدوده خودش هستند",
      teacherFirst.rows.every((row) => courses.slice(0, 9).some((course) => course.id === row.id))
    );

    const teacherSecond = await courseListing.loadTeacherCoursesChunk({
      teacherId: teacherA.id,
      offset: teacherFirst.nextOffset!,
    });
    check("مدرس/دوره: بار دوم ۳ رکورد", teacherSecond.rows.length === 3, teacherSecond.rows.length);
    check("مدرس/دوره: پایان فهرست", teacherSecond.nextOffset === null);
    check(
      "مدرس/دوره: دوره‌های مدرس دیگر نمایش داده نمی‌شوند",
      [...teacherFirst.rows, ...teacherSecond.rows].every(
        (row) => !courses.slice(9).some((course) => course.id === row.id)
      )
    );

    const teacherBChunk = await courseListing.loadTeacherCoursesChunk({ teacherId: teacherB.id });
    check("مدرس/دوره: مدرس B فقط ۳ دوره خودش", teacherBChunk.total === 3, teacherBChunk.total);
    check(
      "مدرس/دوره: مدرس B دوره‌های A را نمی‌بیند",
      teacherBChunk.rows.every((row) => courses.slice(9, 12).some((course) => course.id === row.id))
    );

    // ---------------- ۵) دوره‌های هنرجو ----------------
    const studentFirst = await courseListing.loadStudentCoursesChunk({ studentId: studentA.id });
    check("هنرجو/دوره: فقط دوره‌های فعال خودش (۷)", studentFirst.total === 7, studentFirst.total);
    check("هنرجو/دوره: بار اول ۶ رکورد", studentFirst.rows.length === 6, studentFirst.rows.length);
    check("هنرجو/دوره: شماره شروع بعدی ۶", studentFirst.nextOffset === 6, studentFirst.nextOffset);
    check(
      "هنرجو/دوره: دوره غیرفعال نمایش داده نمی‌شود",
      studentFirst.rows.every((row) => row.id !== enrolled[7]!.id)
    );

    const studentSecond = await courseListing.loadStudentCoursesChunk({
      studentId: studentA.id,
      offset: studentFirst.nextOffset!,
    });
    check("هنرجو/دوره: بار دوم ۱ رکورد", studentSecond.rows.length === 1, studentSecond.rows.length);
    check(
      "هنرجو/دوره: هیچ رکورد تکراری بین دو بار نیست",
      studentSecond.rows.every((row) => studentFirst.rows.every((first) => first.id !== row.id))
    );
    check("هنرجو/دوره: پایان فهرست", studentSecond.nextOffset === null);
    check(
      "هنرجو/دوره: دوره هنرجوی دیگر نمایش داده نمی‌شود",
      [...studentFirst.rows, ...studentSecond.rows].every((row) => row.id !== courses[13]!.id)
    );

    const otherStudent = await courseListing.loadStudentCoursesChunk({ studentId: studentB.id });
    check("هنرجو/دوره: هنرجوی B فقط ۱ دوره خودش", otherStudent.total === 1, otherStudent.total);

    // ---------------- ۶) تکالیف هنرجو ----------------
    const page1 = await studentAssignments.loadStudentAssignmentsPage({
      studentId: studentA.id,
      status: "all",
      page: 1,
    });
    check("هنرجو/تکلیف: ۲۳ تکلیف قابل مشاهده", page1.total === 23, page1.total);
    check("هنرجو/تکلیف: ۳ صفحه", page1.totalPages === 3, page1.totalPages);
    check("هنرجو/تکلیف: هر صفحه ۱۰ رکورد", page1.items.length === 10, page1.items.length);
    check(
      "هنرجو/تکلیف: آمار باز/ارسال‌شده/اصلاح/ارزیابی‌شده",
      page1.stats.open === 8 &&
        page1.stats.submitted === 6 &&
        page1.stats.revision === 4 &&
        page1.stats.evaluated === 5,
      page1.stats
    );

    const page2 = await studentAssignments.loadStudentAssignmentsPage({
      studentId: studentA.id,
      status: "all",
      page: 2,
    });
    check("هنرجو/تکلیف: صفحه دوم ۱۰ رکورد", page2.items.length === 10, page2.items.length);
    check(
      "هنرجو/تکلیف: رکورد تکراری بین صفحات نیست",
      page2.items.every((row) => page1.items.every((first) => first.id !== row.id))
    );

    const page3 = await studentAssignments.loadStudentAssignmentsPage({
      studentId: studentA.id,
      status: "all",
      page: 3,
    });
    check("هنرجو/تکلیف: صفحه سوم ۳ رکورد", page3.items.length === 3, page3.items.length);
    check("هنرجو/تکلیف: صفحه سوم پایان فهرست است", page3.page === 3);

    const allPageIds = new Set(
      [...page1.items, ...page2.items, ...page3.items].map((row) => row.id)
    );
    check("هنرجو/تکلیف: مجموع صفحات برابر total", allPageIds.size === 23, allPageIds.size);
    check(
      "هنرجو/تکلیف: هیچ تکلیفی جا نیفتاده",
      assignmentRows.every((row) => allPageIds.has(row.id))
    );

    const sortedDue = [...page1.items].map((row) => row.dueAt.getTime());
    check(
      "هنرجو/تکلیف: مرتب‌سازی مهلت نزدیک‌تر اول حفظ شده",
      sortedDue.every((value, index) => index === 0 || sortedDue[index - 1]! <= value)
    );

    const clamped = await studentAssignments.loadStudentAssignmentsPage({
      studentId: studentA.id,
      status: "all",
      page: 99,
    });
    check("هنرجو/تکلیف: صفحه بزرگ به آخرین صفحه محدود می‌شود", clamped.page === 3, clamped.page);

    const openPage = await studentAssignments.loadStudentAssignmentsPage({
      studentId: studentA.id,
      status: "open",
      page: 1,
    });
    check("هنرجو/فیلتر: تکالیف باز ۸ مورد", openPage.total === 8, openPage.total);
    check(
      "هنرجو/فیلتر: همه ردیف‌های باز پاسخ ندارند",
      openPage.items.every((row) => row.submission === null)
    );

    const submittedPage = await studentAssignments.loadStudentAssignmentsPage({
      studentId: studentA.id,
      status: "submitted",
      page: 1,
    });
    check("هنرجو/فیلتر: ارسال‌شده ۶ مورد", submittedPage.total === 6, submittedPage.total);
    check(
      "هنرجو/فیلتر: وضعیت ردیف‌ها SUBMITTED است",
      submittedPage.items.every((row) => row.submission?.status === "SUBMITTED")
    );

    const revisionPage = await studentAssignments.loadStudentAssignmentsPage({
      studentId: studentA.id,
      status: "revision",
      page: 1,
    });
    check("هنرجو/فیلتر: نیازمند اصلاح ۴ مورد", revisionPage.total === 4, revisionPage.total);

    const evaluatedPage = await studentAssignments.loadStudentAssignmentsPage({
      studentId: studentA.id,
      status: "evaluated",
      page: 1,
    });
    check("هنرجو/فیلتر: ارزیابی‌شده ۵ مورد", evaluatedPage.total === 5, evaluatedPage.total);

    const otherStudentAssignments = await studentAssignments.loadStudentAssignmentsPage({
      studentId: studentB.id,
      status: "all",
      page: 1,
    });
    check(
      "هنرجو/دسترسی: تکالیف هنرجوی دیگر دیده نمی‌شود",
      otherStudentAssignments.total === 0,
      otherStudentAssignments.total
    );

    check("فیلتر نامعتبر «همه» می‌شود", studentAssignments.parseStudentAssignmentStatus("hack") === "all");
    check("فیلتر معتبر پذیرفته می‌شود", studentAssignments.parseStudentAssignmentStatus("open") === "open");

    // ---------------- ۷) تکالیف ادمین و مدرس (حفظ رفتار ۱۰ موردی) ----------------
    const adminList = await assignmentAdmin.listManagedAssignments({
      where: { courseId: { in: courses.map((course) => course.id) } },
      page: 1,
    });
    check("ادمین/تکلیف: ۲۳ تکلیف", adminList.total === 23, adminList.total);
    check("ادمین/تکلیف: هر صفحه ۱۰ رکورد", adminList.items.length <= 10, adminList.items.length);
    check("ادمین/تکلیف: ۳ صفحه", adminList.totalPages === 3, adminList.totalPages);
    check(
      "ادمین/تکلیف: فقط دوره‌های محدوده",
      adminList.items.every((row) => courses.some((course) => course.title === row.courseTitle))
    );

    const adminPage2 = await assignmentAdmin.listManagedAssignments({
      where: { courseId: { in: courses.map((course) => course.id) } },
      page: 2,
    });
    check(
      "ادمین/تکلیف: صفحه دوم بدون هم‌پوشانی",
      adminPage2.items.every((row) => adminList.items.every((first) => first.id !== row.id))
    );

    const teacherAssignments = await assignmentAdmin.listManagedAssignments({
      where: { courseId: { in: courses.slice(0, 9).map((course) => course.id) } },
      page: 1,
    });
    check("مدرس/تکلیف: صفحه‌بندی ۱۰ موردی", teacherAssignments.items.length <= 10);
    check("مدرس/تکلیف: total دوره‌های مجاز", teacherAssignments.total === 23, teacherAssignments.total);

    const teacherAssignmentsOther = await assignmentAdmin.listManagedAssignments({
      where: { courseId: { in: courses.slice(9).map((course) => course.id) } },
      page: 1,
    });
    check("مدرس/تکلیف: تکالیف دوره دیگران دیده نمی‌شود", teacherAssignmentsOther.total === 0);

    check("صفحه تکلیف نامعتبر → ۱", assignmentAdmin.parseAssignmentPage("x") === 1);
    check("صفحه تکلیف صفر → ۱", assignmentAdmin.parseAssignmentPage("0") === 1);
  } finally {
    await db.$disconnect();
  }

  console.log(`\n${pass} تست موفق، ${fail} تست ناموفق`);
  if (fail > 0) {
    console.error("تست‌های ناموفق:", failures.join(" | "));
    process.exitCode = 1;
  }
  await fs.rm(TMP_DB, { force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
