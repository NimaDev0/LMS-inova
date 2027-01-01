/**
 * تست گروه‌محور شدن مسیر حضـور و غیاب ادمین
 *
 * روی یک کپی ایزوله از دیتابیس اجرا می‌شود (هیچ نوشتنی روی dev.db اصلی نیست):
 *   - فقط گروه‌های همان دوره برمی‌گردند و هیچ گروه دوره دیگری نشت نمی‌کند
 *   - تعداد هنرجویان و جلسات هر گروه با داده واقعی دیتابیس برابر است
 *   - صفحه‌بندی سمت سرور گروه‌ها (۹ مورد در هر صفحه) درست و بدون تکرار است
 *   - شناسه گروه دوره دیگر با courseId جاری پذیرفته نمی‌شود (IDOR)
 *   - جلسات برگشتی فقط از همان دوره و همان گروه است
 *   - گروه بدون جلسه، فهرست خالی برمی‌گرداند
 *
 * اجرا: npx tsx scripts/test-attendance-groups.ts
 */
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

let pass = 0;
let fail = 0;
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`✔ ${name}`);
  } else {
    fail += 1;
    console.error(`✘ ${name}`, detail ?? "");
  }
}

async function main() {
  const stamp = Date.now().toString(36);
  const tmpDb = path.join("storage", "bench", `attendance-groups-test-${stamp}.db`);
  await fs.mkdir(path.dirname(tmpDb), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), tmpDb);
  const dbUrl = `file:${path.resolve(tmpDb)}`;
  process.env.DATABASE_URL = dbUrl;

  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

  try {
    const groupsLib = await import("../src/lib/attendance-groups");
    const attendance = await import("../src/lib/attendance-overview");
    const { parseServerPage, serverTotalPages } = await import("../src/lib/pagination");

    const courseX = await prisma.course.create({
      data: { title: `دوره تست گروه‌ها ${stamp}` },
    });
    const courseY = await prisma.course.create({
      data: { title: `دوره تست دیگر ${stamp}` },
    });
    const courseEmpty = await prisma.course.create({
      data: { title: `دوره بدون گروه ${stamp}` },
    });

    // ۱۱ گروه برای دوره X
    const letters = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K"];
    await prisma.courseGroup.createMany({
      data: letters.map((letter, index) => ({
        courseId: courseX.id,
        letter,
        term: index + 1,
        code: `${letter}${index + 1}`,
      })),
    });
    const groupsX = await prisma.courseGroup.findMany({
      where: { courseId: courseX.id },
      orderBy: { letter: "asc" },
      select: { id: true, code: true },
    });
    const groupY = await prisma.courseGroup.create({
      data: { courseId: courseY.id, letter: "Z", term: 9, code: "Z9" },
    });

    // هنرجویان: ۳ نفر در گروه اول X، ۲ نفر در گروه دوم X
    const students = await prisma.user.createManyAndReturn({
      data: Array.from({ length: 5 }, (_, index) => ({
        fullName: `هنرجوی تست ${stamp} ${index + 1}`,
        username: `att-grp-${stamp}-${index + 1}`,
        passwordHash: "x",
        role: "STUDENT",
      })),
      select: { id: true },
    });
    await prisma.courseEnrollment.createMany({
      data: [
        ...students.slice(0, 3).map((student) => ({
          studentId: student.id,
          courseId: courseX.id,
          groupId: groupsX[0].id,
        })),
        ...students.slice(3, 5).map((student) => ({
          studentId: student.id,
          courseId: courseX.id,
          groupId: groupsX[1].id,
        })),
      ],
    });

    // جلسات: ۲ جلسه در گروه اول X، ۱ جلسه در گروه دوم X، ۱ جلسه در دوره Y
    const sessionsX1 = await prisma.session.createManyAndReturn({
      data: [
        { courseId: courseX.id, groupId: groupsX[0].id, title: `جلسه اول گروه یک ${stamp}`, sortOrder: 0 },
        { courseId: courseX.id, groupId: groupsX[0].id, title: `جلسه دوم گروه یک ${stamp}`, sortOrder: 1 },
      ],
      select: { id: true },
    });
    await prisma.session.create({
      data: { courseId: courseX.id, groupId: groupsX[1].id, title: `جلسه گروه دو ${stamp}`, sortOrder: 0 },
    });
    const sessionY = await prisma.session.create({
      data: { courseId: courseY.id, groupId: groupY.id, title: `جلسه دوره دیگر ${stamp}`, sortOrder: 0 },
    });
    await prisma.attendanceSession.create({
      data: {
        sessionId: sessionY.id,
        courseId: courseY.id,
        groupId: groupY.id,
        status: "ACTIVE",
        startedAt: new Date(),
      },
    });

    // ---------- دوره ----------
    const course = await groupsLib.getAttendanceCourse(courseX.id);
    check("دوره معتبر پیدا می‌شود", course?.id === courseX.id && course?.title === courseX.title);
    check("شناسه نامعتبر دوره رد می‌شود", (await groupsLib.getAttendanceCourse(0)) === null);
    check("دوره ناموجود null برمی‌گرداند", (await groupsLib.getAttendanceCourse(99999999)) === null);

    // ---------- فهرست گروه‌ها و صفحه‌بندی ----------
    const page1 = await groupsLib.listCourseAttendanceGroups({ courseId: courseX.id, page: 1 });
    const page2 = await groupsLib.listCourseAttendanceGroups({ courseId: courseX.id, page: 2 });
    check("تعداد کل گروه‌های دوره درست است", page1.total === 11, page1.total);
    check(
      "صفحه‌بندی ۹تایی محاسبه می‌شود",
      groupsLib.ATTENDANCE_GROUP_PAGE_SIZE === 9 && page1.totalPages === 2 && page1.page === 1
    );
    check("صفحه اول ۹ گروه دارد", page1.items.length === 9, page1.items.length);
    check("صفحه دوم ۲ گروه دارد", page2.items.length === 2, page2.items.length);
    check(
      "گروه‌های صفحه‌ها تکراری نیستند",
      page2.items.every((row) => !page1.items.some((prev) => prev.id === row.id))
    );
    check(
      "فقط گروه‌های همین دوره برمی‌گردند",
      [...page1.items, ...page2.items].every((row) =>
        groupsX.some((group) => group.id === row.id)
      ) && ![...page1.items, ...page2.items].some((row) => row.id === groupY.id)
    );
    check(
      "صفحه نامعتبر به صفحه معتبر محدود می‌شود",
      (await groupsLib.listCourseAttendanceGroups({ courseId: courseX.id, page: 99 })).page === 2 &&
        (await groupsLib.listCourseAttendanceGroups({ courseId: courseX.id, page: -3 })).page === 1
    );

    // ---------- تعداد هنرجویان و جلسات ----------
    const rowsById = new Map(
      [...page1.items, ...page2.items].map((row) => [row.id, row] as const)
    );
    const firstGroup = rowsById.get(groupsX[0].id)!;
    const secondGroup = rowsById.get(groupsX[1].id)!;
    const emptyGroup = rowsById.get(groupsX[2].id)!;
    check(
      "تعداد هنرجویان گروه اول درست است",
      firstGroup.studentCount === 3,
      firstGroup.studentCount
    );
    check(
      "تعداد جلسات گروه اول درست است",
      firstGroup.sessionCount === 2,
      firstGroup.sessionCount
    );
    check(
      "تعداد هنرجویان گروه دوم درست است",
      secondGroup.studentCount === 2 && secondGroup.sessionCount === 1,
      secondGroup
    );
    check(
      "گروه بدون هنرجو و جلسه صفر نمایش داده می‌شود",
      emptyGroup.studentCount === 0 && emptyGroup.sessionCount === 0,
      emptyGroup
    );
    check(
      "شمارش گروه‌ها با کوئری مستقیم دیتابیس برابر است",
      firstGroup.studentCount ===
        (await prisma.courseEnrollment.count({
          where: { courseId: courseX.id, groupId: groupsX[0].id },
        })) &&
        firstGroup.sessionCount ===
          (await prisma.session.count({
            where: { courseId: courseX.id, groupId: groupsX[0].id },
          }))
    );

    // ---------- دوره بدون گروه ----------
    const emptyCourseList = await groupsLib.listCourseAttendanceGroups({
      courseId: courseEmpty.id,
      page: 1,
    });
    check(
      "دوره بدون گروه فهرست خالی با صفحه ۱ برمی‌گرداند",
      emptyCourseList.total === 0 &&
        emptyCourseList.items.length === 0 &&
        emptyCourseList.totalPages === 1 &&
        emptyCourseList.page === 1
    );

    // ---------- گروه متعلق به دوره (IDOR) ----------
    const validGroup = await groupsLib.getAttendanceCourseGroup({
      courseId: courseX.id,
      groupId: groupsX[0].id,
    });
    check(
      "گروه معتبر دوره با شمارش‌ها برمی‌گردد",
      validGroup?.id === groupsX[0].id &&
        validGroup?.courseId === courseX.id &&
        validGroup?.studentCount === 3 &&
        validGroup?.sessionCount === 2
    );
    check(
      "گروه دوره دیگر با courseId جاری پذیرفته نمی‌شود",
      (await groupsLib.getAttendanceCourseGroup({
        courseId: courseX.id,
        groupId: groupY.id,
      })) === null
    );
    check(
      "شناسه گروه نامعتبر یا منفی رد می‌شود",
      (await groupsLib.getAttendanceCourseGroup({ courseId: courseX.id, groupId: 0 })) === null &&
        (await groupsLib.getAttendanceCourseGroup({ courseId: courseX.id, groupId: -5 })) === null &&
        (await groupsLib.getAttendanceCourseGroup({
          courseId: courseX.id,
          groupId: 1.5,
        })) === null
    );

    // ---------- جلسات فقط از همان گروه ----------
    const groupSessions = await attendance.listCourseSessions({
      courseId: courseX.id,
      groupIds: [groupsX[0].id],
      page: 1,
    });
    check(
      "فقط جلسات همان گروه خوانده می‌شود",
      groupSessions.total === 2 &&
        groupSessions.items.length === 2 &&
        groupSessions.items.every((row) =>
          sessionsX1.some((session) => session.id === row.sessionId)
        )
    );
    check(
      "جلسه گروه دیگر یا دوره دیگر در نتیجه نیست",
      !groupSessions.items.some((row) => row.sessionId === sessionY.id) &&
        groupSessions.items.every((row) => row.title.includes("گروه یک"))
    );
    const emptyGroupSessions = await attendance.listCourseSessions({
      courseId: courseX.id,
      groupIds: [groupsX[2].id],
      page: 1,
    });
    check(
      "گروه بدون جلسه فهرست خالی برمی‌گرداند",
      emptyGroupSessions.total === 0 && emptyGroupSessions.items.length === 0
    );
    const otherCourseAttempt = await attendance.listCourseSessions({
      courseId: courseX.id,
      groupIds: [groupY.id],
      page: 1,
    });
    check(
      "تلاش برای خواندن جلسات گروه دوره دیگر با courseId جاری نتیجه ندارد",
      otherCourseAttempt.total === 0 && otherCourseAttempt.items.length === 0
    );

    // ---------- صفحه‌بندی جلسات گروه ----------
    const manySessions = await prisma.session.createMany({
      data: Array.from({ length: 12 }, (_, index) => ({
        courseId: courseX.id,
        groupId: groupsX[3].id,
        title: `جلسه صفحه‌بندی ${stamp} ${index + 1}`,
        sortOrder: index + 5,
      })),
    });
    check("۱۲ جلسه تست اضافه شد", manySessions.count === 12);
    const sessionsPage1 = await attendance.listCourseSessions({
      courseId: courseX.id,
      groupIds: [groupsX[3].id],
      page: 1,
    });
    const sessionsPage2 = await attendance.listCourseSessions({
      courseId: courseX.id,
      groupIds: [groupsX[3].id],
      page: 2,
    });
    check(
      "جلسات گروه ۱۰تایی صفحه‌بندی می‌شود",
      sessionsPage1.total === 12 &&
        sessionsPage1.totalPages === 2 &&
        sessionsPage1.items.length === 10 &&
        sessionsPage2.items.length === 2
    );
    check(
      "صفحه‌های جلسات بدون تکرار هستند",
      sessionsPage2.items.every(
        (row) => !sessionsPage1.items.some((prev) => prev.sessionId === row.sessionId)
      ) &&
        [...sessionsPage1.items, ...sessionsPage2.items].every((row) =>
          row.title.includes("جلسه صفحه‌بندی")
        )
    );

    // ---------- کمک‌کننده‌های صفحه ----------
    check(
      "کمک‌کننده صفحه و تعداد صفحات درست کار می‌کند",
      parseServerPage("2") === 2 && parseServerPage("abc") === 1 && serverTotalPages(11, 9) === 2
    );

    console.log(`\nنتیجه: ${pass} موفق / ${fail} ناموفق`);
  } finally {
    await prisma.$disconnect();
    await fs.rm(tmpDb, { force: true }).catch(() => undefined);
  }

  if (fail > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
