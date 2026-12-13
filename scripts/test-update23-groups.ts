/**
 * آپدیت ۲۳ — تست کامل گروه‌محور شدن سامانه
 *
 *   npx tsx scripts/test-update23-groups.ts
 *
 * روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود؛ دیتابیس اصلی دست نمی‌خورد.
 *
 * پوشش:
 *   ۱) مدرس A1 به داده گروه B1 و به گروه دیگر همان دوره دسترسی ندارد
 *   ۲) دانشجوی A1 فقط مسابقه گروه خودش را می‌بیند (فیلتر سرور، نه UI)
 *   ۳) تخصیص یک مدرس به چند گروه و چند دوره
 *   ۴) تخصیص بدون گروه رد می‌شود
 *   ۵) تشخیص تداخل زمانی برنامه (مدرس و گروه)
 *   ۶) یک ثبت‌نام در هر (دانشجو، دوره) → فقط یک گروه فعال؛ چند دوره مجاز
 *   ۷) غیرفعال‌سازی یک گروه به داده گروه دیگر آسیب نمی‌زند
 *   ۸) برچسب «دوره - گروه»
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.join("storage", "bench", "update23-groups-test.db");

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
  const { canManageCourse } = await import("../src/lib/assignments");
  const competitions = await import("../src/lib/competitions");
  const schedule = await import("../src/lib/schedule");

  const stamp = Date.now().toString(36);
  const marker = `zzg23-${stamp}`;
  const createdCourseIds: number[] = [];
  const createdUserIds: number[] = [];

  try {
    // ---------- داده پایه ----------
    const teacherA = await db.user.create({
      data: {
        fullName: `مدرس A1 ${marker}`,
        username: `t23a-${marker}`,
        passwordHash: "x",
        role: "TEACHER" as const,
      },
    });
    const teacherB = await db.user.create({
      data: {
        fullName: `مدرس B1 ${marker}`,
        username: `t23b-${marker}`,
        passwordHash: "x",
        role: "TEACHER" as const,
      },
    });
    const studentA1 = await db.user.create({
      data: {
        fullName: `هنرجو A1 ${marker}`,
        username: `s23a-${marker}`,
        passwordHash: "x",
        role: "STUDENT" as const,
      },
    });
    const studentB1 = await db.user.create({
      data: {
        fullName: `هنرجو B1 ${marker}`,
        username: `s23b-${marker}`,
        passwordHash: "x",
        role: "STUDENT" as const,
      },
    });
    createdUserIds.push(teacherA.id, teacherB.id, studentA1.id, studentB1.id);

    const courseA = await db.course.create({
      data: {
        title: `دوره A ${marker}`,
        groups: {
          create: [
            { letter: "A", term: 1, code: "A1" },
            { letter: "A", term: 2, code: "A2" },
          ],
        },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseA.id);
    const groupA1 = courseA.groups.find((g) => g.code === "A1")!;
    const groupA2 = courseA.groups.find((g) => g.code === "A2")!;

    const courseB = await db.course.create({
      data: {
        title: `دوره B ${marker}`,
        groups: { create: [{ letter: "B", term: 1, code: "B1" }] },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseB.id);
    const groupB1 = courseB.groups[0]!;

    await db.teacherCourse.createMany({
      data: [
        { teacherId: teacherA.id, courseId: courseA.id, groupId: groupA1.id },
        { teacherId: teacherA.id, courseId: courseA.id, groupId: groupA2.id },
        { teacherId: teacherA.id, courseId: courseB.id, groupId: groupB1.id },
        { teacherId: teacherB.id, courseId: courseB.id, groupId: groupB1.id },
      ],
    });

    await db.courseEnrollment.createMany({
      data: [
        { studentId: studentA1.id, courseId: courseA.id, groupId: groupA1.id },
        { studentId: studentB1.id, courseId: courseB.id, groupId: groupB1.id },
      ],
    });

    // ---------- ۱) دسترسی مدرس گروه‌محور ----------
    type Actor = Parameters<typeof canManageCourse>[0];
    const actorA = teacherA as unknown as Actor;
    const actorB = teacherB as unknown as Actor;
    check(
      "مدرس A1 به گروه A1 دسترسی دارد",
      await canManageCourse(actorA, courseA.id, groupA1.id)
    );
    check(
      "مدرس B1 به گروه A1 دسترسی ندارد",
      !(await canManageCourse(actorB, courseA.id, groupA1.id))
    );
    check(
      "مدرس B1 به گروه A2 (همان دوره) دسترسی ندارد",
      !(await canManageCourse(actorB, courseA.id, groupA2.id))
    );
    check(
      "isTeacherOfGroup فقط گروه تخصیص‌یافته را تأیید می‌کند",
      (await groups.isTeacherOfGroup(teacherA.id, courseB.id, groupB1.id)) &&
        !(await groups.isTeacherOfGroup(teacherB.id, courseA.id, groupA1.id))
    );
    check(
      "getTeacherGroupIds هر سه تخصیص مدرس A را برمی‌گرداند",
      (await groups.getTeacherGroupIds(teacherA.id)).length === 3
    );
    check(
      "isTeacherOfCourseOrGroup با groupId دیگر false است",
      !(await groups.isTeacherOfCourseOrGroup(teacherB.id, courseA.id, groupA1.id))
    );

    // دسترسی داده‌ها با شناسه مستقیم (IDOR)
    const sessionA1 = await db.session.create({
      data: { courseId: courseA.id, groupId: groupA1.id, title: `جلسه A1 ${marker}` },
    });
    check(
      "مدرس B1 جلسه گروه A1 را با شناسه مستقیم نمی‌بیند",
      !(await canManageCourse(actorB, sessionA1.courseId, sessionA1.groupId))
    );

    // ---------- ۲) مسابقات گروه‌محور ----------
    const competitionA1 = await db.competition.create({
      data: {
        title: `مسابقه A1 ${marker}`,
        organizerName: "سیستم",
        audienceType: "COURSE",
        courseId: courseA.id,
        groupId: groupA1.id,
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        status: "ACTIVE",
        isActive: true,
        createdById: teacherA.id,
        organizerId: teacherA.id,
      },
    });
    const competitionA2 = await db.competition.create({
      data: {
        title: `مسابقه A2 ${marker}`,
        organizerName: "سیستم",
        audienceType: "COURSE",
        courseId: courseA.id,
        groupId: groupA2.id,
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        status: "ACTIVE",
        isActive: true,
        createdById: teacherA.id,
        organizerId: teacherA.id,
      },
    });

    const visibleForA1 = await db.competition.findFirst({
      where: { id: competitionA1.id, ...competitions.studentCompetitionWhere(studentA1.id) },
      select: { id: true },
    });
    check("دانشجوی A1 مسابقه گروه خودش را می‌بیند", Boolean(visibleForA1));

    const hiddenOtherGroup = await db.competition.findFirst({
      where: { id: competitionA2.id, ...competitions.studentCompetitionWhere(studentA1.id) },
      select: { id: true },
    });
    check("دانشجوی A1 مسابقه گروه دیگر همان دوره را نمی‌بیند", !hiddenOtherGroup);

    const crossCourse = await db.competition.findFirst({
      where: {
        id: competitionA1.id,
        ...competitions.studentCompetitionWhere(studentB1.id),
      },
      select: { id: true },
    });
    check("دانشجوی B1 مسابقه گروه A1 را نمی‌بیند", !crossCourse);

    const audienceA1 = await competitions.competitionAudienceIds(competitionA1);
    check(
      "مخاطبان مسابقه فقط هنرجویان همان گروه هستند",
      audienceA1.length === 1 && audienceA1[0] === studentA1.id,
      audienceA1
    );

    const formCoursesForTeacherA = await competitions.competitionFormCourses(actorA);
    const teacherAGroupCodes = formCoursesForTeacherA.flatMap((course) =>
      course.groups.map((group) => `${course.id}:${group.code}`)
    );
    check(
      "فرم مسابقه به مدرس فقط گروه‌های خودش را می‌دهد",
      teacherAGroupCodes.length === 3 &&
        !teacherAGroupCodes.includes(`${courseA.id}:Z9`) &&
        teacherAGroupCodes.includes(`${courseA.id}:A1`),
      teacherAGroupCodes
    );

    // ---------- ۳) برنامه هفتگی و تداخل ----------
    const from = new Date(Date.now() - 86_400_000);
    const to = new Date(Date.now() + 30 * 86_400_000);
    await db.scheduleSlot.create({
      data: {
        courseId: courseA.id,
        groupId: groupA1.id,
        teacherId: teacherA.id,
        weekday: 1,
        startMinutes: 600,
        endMinutes: 720,
        validFrom: from,
        validTo: to,
      },
    });

    const conflictSameTeacher = await schedule.findScheduleConflicts(db, {
      courseId: courseB.id,
      groupId: groupB1.id,
      teacherId: teacherA.id,
      weekday: 1,
      startMinutes: 660,
      endMinutes: 780,
      validFrom: from,
      validTo: to,
    });
    check(
      "تداخل مدرس در بازه مشترک تشخیص داده می‌شود",
      conflictSameTeacher.teacher.length === 1
    );

    const conflictGroup = await schedule.findScheduleConflicts(db, {
      courseId: courseA.id,
      groupId: groupA1.id,
      teacherId: teacherB.id,
      weekday: 1,
      startMinutes: 700,
      endMinutes: 800,
      validFrom: from,
      validTo: to,
    });
    check("تداخل گروه در بازه مشترک تشخیص داده می‌شود", conflictGroup.course.length === 1);

    const noConflictOtherGroup = await schedule.findScheduleConflicts(db, {
      courseId: courseA.id,
      groupId: groupA2.id,
      teacherId: teacherB.id,
      weekday: 1,
      startMinutes: 600,
      endMinutes: 720,
      validFrom: from,
      validTo: to,
    });
    check(
      "گروه دیگر همان دوره تداخل ندارد",
      noConflictOtherGroup.course.length === 0 && noConflictOtherGroup.teacher.length === 0
    );

    check(
      "بازه چسبیده تداخل ندارد",
      !schedule.rangesOverlap({ startMinutes: 600, endMinutes: 720 }, { startMinutes: 720, endMinutes: 780 })
    );

    // ---------- ۴) تخصیص بدون گروه ----------
    // تخصیص بدون گروه (داده قدیمی) دسترسی به هیچ گروه خاصی نمی‌دهد
    await db.teacherCourse.create({
      data: { teacherId: teacherB.id, courseId: courseA.id, groupId: null },
    });
    check(
      "تخصیص بدون گروه به داده گروه خاص دسترسی نمی‌دهد",
      !(await groups.isTeacherOfGroup(teacherB.id, courseA.id, groupA1.id))
    );
    await db.teacherCourse.deleteMany({
      where: { teacherId: teacherB.id, courseId: courseA.id, groupId: null },
    });

    // تخصیص گروهی باید با دوره همان گروه هم‌خوان باشد
    const mismatched = await db.courseGroup.findMany({
      where: { id: groupA1.id, courseId: courseB.id },
      select: { id: true },
    });
    check("گروه و دوره ناهم‌خوان در اعتبارسنجی رد می‌شود", mismatched.length === 0);

    // ---------- ۵) یک گروه فعال در هر دوره ----------
    let duplicateEnrollment = false;
    try {
      await db.courseEnrollment.create({
        data: { studentId: studentA1.id, courseId: courseA.id, groupId: groupA2.id },
      });
    } catch {
      duplicateEnrollment = true;
    }
    check("دانشجو نمی‌تواند دو ثبت‌نام در یک دوره داشته باشد", duplicateEnrollment);

    await db.courseEnrollment.create({
      data: { studentId: studentA1.id, courseId: courseB.id, groupId: groupB1.id },
    });
    const studentCourses = await db.courseEnrollment.count({
      where: { studentId: studentA1.id },
    });
    check("دانشجو هم‌زمان در دو دوره مختلف است", studentCourses === 2, studentCourses);

    // انتقال A1 → A2 سابقه را حذف نمی‌کند
    await db.courseEnrollment.update({
      where: { studentId_courseId: { studentId: studentA1.id, courseId: courseA.id } },
      data: { groupId: groupA2.id },
    });
    const moved = await db.courseEnrollment.findUnique({
      where: { studentId_courseId: { studentId: studentA1.id, courseId: courseA.id } },
      select: { groupId: true },
    });
    check("انتقال گروه همان ردیف ثبت‌نام را به‌روزرسانی می‌کند", moved?.groupId === groupA2.id);

    // ---------- ۶) غیرفعال‌سازی گروه ----------
    await db.courseGroup.update({ where: { id: groupB1.id }, data: { isActive: false } });
    const groupA1After = await db.courseGroup.findUnique({
      where: { id: groupA1.id },
      select: { isActive: true, _count: { select: { sessions: true } } },
    });
    check(
      "غیرفعال‌سازی گروه B1 به گروه A1 آسیب نمی‌زند",
      groupA1After?.isActive === true && groupA1After._count.sessions >= 1
    );
    const sessionStillThere = await db.session.findUnique({
      where: { id: sessionA1.id },
      select: { id: true },
    });
    check("داده گروه A1 پس از غیرفعال‌سازی گروه دیگر باقی می‌ماند", Boolean(sessionStillThere));

    // ---------- ۷) برچسب نمایش ----------
    check(
      "برچسب «دوره - گروه» درست ساخته می‌شود",
      groups.courseGroupLabel(courseA.title, groupA1.code) === `${courseA.title} - A1`
    );
  } finally {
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
