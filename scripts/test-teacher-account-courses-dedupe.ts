/**
 * تست جلوگیری از نمایش دوره‌های تکراری در «دوره‌های تخصیص‌یافته» پنل مدرس
 *
 *   npx tsx scripts/test-teacher-account-courses-dedupe.ts
 *
 * روی کپی موقت و ایزوله از `prisma/dev.db` در پوشه Temp سیستم اجرا می‌شود؛
 * دیتابیس اصلی دست‌نخورده می‌ماند و فایل موقت در پایان پاک می‌شود.
 */
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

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
  const TMP_DIR = await fs.mkdtemp(path.join(os.tmpdir(), "inova-teacher-account-"));
  const TMP_DB = path.join(TMP_DIR, "test.db");
  await fs.copyFile(path.join(process.cwd(), "prisma", "dev.db"), TMP_DB);
  process.env.DATABASE_URL = `file:${TMP_DB.replace(/\\/g, "/")}`;

  const { db } = await import("../src/lib/db");
  const { uniqueAssignedCoursesByCourseId } = await import(
    "../src/lib/teacher-assigned-courses"
  );
  const stamp = Date.now().toString(36);

  try {
    const teacher = await db.user.create({
      data: {
        fullName: `تست مدرس حساب ${stamp}`,
        username: `tac-${stamp}`,
        passwordHash: "x",
        role: "TEACHER",
        isActive: true,
      },
    });
    const otherTeacher = await db.user.create({
      data: {
        fullName: `تست مدرس دیگر ${stamp}`,
        username: `tac-other-${stamp}`,
        passwordHash: "x",
        role: "TEACHER",
        isActive: true,
      },
    });

    // یک دوره با دو گروه — مدرس به هر دو گروه تخصیص می‌یابد
    const multiGroupCourse = await db.course.create({
      data: {
        title: `دوره چندگروهی ${stamp}`,
        isActive: true,
        groups: {
          create: [
            { letter: "A", term: 1, code: "A1" },
            { letter: "B", term: 1, code: "B1" },
          ],
        },
      },
      include: { groups: true },
    });

    // دو دوره جدا با عنوان یکسان — هر دو باید نمایش داده شوند (یکتایی بر اساس courseId)
    const sameTitleCourseA = await db.course.create({
      data: { title: `دوره هم‌نام ${stamp}`, isActive: true },
    });
    const sameTitleCourseB = await db.course.create({
      data: { title: `دوره هم‌نام ${stamp}`, isActive: false },
    });

    // دوره مدرس دیگر — نباید در فهرست این مدرس بیاید
    const otherCourse = await db.course.create({
      data: { title: `دوره مدرس دیگر ${stamp}`, isActive: true },
    });

    await db.teacherCourse.createMany({
      data: [
        { teacherId: teacher.id, courseId: multiGroupCourse.id, groupId: multiGroupCourse.groups[0]!.id },
        { teacherId: teacher.id, courseId: multiGroupCourse.id, groupId: multiGroupCourse.groups[1]!.id },
        { teacherId: teacher.id, courseId: sameTitleCourseA.id },
        { teacherId: teacher.id, courseId: sameTitleCourseB.id },
        { teacherId: otherTeacher.id, courseId: otherCourse.id },
      ],
    });

    // همان Query صفحه حساب کاربری مدرس (select دوره‌های تخصیص‌یافته)
    const loaded = await db.user.findUnique({
      where: { id: teacher.id },
      select: {
        teacherCourses: {
          select: { course: { select: { id: true, title: true, isActive: true } } },
        },
      },
    });
    const rows = loaded?.teacherCourses ?? [];
    check("۱. Query خام برای تخصیص چندگروهی چند ردیف برمی‌گرداند", rows.length === 4, rows.length);

    const courses = uniqueAssignedCoursesByCourseId(rows);

    check(
      "۲. دوره تخصیص‌یافته به دو گروه فقط یک‌بار نمایش داده می‌شود",
      courses.filter((course) => course.id === multiGroupCourse.id).length === 1,
      courses
    );
    check(
      "۳. دو دوره جدا با عنوان یکسان هر دو حفظ می‌شوند (یکتایی بر اساس courseId)",
      courses.filter((course) => course.title === `دوره هم‌نام ${stamp}`).length === 2,
      courses
    );
    check(
      "۴. دوره‌های سایر مدرسان در فهرست این مدرس نیست",
      !courses.some((course) => course.id === otherCourse.id)
    );
    const expectedOrder = [...new Set(rows.map((row) => row.course.id))];
    check(
      "۵. ترتیب اولین نمایش دوره‌ها مطابق ترتیب Query حفظ می‌شود",
      courses.map((course) => course.id).join(",") === expectedOrder.join(","),
      { actual: courses.map((course) => course.id), expectedOrder }
    );
    check(
      "۶. اطلاعات دوره (عنوان و وضعیت فعال) حفظ می‌شود",
      courses.find((course) => course.id === sameTitleCourseB.id)?.isActive === false &&
        courses.find((course) => course.id === multiGroupCourse.id)?.title ===
          `دوره چندگروهی ${stamp}`
    );

    // هیچ رکورد تخصیص یا گروهی نباید حذف شده باشد
    const [assignmentCount, groupCount] = await Promise.all([
      db.teacherCourse.count({ where: { teacherId: teacher.id } }),
      db.courseGroup.count({ where: { courseId: multiGroupCourse.id } }),
    ]);
    check("۷. رکوردهای تخصیص گروه‌ها دست‌نخورده می‌مانند", assignmentCount === 4, assignmentCount);
    check("۸. گروه‌های دوره حذف نشده‌اند", groupCount === 2, groupCount);
  } finally {
    try {
      await db.$disconnect();
    } catch {
      // اتصال برقرار نشده بود
    }
    await fs.rm(TMP_DIR, { recursive: true, force: true });
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.error("تست‌های ناموفق:", failures.join(" | "));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
