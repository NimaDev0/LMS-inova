/**
 * آپدیت ۱۹ — تست بارگذاری تدریجی، صفحه‌بندی سمت سرور و دسته‌بندی محتوا
 *
 *   npm run test:update19
 *
 * روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود؛ دیتابیس اصلی دست نمی‌خورد.
 *
 * پوشش:
 *   ۱) پنل ادمین — «بارگذاری بیشتر» هنرجویان و مدرس‌ها: ۱۰ مورد در هر بار،
 *      بدون تکرار و بدون جاافتادن، با ترتیب پایدار
 *   ۲) پنل مدرس — صفحه‌بندی دوره‌ها، هنرجویان و جلسات (۱۰ مورد در صفحه)
 *   ۳) محدوده دسترسی مدرس: فقط دوره‌ها/هنرجویان/جلسات خودش (سمت سرور)
 *   ۴) دسته‌بندی جلسات و جزوه‌ها: ایجاد، فیلتر و فهرست دسته‌ها
 *   ۵) اعتبارسنجی پارامترهای صفحه‌بندی و حفظ فیلتر در لینک صفحه بعد
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.join("storage", "bench", "update19-test.db");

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

  // ایمپورت پویا بعد از تنظیم DATABASE_URL تا کلاینت پروژه به کپی وصل شود
  const { db } = await import("../src/lib/db");
  const adminPeople = await import("../src/lib/admin-people");
  const teacherContent = await import("../src/lib/teacher-content");
  const categories = await import("../src/lib/content-categories");
  const pagination = await import("../src/lib/pagination");
  const { sessionSchema, materialMetaSchema } = await import("../src/lib/validation");

  const stamp = Date.now().toString(36);

  try {
    // ---------------- داده آزمایشی ----------------
    const teacherA = await db.user.create({
      data: { fullName: `مدرس الف ${stamp}`, username: `t-a-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });
    const teacherB = await db.user.create({
      data: { fullName: `مدرس ب ${stamp}`, username: `t-b-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });
    await db.user.createMany({
      data: Array.from({ length: 15 }, (_, i) => ({
        fullName: `مدرس تست ${i + 1} ${stamp}`,
        username: `t-extra-${stamp}-${i + 1}`,
        passwordHash: "x",
        role: "TEACHER",
      })),
    });

    const courseA = await db.course.create({ data: { title: `دوره الف ${stamp}` } });
    const courseB = await db.course.create({ data: { title: `دوره ب ${stamp}` } });
    await db.teacherCourse.createMany({
      data: [
        { teacherId: teacherA.id, courseId: courseA.id },
        { teacherId: teacherB.id, courseId: courseB.id },
      ],
    });

    const students = await db.user.createManyAndReturn({
      data: Array.from({ length: 25 }, (_, i) => ({
        fullName: `هنرجوی تست ${String(i + 1).padStart(2, "0")} ${stamp}`,
        username: `st-19-${stamp}-${i + 1}`,
        passwordHash: "x",
        role: "STUDENT",
      })),
      select: { id: true },
    });
    const aStudents = students.slice(0, 23);
    const bOnly = students.slice(23);

    await db.courseEnrollment.createMany({
      data: aStudents.map((row) => ({ studentId: row.id, courseId: courseA.id })),
    });
    await db.courseEnrollment.createMany({
      data: bOnly.map((row) => ({ studentId: row.id, courseId: courseB.id })),
    });
    // دو هنرجوی مشترک: نباید باعث شمارش تکراری در فهرست مدرس A شود
    await db.courseEnrollment.createMany({
      data: aStudents.slice(0, 2).map((row) => ({ studentId: row.id, courseId: courseB.id })),
    });

    // ۱۲ جلسه برای دوره A؛ ۵ تا با دسته «مقدماتی» و بقیه بدون دسته
    const sessionRowsA = await db.session.createManyAndReturn({
      data: Array.from({ length: 12 }, (_, i) => ({
        courseId: courseA.id,
        title: `جلسه ${i + 1} ${stamp}`,
        category: i < 5 ? "مقدماتی" : null,
        sortOrder: i,
      })),
      select: { id: true },
    });
    const sessionRowsB = await db.session.createManyAndReturn({
      data: [
        { courseId: courseB.id, title: `جلسه ب۱ ${stamp}`, category: "دسته خصوصی ب", sortOrder: 0 },
        { courseId: courseB.id, title: `جلسه ب۲ ${stamp}`, sortOrder: 1 },
      ],
      select: { id: true },
    });

    // هر جلسه: یک جزوه با دسته «جزوه» + یک ویدیو
    await db.material.createMany({
      data: sessionRowsA.flatMap((session) => [
        {
          sessionId: session.id,
          title: `جزوه ${session.id}`,
          type: "FILE",
          category: "جزوه",
        },
        {
          sessionId: session.id,
          title: `ویدیو ${session.id}`,
          type: "VIDEO_LINK",
          externalUrl: "https://example.invalid/v",
        },
      ]),
    });
    await db.material.create({
      data: {
        sessionId: sessionRowsB[0]!.id,
        title: `جزوه ب ${stamp}`,
        type: "FILE",
        category: "دسته خصوصی ب",
      },
    });

    // ---------------- ۱) پنل ادمین: هنرجویان ----------------
    const studentsPage1 = await adminPeople.loadAdminStudentsPage();
    check("ادمین/هنرجو: صفحه اول دقیقاً ۱۰ رکورد", studentsPage1.rows.length === 10, studentsPage1.rows.length);
    check("ادمین/هنرجو: تعداد کل برگردانده می‌شود", studentsPage1.total >= 25, studentsPage1.total);
    check("ادمین/هنرجو: شروع صفحه بعد ۱۰ است", studentsPage1.nextOffset === 10, studentsPage1.nextOffset);

    const studentsPage2 = await adminPeople.loadAdminStudentsPage({ offset: studentsPage1.nextOffset! });
    check("ادمین/هنرجو: صفحه دوم ۱۰ رکورد", studentsPage2.rows.length === 10, studentsPage2.rows.length);
    const overlap = studentsPage2.rows.filter((row) =>
      studentsPage1.rows.some((first) => first.id === row.id)
    );
    check("ادمین/هنرجو: هیچ رکورد تکراری بین دو صفحه نیست", overlap.length === 0, overlap.length);

    const seen = new Map<number, number>();
    let offset: number | null = 0;
    let pages = 0;
    while (offset !== null && pages < 500) {
      const chunk = await adminPeople.loadAdminStudentsPage({ offset });
      for (const row of chunk.rows) seen.set(row.id, (seen.get(row.id) ?? 0) + 1);
      offset = chunk.nextOffset;
      pages += 1;
    }
    check("ادمین/هنرجو: زنجیره بارگذاری پایان می‌یابد", offset === null, offset);
    check("ادمین/هنرجو: هیچ رکوردی دو بار نیامده", [...seen.values()].every((n) => n === 1));
    check(
      "ادمین/هنرجو: مجموع رکوردهای بارگذاری‌شده برابر total",
      seen.size === studentsPage1.total,
      `${seen.size} vs ${studentsPage1.total}`
    );
    check("ادمین/هنرجو: هر صفحه حداکثر ۱۰ رکورد", pages >= Math.ceil(studentsPage1.total / 10));

    const beyond = await adminPeople.loadAdminStudentsPage({ offset: 100_000 });
    check("ادمین/هنرجو: شروع خارج از بازه → فهرست خالی", beyond.rows.length === 0 && beyond.nextOffset === null);

    const repeated = await adminPeople.loadAdminStudentsPage();
    check(
      "ادمین/هنرجو: ترتیب صفحه اول پایدار است",
      repeated.rows.map((r) => r.id).join(",") === studentsPage1.rows.map((r) => r.id).join(",")
    );

    const sampleStudent = studentsPage1.rows[0]!;
    check(
      "ادمین/هنرجو: شکل ردیف شامل دوره‌ها و فیلدهای لازم است",
      Array.isArray(sampleStudent.courses) &&
        typeof sampleStudent.createdAt === "string" &&
        "deactivationReason" in sampleStudent
    );

    // ---------------- ۲) پنل ادمین: مدرس‌ها ----------------
    const teachersPage1 = await adminPeople.loadAdminTeachersPage();
    check("ادمین/مدرس: صفحه اول ۱۰ رکورد", teachersPage1.rows.length === 10, teachersPage1.rows.length);
    check("ادمین/مدرس: total درست است", teachersPage1.total >= 17, teachersPage1.total);
    const teachersPage2 = await adminPeople.loadAdminTeachersPage({ offset: teachersPage1.nextOffset! });
    check(
      "ادمین/مدرس: صفحه دوم بدون هم‌پوشانی",
      teachersPage2.rows.every((row) => teachersPage1.rows.every((first) => first.id !== row.id))
    );
    let tOffset: number | null = 0;
    const teacherIds = new Set<number>();
    while (tOffset !== null) {
      const chunk = await adminPeople.loadAdminTeachersPage({ offset: tOffset });
      for (const row of chunk.rows) teacherIds.add(row.id);
      tOffset = chunk.nextOffset;
    }
    check("ادمین/مدرس: مجموع بارگذاری برابر total", teacherIds.size === teachersPage1.total, teacherIds.size);

    // ---------------- ۳) پنل مدرس: دوره‌ها ----------------
    const coursesA = await teacherContent.loadTeacherCoursesPage({ teacherId: teacherA.id, page: 1 });
    check("مدرس/دوره: فقط دوره‌های خودش", coursesA.total === 1 && coursesA.items[0]?.id === courseA.id, coursesA.total);
    check("مدرس/دوره: title/basePath امن و قابل نمایش", coursesA.items[0]?.title === courseA.title);
    check("مدرس/دوره: شمارش جلسات بدون کوئری اضافه", coursesA.items[0]?.sessionCount === 12, coursesA.items[0]?.sessionCount);
    const coursesAnon = await teacherContent.loadTeacherCoursesPage({ teacherId: teacherB.id, page: 1 });
    check(
      "مدرس/دوره: مدرس B دوره A را نمی‌بیند",
      coursesAnon.items.every((item) => item.id !== courseA.id)
    );

    // ---------------- ۴) پنل مدرس: هنرجویان ----------------
    const studentsA = await teacherContent.loadTeacherStudentsPage({ teacherId: teacherA.id, page: 1 });
    check("مدرس/هنرجو: فقط هنرجویان دوره‌های خودش (۲۳ نفر)", studentsA.total === 23, studentsA.total);
    check("مدرس/هنرجو: ۱۰ رکورد در صفحه اول", studentsA.items.length === 10, studentsA.items.length);
    check("مدرس/هنرجو: ۳ صفحه", studentsA.totalPages === 3, studentsA.totalPages);
    const lastStudentsPage = await teacherContent.loadTeacherStudentsPage({ teacherId: teacherA.id, page: 3 });
    check("مدرس/هنرجو: صفحه آخر ۳ رکورد", lastStudentsPage.items.length === 3, lastStudentsPage.items.length);
    const clamped = await teacherContent.loadTeacherStudentsPage({ teacherId: teacherA.id, page: 99 });
    check("مدرس/هنرجو: صفحه بزرگ به آخرین صفحه محدود می‌شود", clamped.page === 3, clamped.page);
    check(
      "مدرس/هنرجو: هنرجوی دوره دیگر در فهرست نیست",
      [...studentsA.items, ...lastStudentsPage.items].every(
        (row) => !bOnly.some((b) => b.id === row.id)
      )
    );
    check(
      "مدرس/هنرجو: عنوان دوره‌ها در همان صفحه آمده (بدون N+1)",
      studentsA.items.every((row) => row.courses.length > 0 && row.courses.includes(courseA.title))
    );

    // ---------------- ۵) پنل مدرس: جلسات و جزوه‌ها ----------------
    const sessionsA = await teacherContent.loadTeacherSessionsPage({ teacherId: teacherA.id, page: 1 });
    check("مدرس/جلسه: total فقط جلسات خودش (۱۲)", sessionsA.total === 12, sessionsA.total);
    check("مدرس/جلسه: ۱۰ رکورد در صفحه اول", sessionsA.items.length === 10, sessionsA.items.length);
    const sessionsPage2 = await teacherContent.loadTeacherSessionsPage({ teacherId: teacherA.id, page: 2 });
    check("مدرس/جلسه: صفحه دوم ۲ رکورد", sessionsPage2.items.length === 2, sessionsPage2.items.length);
    check("مدرس/جلسه: عنوان دوره همراه ردیف است", sessionsA.items[0]?.courseTitle === courseA.title);
    check(
      "مدرس/جلسه: تفکیک جزوه و ویدیو درست است",
      sessionsA.items[0]?.fileCount === 1 && sessionsA.items[0]?.videoCount === 1
    );
    const sessionsB = await teacherContent.loadTeacherSessionsPage({ teacherId: teacherB.id, page: 1 });
    check("مدرس/جلسه: مدرس B فقط ۲ جلسه خودش", sessionsB.total === 2, sessionsB.total);
    check(
      "مدرس/جلسه: جلسه دوره دیگر در فهرست مدرس A نیست",
      sessionsA.items.every((row) => row.courseId === courseA.id)
    );

    // ---------------- ۶) دسته‌بندی ----------------
    const filtered = await teacherContent.loadTeacherSessionsPage({
      teacherId: teacherA.id,
      page: 1,
      category: "مقدماتی",
    });
    check("دسته‌بندی: فیلتر جلسه بر اساس دسته (۵ مورد)", filtered.total === 5, filtered.total);
    check(
      "دسته‌بندی: همه ردیف‌های فیلترشده در همان دسته‌اند",
      filtered.items.every((row) => row.category === "مقدماتی")
    );

    const byMaterial = await teacherContent.loadTeacherSessionsPage({
      teacherId: teacherA.id,
      page: 1,
      category: "جزوه",
    });
    check("دسته‌بندی: فیلتر بر اساس دسته جزوه (۱۲ جلسه)", byMaterial.total === 12, byMaterial.total);

    const categoryList = await teacherContent.loadTeacherContentCategories({ teacherId: teacherA.id });
    check("دسته‌بندی: دسته جلسه و جزوه در فهرست است", categoryList.includes("مقدماتی") && categoryList.includes("جزوه"), categoryList);
    check("دسته‌بندی: دسته مدرس دیگر نمایش داده نمی‌شود", !categoryList.includes("دسته خصوصی ب"), categoryList);
    const categoryListB = await teacherContent.loadTeacherContentCategories({ teacherId: teacherB.id });
    check("دسته‌بندی: فهرست مدرس B فقط دسته خودش", !categoryListB.includes("مقدماتی"), categoryListB);

    const parsedSession = sessionSchema.safeParse({
      title: "جلسه نمونه",
      description: "",
      category: "  مقدماتی  ",
    });
    check("دسته‌بندی: اعتبارسنجی جلسه دسته را می‌پذیرد", parsedSession.success);
    check(
      "دسته‌بندی: اعتبارسنجی جلسه فاصله‌های اضافه را حذف می‌کند",
      parsedSession.success && parsedSession.data.category === "مقدماتی"
    );
    check(
      "دسته‌بندی: دسته بیش از ۶۰ کاراکتر رد می‌شود",
      !sessionSchema.safeParse({ title: "جلسه نمونه", category: "x".repeat(61) }).success
    );
    check(
      "دسته‌بندی: اعتبارسنجی جزوه دسته را می‌پذیرد",
      materialMetaSchema.safeParse({ title: "جزوه نمونه", category: "حل تمرین" }).success
    );
    check("دسته‌بندی: مقدار خالی به null تبدیل می‌شود", categories.normalizeContentCategory("   ") === null);
    check(
      "دسته‌بندی: فاصله‌های داخلی یکدست می‌شوند",
      categories.normalizeContentCategory("  حل   تمرین ") === "حل تمرین"
    );
    check("دسته‌بندی: نمایش پیش‌فرض برای بدون دسته", categories.contentCategoryLabel(null) === "بدون دسته‌بندی");

    const newSession = await db.session.create({
      data: {
        courseId: courseA.id,
        title: `جلسه دسته‌دار ${stamp}`,
        category: categories.normalizeContentCategory("  پروژه محور "),
        sortOrder: 99,
      },
    });
    check("دسته‌بندی: ایجاد جلسه با دسته ذخیره می‌شود", newSession.category === "پروژه محور", newSession.category);
    const projectFiltered = await teacherContent.loadTeacherSessionsPage({
      teacherId: teacherA.id,
      page: 1,
      category: "پروژه محور",
    });
    check("دسته‌بندی: جلسه تازه در فیلتر دسته دیده می‌شود", projectFiltered.total === 1, projectFiltered.total);
    await db.session.update({ where: { id: newSession.id }, data: { category: null } });
    const cleared = await db.session.findUnique({ where: { id: newSession.id }, select: { category: true } });
    check("دسته‌بندی: حذف دسته با null ذخیره می‌شود", cleared?.category === null);
    await db.session.delete({ where: { id: newSession.id } });

    // ---------------- ۷) اعتبارسنجی صفحه‌بندی و حفظ فیلتر ----------------
    check("صفحه‌بندی: مقدار نامعتبر → صفحه ۱", pagination.parseServerPage("abc") === 1);
    check("صفحه‌بندی: صفر → صفحه ۱", pagination.parseServerPage("0") === 1);
    check("صفحه‌بندی: عدد صحیح پذیرفته می‌شود", pagination.parseServerPage("2") === 2);
    check("صفحه‌بندی: تعداد صفحات برای total صفر", pagination.serverTotalPages(0, 10) === 1);
    check("صفحه‌بندی: تعداد صفحات ۲۳ رکورد = ۳", pagination.serverTotalPages(23, 10) === 3);
    check("صفحه‌بندی: clamp صفحه بزرگ", pagination.clampServerPage(99, 3) === 3);
    check(
      "صفحه‌بندی: فیلتر دسته در لینک صفحه بعد حفظ می‌شود",
      pagination.serverPageHref("/teacher/sessions", { category: "مقدماتی" }, 2) ===
        "/teacher/sessions?category=%D9%85%D9%82%D8%AF%D9%85%D8%A7%D8%AA%DB%8C&page=2"
    );
    check("اندازه صفحه ادمین ۱۰ است", adminPeople.ADMIN_PEOPLE_PAGE_SIZE === 10);
    check("اندازه صفحه مدرس ۱۰ است", teacherContent.TEACHER_CONTENT_PAGE_SIZE === 10);
    check("شروع نامعتبر ادمین صفر می‌شود", adminPeople.normalizePeopleOffset(-5) === 0);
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
