/**
 * آپدیت ۲۹ — تست فیلتر سمت سرور دوره/گروه، جست‌وجو و صفحه‌بندی هنرجویان
 *
 *   npx tsx scripts/test-update29-student-filters.ts
 *
 * روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود؛ دیتابیس اصلی دست نمی‌خورد.
 *
 * پوشش:
 *   ۱) فیلتر دوره فقط هنرجویان ثبت‌نام‌شده در همان دوره را برمی‌گرداند
 *   ۲) فیلتر گروه، زیرمجموعه همان دوره است
 *   ۳) گروه متعلق به دوره دیگر نتیجه نمی‌دهد / گروه بدون دوره نادیده گرفته می‌شود
 *   ۴) جست‌وجوی نام، نام کاربری، کد ملی و تلفن
 *   ۵) ترکیب جست‌وجو + دوره + گروه
 *   ۶) صفحه‌بندی ۱۰تایی، بدون تکرار و بدون جاافتادن ردیف
 *   ۷) حفظ فیلترها در صفحه دوم و بازگشت صفحه خارج از بازه
 *   ۸) شناسه‌های نامعتبر
 *   ۹) مقدار فیلترها در آدرس صفحه‌بندی
 *  ۱۰) فیلترها هیچ داده‌ای را تغییر نمی‌دهند
 */
import path from "node:path";
import { promises as fs } from "node:fs";

const TMP_DB = path.join("storage", "bench", "update29-student-filters-test.db");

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
  const people = await import("../src/lib/admin-people");
  const pagination = await import("../src/lib/pagination");

  const stamp = Date.now().toString(36);
  const createdUserIds: number[] = [];
  const createdCourseIds: number[] = [];
  type TestStudent = Awaited<ReturnType<typeof makeStudent>>;
  let nationalCounter = 0;

  async function makeStudent(index: number, label: string) {
    const student = await db.user.create({
      data: {
        fullName: `${label} ${stamp} ${String(index).padStart(2, "0")}`,
        username: `u29-${label.length}-${index}-${stamp}`,
        passwordHash: "x",
        role: "STUDENT",
        phone: `0912${String(1000000 + index).slice(-7)}`,
        nationalId: `29${String((nationalCounter += 1)).padStart(8, "0")}`.slice(0, 10),
      },
    });
    createdUserIds.push(student.id);
    return student;
  }

  try {
    const courseA = await db.course.create({
      data: {
        title: `دوره فیلتر الف ${stamp}`,
        groups: {
          create: [
            { letter: "A", term: 1, code: "A1" },
            { letter: "A", term: 2, code: "A2" },
          ],
        },
      },
      include: { groups: true },
    });
    const courseB = await db.course.create({
      data: {
        title: `دوره فیلتر ب ${stamp}`,
        groups: { create: [{ letter: "B", term: 1, code: "B1" }] },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseA.id, courseB.id);

    const groupA1 = courseA.groups.find((group) => group.code === "A1")!;
    const groupA2 = courseA.groups.find((group) => group.code === "A2")!;
    const groupB1 = courseB.groups[0]!;

    const courseA1Students: TestStudent[] = [];
    for (let i = 1; i <= 12; i += 1) {
      const student = await makeStudent(i, "فیلتر");
      await db.courseEnrollment.create({
        data: { studentId: student.id, courseId: courseA.id, groupId: groupA1.id },
      });
      courseA1Students.push(student);
    }

    const courseA2Students: TestStudent[] = [];
    for (let i = 1; i <= 3; i += 1) {
      const student = await makeStudent(i, "گروه‌دو");
      await db.courseEnrollment.create({
        data: { studentId: student.id, courseId: courseA.id, groupId: groupA2.id },
      });
      courseA2Students.push(student);
    }

    for (let i = 1; i <= 2; i += 1) {
      const student = await makeStudent(i, "دوره‌ب");
      await db.courseEnrollment.create({
        data: { studentId: student.id, courseId: courseB.id, groupId: groupB1.id },
      });
    }

    // هنرجوی بدون هیچ ثبت‌نامی
    await makeStudent(99, "بدون‌دوره");

    const allStudents = await db.user.count({ where: { role: "STUDENT" } });
    const allEnrollments = await db.courseEnrollment.count();
    const targetA1 = courseA1Students[4]!; // پنجمین هنرجو
    const targetA2 = courseA2Students[1]!;

    // ---------------- ۱) فیلتر دوره ----------------
    const byCourse = await people.loadAdminStudentsPage({
      page: 1,
      filters: { courseId: courseA.id },
    });
    check("۱) فیلتر دوره تعداد درست می‌دهد", byCourse.total === 15, byCourse.total);
    check("۱) صفحه اول ۱۰ ردیف دارد", byCourse.rows.length === 10, byCourse.rows.length);
    check(
      "۱) همه ردیف‌ها در دوره انتخاب‌شده ثبت‌نام دارند",
      byCourse.rows.every((row) => row.courses.some((course) => course.id === courseA.id))
    );
    check(
      "۱) هنرجوی بدون ثبت‌نام در فیلتر دوره نمی‌آید",
      !byCourse.rows.some((row) => row.fullName.includes("بدون‌دوره"))
    );

    // ---------------- ۲) فیلتر گروه ----------------
    const byGroup = await people.loadAdminStudentsPage({
      page: 1,
      filters: { courseId: courseA.id, groupId: groupA2.id },
    });
    check("۲) فیلتر گروه تعداد درست می‌دهد", byGroup.total === 3, byGroup.total);
    check(
      "۲) فقط هنرجویان همان گروه برمی‌گردند",
      byGroup.rows.every(
        (row) =>
          row.courses.find((course) => course.id === courseA.id)?.groupId === groupA2.id
      )
    );
    check(
      "۲) گروه A1 در فیلتر A2 نمی‌آید",
      !byGroup.rows.some((row) => courseA1Students.some((s) => s.id === row.id))
    );

    // ---------------- ۳) گروه نامعتبر ----------------
    const wrongGroup = await people.loadAdminStudentsPage({
      page: 1,
      filters: { courseId: courseA.id, groupId: groupB1.id },
    });
    check("۳) گروه دوره دیگر نتیجه نمی‌دهد", wrongGroup.total === 0, wrongGroup.total);

    const groupOnly = await people.loadAdminStudentsPage({
      page: 1,
      filters: { groupId: groupA2.id },
    });
    check(
      "۳) گروه بدون دوره نادیده گرفته می‌شود",
      groupOnly.total === allStudents,
      `${groupOnly.total} vs ${allStudents}`
    );

    const normalized = people.normalizeAdminStudentFilters({
      q: "  تست  ",
      courseId: -4,
      groupId: groupA2.id,
    });
    check(
      "۳) نرمال‌سازی: متن کوتاه و شناسه منفی/بی‌دوره حذف می‌شود",
      normalized.q === "تست" && normalized.courseId === null && normalized.groupId === null,
      normalized
    );

    // ---------------- ۴) جست‌وجو ----------------
    const byName = await people.loadAdminStudentsPage({
      filters: { q: targetA1.fullName },
    });
    check("۴) جست‌وجوی نام کامل یک نتیجه دارد", byName.total === 1, byName.total);
    check("۴) نتیجه جست‌وجوی نام درست است", byName.rows[0]?.id === targetA1.id);

    const byNamePart = await people.loadAdminStudentsPage({
      filters: { q: `فیلتر ${stamp} 0` },
    });
    check(
      "۴) جست‌وجوی بخشی از نام و نام خانوادگی کار می‌کند",
      byNamePart.total === 9,
      byNamePart.total
    );

    const byUsername = await people.loadAdminStudentsPage({
      filters: { q: targetA1.username },
    });
    check("۴) جست‌وجوی نام کاربری", byUsername.total === 1 && byUsername.rows[0]?.id === targetA1.id);

    const byNationalId = await people.loadAdminStudentsPage({
      filters: { q: targetA1.nationalId! },
    });
    check(
      "۴) جست‌وجوی کد ملی",
      byNationalId.total === 1 && byNationalId.rows[0]?.id === targetA1.id,
      byNationalId.total
    );

    const byPhone = await people.loadAdminStudentsPage({
      filters: { q: targetA1.phone! },
    });
    check(
      "۴) جست‌وجوی شماره تماس",
      byPhone.total === 1 && byPhone.rows[0]?.id === targetA1.id,
      byPhone.total
    );

    const noMatch = await people.loadAdminStudentsPage({
      filters: { q: `نتیجه‌ای-ندارد-${stamp}` },
    });
    check(
      "۴) جست‌وجوی بی‌نتیجه، فهرست خالی و یک صفحه می‌دهد",
      noMatch.total === 0 && noMatch.rows.length === 0 && noMatch.totalPages === 1
    );

    // ---------------- ۵) ترکیب فیلترها ----------------
    const combined = await people.loadAdminStudentsPage({
      page: 1,
      filters: { q: "فیلتر", courseId: courseA.id, groupId: groupA1.id },
    });
    check("۵) ترکیب جست‌وجو + دوره + گروه", combined.total === 12, combined.total);

    const combinedOtherCourse = await people.loadAdminStudentsPage({
      filters: { q: `فیلتر ${stamp}`, courseId: courseB.id },
    });
    check(
      "۵) نام موجود در دوره دیگر نتیجه نمی‌دهد",
      combinedOtherCourse.total === 0,
      combinedOtherCourse.total
    );

    const combinedGroup = await people.loadAdminStudentsPage({
      filters: { q: targetA2.fullName, courseId: courseA.id, groupId: groupA2.id },
    });
    check(
      "۵) جست‌وجو + گروه درست کار می‌کند",
      combinedGroup.total === 1 && combinedGroup.rows[0]?.id === targetA2.id
    );

    // ---------------- ۶) صفحه‌بندی ----------------
    const page1 = await people.loadAdminStudentsPage({
      page: 1,
      filters: { courseId: courseA.id },
    });
    const page2 = await people.loadAdminStudentsPage({
      page: 2,
      filters: { courseId: courseA.id },
    });
    check("۶) تعداد صفحات درست است", page1.totalPages === 2, page1.totalPages);
    check("۶) صفحه دوم ۵ ردیف دارد", page2.rows.length === 5, page2.rows.length);
    check(
      "۶) ردیف تکراری بین دو صفحه نیست",
      page2.rows.every((row) => !page1.rows.some((first) => first.id === row.id))
    );
    check(
      "۶) مجموع دو صفحه برابر کل فیلتر است",
      new Set([...page1.rows, ...page2.rows].map((row) => row.id)).size === 15
    );

    // ---------------- ۷) حفظ فیلتر و صفحه خارج از بازه ----------------
    check(
      "۷) فیلتر در صفحه دوم حفظ می‌شود",
      page2.rows.every((row) => row.courses.some((course) => course.id === courseA.id))
    );
    const overflow = await people.loadAdminStudentsPage({
      page: 9,
      filters: { courseId: courseA.id },
    });
    check(
      "۷) صفحه خارج از بازه به آخرین صفحه محدود می‌شود",
      overflow.page === 2 && overflow.rows.length === 5,
      `${overflow.page}/${overflow.rows.length}`
    );
    const pageZero = await people.loadAdminStudentsPage({
      page: 0,
      filters: { courseId: courseA.id },
    });
    check("۷) شماره صفحه نامعتبر به صفحه اول می‌رود", pageZero.page === 1);

    // ---------------- ۸) شناسه نامعتبر ----------------
    const unknownCourse = await people.loadAdminStudentsPage({
      filters: { courseId: 999_999 },
    });
    check("۸) دوره ناموجود نتیجه ندارد", unknownCourse.total === 0, unknownCourse.total);

    // ---------------- ۹) آدرس صفحه‌بندی ----------------
    const href2 = pagination.serverPageHref(
      "/admin/students",
      {
        q: "فیلتر",
        courseId: String(courseA.id),
        groupId: String(groupA1.id),
      },
      2
    );
    check(
      "۹) لینک صفحه دوم همه فیلترها را دارد",
      href2.includes("q=") && href2.includes(`courseId=${courseA.id}`) &&
        href2.includes(`groupId=${groupA1.id}`) && href2.includes("page=2"),
      href2
    );
    const href1 = pagination.serverPageHref(
      "/admin/students",
      { courseId: String(courseA.id) },
      1
    );
    check("۹) صفحه اول پارامتر page ندارد", href1 === `/admin/students?courseId=${courseA.id}`, href1);

    // ---------------- ۱۰) بدون تغییر داده ----------------
    check(
      "۱۰) فیلتر و جست‌وجو هیچ ثبت‌نامی را تغییر نداده است",
      (await db.courseEnrollment.count()) === allEnrollments
    );
    check(
      "۱۰) تعداد هنرجویان بدون تغییر است",
      (await db.user.count({ where: { role: "STUDENT" } })) === allStudents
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
