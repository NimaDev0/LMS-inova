/**
 * آپدیت ۲۲ — تست گروه‌های دوره (ترم‌ها)
 *
 *   npx tsx scripts/test-update22-groups.ts
 *
 * روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود؛ دیتابیس اصلی دست نمی‌خورد.
 *
 * پوشش:
 *   ۱) ساخت گروه و یکتایی کد در هر دوره (A و A1 دو گروه جدا)
 *   ۲) جدا بودن کامل داده‌ی گروه‌ها (جلسه، ثبت‌نام، حضور، تکلیف، نمره)
 *   ۳) عضویت هم‌زمان یک دانشجو در دو دوره‌ی مختلف
 *   ۴) یک رکورد ثبت‌نام برای هر (دانشجو، دوره) → فقط یک گروه فعال
 *   ۵) انتقال A1 → A2 با حفظ سابقه‌ی حضور و نمره‌ی گروه قبلی
 *   ۶) حذف فقط برای گروه خالی؛ گروه دارای داده غیرفعال می‌شود
 *   ۷) اجرای migration روی دیتابیس موجود و پر بودن groupId داده‌های فعلی
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.join("storage", "bench", "update22-groups-test.db");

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

  const { db } = await import("../src/lib/db");
  const groups = await import("../src/lib/course-groups");
  const { GROUP_LETTERS, courseGroupSchema } = await import("../src/lib/validation");

  const stamp = Date.now().toString(36);
  const marker = `zzg-${stamp}`;
  const createdCourseIds: number[] = [];
  const createdUserIds: number[] = [];

  try {
    // ---------------- ۰) کد گروه و اعتبارسنجی ----------------
    check("کد گروه A ساخته می‌شود", groups.buildGroupCode("A", null) === "A");
    check("کد گروه A2 ساخته می‌شود", groups.buildGroupCode("A", 2) === "A2");
    check("حرف کوچک به بزرگ تبدیل می‌شود", groups.buildGroupCode("b", 1) === "B1");
    check("حرف نامعتبر کد نمی‌سازد", groups.buildGroupCode("1", null) === "");
    check("تجزیه A1", JSON.stringify(groups.parseGroupCode("A1")) === JSON.stringify({ letter: "A", term: 1 }));
    check("تجزیه حرف بدون ترم", groups.parseGroupCode("C")?.term === null);
    check("۲۶ حرف مجاز است", GROUP_LETTERS.length === 26);
    check(
      "Zod حرف غیرمجاز را رد می‌کند",
      !courseGroupSchema.safeParse({ letter: "AA", term: null }).success
    );
    check(
      "Zod ترم صفر را رد می‌کند",
      !courseGroupSchema.safeParse({ letter: "A", term: 0 }).success
    );

    // ---------------- ۱) ساخت دوره و گروه‌ها ----------------
    const courseA = await db.course.create({
      data: {
        title: `دوره گروه ${marker}-A`,
        description: "دوره تست",
        groups: { create: { letter: "A", term: null, code: "A" } },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseA.id);
    const groupA = courseA.groups[0]!;
    check("دوره جدید گروه پیش‌فرض A دارد", groupA.code === "A");

    const groupA1 = await db.courseGroup.create({
      data: { courseId: courseA.id, letter: "A", term: 1, code: "A1" },
    });
    const groupA2 = await db.courseGroup.create({
      data: { courseId: courseA.id, letter: "A", term: 2, code: "A2" },
    });
    check("A و A1 دو گروه جدا هستند", groupA.id !== groupA1.id);
    check("A2 ساخته شد", groupA2.code === "A2");

    let duplicateRejected = false;
    try {
      await db.courseGroup.create({
        data: { courseId: courseA.id, letter: "A", term: 1, code: "A1" },
      });
    } catch {
      duplicateRejected = true;
    }
    check("کد تکراری در همان دوره رد می‌شود", duplicateRejected);

    // کد یکسان در دوره دیگر مجاز است
    const courseB = await db.course.create({
      data: {
        title: `دوره گروه ${marker}-B`,
        groups: { create: { letter: "B", term: 1, code: "B1" } },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseB.id);
    const groupB1 = courseB.groups[0]!;
    const sameCodeOtherCourse = await db.courseGroup.create({
      data: { courseId: courseB.id, letter: "A", term: 1, code: "A1" },
    });
    check("کد A1 در دوره دیگر مجاز است", sameCodeOtherCourse.courseId === courseB.id);

    // ---------------- ۲) داده‌ی مستقل هر گروه ----------------
    const student = await db.user.create({
      data: { fullName: `هنرجو ${marker}`, username: `u22-${marker}`, passwordHash: "x", role: "STUDENT" },
    });
    createdUserIds.push(student.id);

    // دانشجو در گروه A1 دوره A
    await db.courseEnrollment.create({
      data: { studentId: student.id, courseId: courseA.id, groupId: groupA1.id },
    });

    const sessionA1 = await db.session.create({
      data: { courseId: courseA.id, groupId: groupA1.id, title: `جلسه A1 ${marker}` },
    });
    const sessionA2 = await db.session.create({
      data: { courseId: courseA.id, groupId: groupA2.id, title: `جلسه A2 ${marker}` },
    });
    const attendanceA1 = await db.attendanceSession.create({
      data: { sessionId: sessionA1.id, courseId: courseA.id, groupId: groupA1.id },
    });
    await db.attendanceRecord.create({
      data: {
        attendanceSessionId: attendanceA1.id,
        studentId: student.id,
        courseId: courseA.id,
        groupId: groupA1.id,
        status: "PRESENT",
      },
    });

    const assignmentA1 = await db.assignment.create({
      data: {
        courseId: courseA.id,
        groupId: groupA1.id,
        title: `تکلیف A1 ${marker}`,
        maxScore: 20,
        dueAt: new Date(Date.now() + 86_400_000),
      },
    });
    const assignmentA2 = await db.assignment.create({
      data: {
        courseId: courseA.id,
        groupId: groupA2.id,
        title: `تکلیف A2 ${marker}`,
        maxScore: 20,
        dueAt: new Date(Date.now() + 86_400_000),
      },
    });
    await db.studentScore.create({
      data: {
        studentId: student.id,
        courseId: courseA.id,
        groupId: groupA1.id,
        assignmentId: assignmentA1.id,
        score: 18,
        maxScore: 20,
        monthKey: "2026-12",
        submittedAt: new Date(),
      },
    });

    check(
      "جلسه‌های A1 و A2 جدا فیلتر می‌شوند",
      (await db.session.count({ where: { courseId: courseA.id, groupId: groupA1.id } })) === 1 &&
        (await db.session.count({ where: { courseId: courseA.id, groupId: groupA2.id } })) === 1
    );
    check(
      "تکلیف A2 در فیلتر A1 دیده نمی‌شود",
      (await db.assignment.count({ where: { groupId: groupA1.id } })) === 1
    );
    check(
      "حضور فقط در گروه A1 ثبت شده",
      (await db.attendanceRecord.count({ where: { groupId: groupA1.id } })) === 1 &&
        (await db.attendanceRecord.count({ where: { groupId: groupA2.id } })) === 0
    );

    // ---------------- ۳) عضویت در دو دوره مختلف ----------------
    await db.courseEnrollment.create({
      data: { studentId: student.id, courseId: courseB.id, groupId: groupB1.id },
    });
    const memberships = await db.courseEnrollment.count({ where: { studentId: student.id } });
    check("دانشجو هم‌زمان در دو دوره عضو است", memberships === 2, memberships);
    check(
      "هر دوره گروه خودش را دارد",
      (await db.courseEnrollment.findFirst({
        where: { studentId: student.id, courseId: courseA.id },
        select: { groupId: true },
      }))?.groupId === groupA1.id
    );

    // ---------------- ۴) فقط یک ثبت‌نام (یک گروه فعال) در هر دوره ----------------
    let secondEnrollmentRejected = false;
    try {
      await db.courseEnrollment.create({
        data: { studentId: student.id, courseId: courseA.id, groupId: groupA2.id },
      });
    } catch {
      secondEnrollmentRejected = true;
    }
    check("دو ثبت‌نام در یک دوره رد می‌شود", secondEnrollmentRejected);
    check(
      "همیشه یک ثبت‌نام برای هر (دانشجو، دوره)",
      (await db.courseEnrollment.count({ where: { studentId: student.id, courseId: courseA.id } })) === 1
    );

    // ---------------- ۵) انتقال A1 → A2 با حفظ سابقه ----------------
    await db.courseEnrollment.update({
      where: { studentId_courseId: { studentId: student.id, courseId: courseA.id } },
      data: { groupId: groupA2.id },
    });
    const moved = await db.courseEnrollment.findUnique({
      where: { studentId_courseId: { studentId: student.id, courseId: courseA.id } },
      select: { groupId: true },
    });
    check("ثبت‌نام به گروه A2 منتقل شد", moved?.groupId === groupA2.id);
    check(
      "سابقه حضور A1 حفظ شده",
      (await db.attendanceRecord.count({ where: { studentId: student.id, groupId: groupA1.id } })) === 1
    );
    check(
      "سابقه نمره A1 حفظ شده",
      (await db.studentScore.count({ where: { studentId: student.id, groupId: groupA1.id } })) === 1
    );
    check(
      "نمره A2 وجود ندارد (داده قاطی نشده)",
      (await db.studentScore.count({ where: { studentId: student.id, groupId: groupA2.id } })) === 0
    );
    check(
      "جلسه A2 از جلسه A1 جدا است",
      sessionA2.id !== sessionA1.id && assignmentA2.id !== assignmentA1.id
    );

    // ---------------- ۶) حذف فقط گروه خالی ----------------
    const emptyGroup = await db.courseGroup.create({
      data: { courseId: courseA.id, letter: "C", term: null, code: "C" },
    });
    const emptyCounts = await db.courseGroup.findUnique({
      where: { id: emptyGroup.id },
      select: {
        _count: {
          select: {
            enrollments: true,
            sessions: true,
            assignments: true,
            attendanceSessions: true,
            scheduleSlots: true,
            competitions: true,
            teacherCourses: true,
          },
        },
      },
    });
    check("گروه خالی داده ندارد", !groups.courseGroupHasData(emptyCounts!._count));

    const busyCounts = await db.courseGroup.findUnique({
      where: { id: groupA1.id },
      select: {
        _count: {
          select: {
            enrollments: true,
            sessions: true,
            assignments: true,
            attendanceSessions: true,
            scheduleSlots: true,
            competitions: true,
            teacherCourses: true,
          },
        },
      },
    });
    check("گروه دارای داده قابل حذف نیست", groups.courseGroupHasData(busyCounts!._count));

    // شبیه‌سازی منطق action: گروه دارای داده فقط غیرفعال می‌شود
    await db.courseGroup.update({ where: { id: groupA1.id }, data: { isActive: false } });
    check(
      "گروه دارای داده غیرفعال شد ولی حذف نشد",
      (await db.courseGroup.count({ where: { id: groupA1.id } })) === 1 &&
        (await db.courseGroup.findUnique({ where: { id: groupA1.id }, select: { isActive: true } }))?.isActive === false
    );

    // ---------------- ۷) سلامت migration روی دیتابیس موجود ----------------
    const applied = await db.$queryRawUnsafe<{ migration_name: string }[]>(
      `SELECT migration_name FROM _prisma_migrations WHERE migration_name LIKE '%update22_course_groups%'`
    );
    check("migration گروه‌ها اعمال شده است", applied.length === 1, applied);

    const [nullSessionGroups, nullEnrollmentGroups, nullAssignmentGroups] = await Promise.all([
      db.session.count({ where: { groupId: null } }),
      db.courseEnrollment.count({ where: { groupId: null } }),
      db.assignment.count({ where: { groupId: null } }),
    ]);
    check(
      "هیچ داده‌ی موجودی بدون گروه نمانده",
      nullSessionGroups === 0 && nullEnrollmentGroups === 0 && nullAssignmentGroups === 0,
      { nullSessionGroups, nullEnrollmentGroups, nullAssignmentGroups }
    );

    const orphanGroups = await db.$queryRawUnsafe<{ c: number }[]>(
      `SELECT COUNT(*) AS c FROM "CourseGroup" g LEFT JOIN "Course" c ON c."id" = g."courseId" WHERE c."id" IS NULL`
    );
    check("همه گروه‌ها به دوره معتبر وصل‌اند", Number(orphanGroups[0]?.c ?? 0) === 0);
  } finally {
    // پاک‌سازی داده تست در کپی ایزوله
    for (const courseId of createdCourseIds) {
      await db.course.delete({ where: { id: courseId } }).catch(() => undefined);
    }
    for (const userId of createdUserIds) {
      await db.user.delete({ where: { id: userId } }).catch(() => undefined);
    }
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
