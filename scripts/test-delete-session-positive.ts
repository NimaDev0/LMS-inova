/**
 * تست‌های حذف جلسه و مدیریت مثبت‌ها/امتیازها
 *
 * اجرا: npm run test:delete-session-positive
 * این تست فقط روی یک کپی موقت از prisma/dev.db اجرا می‌شود و migration جدید را
 * روی همان کپی اعمال می‌کند؛ دیتابیس واقعی دست‌نخورده می‌ماند.
 */
import { execSync } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`PASS  ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`FAIL  ${name}`, extra === undefined ? "" : JSON.stringify(extra));
  }
}

async function main() {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "inova-delete-session-"));
  const tempDb = path.join(tempDir, "test.db");
  await fs.copyFile(path.resolve("prisma/dev.db"), tempDb);
  const dbUrl = `file:${tempDb.replace(/\\/g, "/")}`;
  process.env.DATABASE_URL = dbUrl;
  process.env.STORAGE_DIR = process.env.STORAGE_DIR ?? "./storage";

  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: dbUrl },
    stdio: "pipe",
  });

  const { db } = await import("@/lib/db");
  const { deleteSessionWithChoice } = await import("@/lib/session-delete");
  const { getStudentTotalScore, invalidateGamificationCaches } = await import("@/lib/gamification");

  const stamp = Date.now();
  const createdUserIds: number[] = [];
  let courseId = 0;
  let groupAId = 0;
  let groupBId = 0;

  async function makeUser(name: string, role: "ADMIN" | "TEACHER" | "STUDENT") {
    const user = await db.user.create({
      data: {
        fullName: name,
        username: `del.${stamp}.${role.toLowerCase()}.${createdUserIds.length}`,
        passwordHash: "test-only",
        role,
        isActive: true,
      },
    });
    createdUserIds.push(user.id);
    return { ...user, role: role as "ADMIN" | "TEACHER" | "STUDENT" };
  }

  async function makeSession(title: string, groupId: number) {
    const session = await db.session.create({
      data: { courseId, groupId, title, sortOrder: 0 },
    });
    const attendance = await db.attendanceSession.create({
      data: { sessionId: session.id, courseId, groupId },
    });
    return { session, attendance };
  }

  let reqSeq = 0;
  async function addPositive(attendanceId: number, studentId: number, teacherId: number, groupId: number, score = 50) {
    reqSeq += 1;
    return db.attendancePositive.create({
      data: {
        attendanceSessionId: attendanceId,
        studentId,
        teacherId,
        courseId,
        groupId,
        requestId: `${stamp.toString(16).padStart(12, "0")}${reqSeq.toString(16).padStart(20, "0")}`,
        monthKey: "2026-12",
        score,
      },
    });
  }

  try {
    const admin = await makeUser("ادمین تست حذف", "ADMIN");
    const teacherA = await makeUser("مدرس الف تست حذف", "TEACHER");
    const teacherB = await makeUser("مدرس ب تست حذف", "TEACHER");
    const studentA = await makeUser("هنرجو الف تست حذف", "STUDENT");
    const studentB = await makeUser("هنرجو ب تست حذف", "STUDENT");
    const studentC = await makeUser("هنرجو ج تست حذف", "STUDENT");

    const course = await db.course.create({
      data: { title: `دوره تست حذف جلسه ${stamp}`, isActive: true },
    });
    courseId = course.id;
    const groupA = await db.courseGroup.create({
      data: { courseId, letter: "A", term: 1, code: "A1" },
    });
    const groupB = await db.courseGroup.create({
      data: { courseId, letter: "B", term: 1, code: "B1" },
    });
    groupAId = groupA.id;
    groupBId = groupB.id;

    await db.teacherCourse.create({ data: { teacherId: teacherA.id, courseId, groupId: groupAId } });
    await db.teacherCourse.create({ data: { teacherId: teacherB.id, courseId, groupId: groupBId } });
    for (const student of [studentA, studentB, studentC]) {
      await db.courseEnrollment.create({ data: { studentId: student.id, courseId, groupId: groupAId } });
    }

    // ---------- ۱) حذف جلسه بدون مثبت ----------
    const s0 = await makeSession("جلسه بدون مثبت", groupAId);
    const res0 = await deleteSessionWithChoice(teacherA, s0.session.id, "KEEP_POSITIVES");
    check("حذف جلسه بدون مثبت توسط مدرس مجاز", Boolean(res0.outcome) && !res0.error, res0);
    check("جلسه بدون مثبت حذف شد", (await db.session.findUnique({ where: { id: s0.session.id } })) === null);
    check("AttendanceSession جلسه بدون مثبت حذف شد", (await db.attendanceSession.findUnique({ where: { sessionId: s0.session.id } })) === null);

    // ---------- آماده‌سازی جلسات دارای مثبت ----------
    const s1 = await makeSession("جلسه حفظ مثبت‌ها", groupAId);
    const pA1 = await addPositive(s1.attendance.id, studentA.id, teacherA.id, groupAId, 50);
    const pA2 = await addPositive(s1.attendance.id, studentA.id, teacherA.id, groupAId, 50);
    const pB1 = await addPositive(s1.attendance.id, studentB.id, teacherA.id, groupAId, 50);
    const s1AttendanceId = s1.attendance.id;

    const s2 = await makeSession("جلسه حذف مثبت‌ها", groupAId);
    const pA3 = await addPositive(s2.attendance.id, studentA.id, teacherA.id, groupAId, 50);
    const pB2 = await addPositive(s2.attendance.id, studentB.id, teacherA.id, groupAId, 50);
    const pB3 = await addPositive(s2.attendance.id, studentB.id, teacherA.id, groupAId, 50);
    const s2AttendanceId = s2.attendance.id;

    const s3 = await makeSession("جلسه دیگر دست‌نخورده", groupAId);
    const pC1 = await addPositive(s3.attendance.id, studentC.id, teacherA.id, groupAId, 50);

    // ثبت امتیاز تکلیف برای بررسی دست‌نخوردگی سایر منابع امتیاز
    const assignment = await db.assignment.create({
      data: {
        courseId,
        groupId: groupAId,
        title: "تکلیف تست",
        maxScore: 100,
        dueAt: new Date(Date.now() + 86400000),
      },
    });
    const studentScore = await db.studentScore.create({
      data: {
        studentId: studentA.id,
        courseId,
        groupId: groupAId,
        assignmentId: assignment.id,
        score: 80,
        maxScore: 100,
        monthKey: "2026-12",
        submittedAt: new Date(),
      },
    });

    invalidateGamificationCaches();
    const totalABefore = await getStudentTotalScore(studentA.id);
    const totalBBefore = await getStudentTotalScore(studentB.id);
    const totalCBefore = await getStudentTotalScore(studentC.id);
    check("مجموع امتیاز هنرجو الف پیش از حذف = 230", totalABefore === 230, totalABefore);
    check("مجموع امتیاز هنرجو ب پیش از حذف = 150", totalBBefore === 150, totalBBefore);
    check("مجموع امتیاز هنرجو ج پیش از حذف = 50", totalCBefore === 50, totalCBefore);

    // جلوگیری از ثبت مثبت تکراری
    let duplicateRejected = false;
    try {
      await db.attendancePositive.create({
        data: {
          attendanceSessionId: s1.attendance.id,
          studentId: studentA.id,
          teacherId: teacherA.id,
          courseId,
          groupId: groupAId,
          requestId: pA1.requestId,
          monthKey: "2026-12",
          score: 50,
        },
      });
    } catch {
      duplicateRejected = true;
    }
    check("ثبت مثبت با requestId تکراری رد می‌شود", duplicateRejected);

    // ---------- ۲) حذف جلسه با حفظ مثبت‌ها و امتیازها ----------
    const resKeep = await deleteSessionWithChoice(teacherA, s1.session.id, "KEEP_POSITIVES");
    check("حذف جلسه با حفظ مثبت‌ها موفق است", Boolean(resKeep.outcome) && resKeep.outcome?.keptPositives === 3, resKeep);
    check("جلسه حفظ‌شده حذف شد", (await db.session.findUnique({ where: { id: s1.session.id } })) === null);
    check("AttendanceSession جلسه حفظ‌شده حذف شد", (await db.attendanceSession.findUnique({ where: { id: s1AttendanceId } })) === null);

    const kept = await db.attendancePositive.findMany({
      where: { id: { in: [pA1.id, pA2.id, pB1.id] } },
      include: {
        student: { select: { fullName: true } },
        teacher: { select: { fullName: true } },
      },
    });
    check("هر سه رکورد مثبت حفظ شدند", kept.length === 3, kept.length);
    check("ارتباط مثبت‌ها با جلسه حذف‌شده NULL شد", kept.every((p) => p.attendanceSessionId === null));
    check(
      "اطلاعات تاریخی مثبت (هنرجو، مدرس، دوره، گروه، امتیاز، ماه، تاریخ ثبت) حفظ شد",
      kept.every(
        (p) =>
          p.courseId === courseId &&
          p.groupId === groupAId &&
          p.teacherId === teacherA.id &&
          p.monthKey === "2026-12" &&
          p.score === 50 &&
          p.createdAt instanceof Date &&
          p.student.fullName.length > 0 &&
          p.teacher?.fullName.length
      )
    );
    check("نام هنرجویان حفظ‌شده قابل خواندن است", kept.some((p) => p.student.fullName === studentA.fullName));

    invalidateGamificationCaches();
    check("امتیاز هنرجو الف پس از حفظ مثبت‌ها تغییر نکرد", (await getStudentTotalScore(studentA.id)) === totalABefore);
    check("امتیاز هنرجو ب پس از حفظ مثبت‌ها تغییر نکرد", (await getStudentTotalScore(studentB.id)) === totalBBefore);
    check(
      "مثبت‌های جلسات دیگر دست‌نخورده ماندند",
      (await db.attendancePositive.findMany({ where: { id: { in: [pA3.id, pB2.id, pB3.id, pC1.id] } } })).every(
        (p) => p.attendanceSessionId !== null
      )
    );
    check("امتیاز تکلیف هنرجو دست‌نخورده ماند", (await db.studentScore.findUnique({ where: { id: studentScore.id } }))?.score === 80);

    // حذف دوباره همان جلسه (جلوگیری از عملیات تکراری)
    const resKeepAgain = await deleteSessionWithChoice(teacherA, s1.session.id, "KEEP_POSITIVES");
    check("حذف دوباره جلسه حذف‌شده خطا می‌دهد و تغییری ایجاد نمی‌کند", Boolean(resKeepAgain.error), resKeepAgain);

    // ---------- ۳) حذف جلسه همراه با مثبت‌ها و امتیازهای همان جلسه ----------
    const resDelete = await deleteSessionWithChoice(teacherA, s2.session.id, "DELETE_POSITIVES");
    check("حذف جلسه همراه با مثبت‌ها موفق است", Boolean(resDelete.outcome) && resDelete.outcome?.deletedPositives === 3, resDelete);
    check("جلسه دوم حذف شد", (await db.session.findUnique({ where: { id: s2.session.id } })) === null);
    check("AttendanceSession دوم حذف شد", (await db.attendanceSession.findUnique({ where: { id: s2AttendanceId } })) === null);
    check(
      "فقط مثبت‌های همان جلسه حذف شدند",
      (await db.attendancePositive.findMany({ where: { id: { in: [pA3.id, pB2.id, pB3.id] } } })).length === 0
    );
    check(
      "مثبت‌های جلسه دیگر و مثبت‌های حفظ‌شده سالم ماندند",
      (await db.attendancePositive.findMany({ where: { id: { in: [pA1.id, pA2.id, pB1.id, pC1.id] } } })).length === 4
    );
    check("مثبت جلسه سوم همچنان به جلسه خود متصل است", (await db.attendancePositive.findUnique({ where: { id: pC1.id } }))?.attendanceSessionId === s3.attendance.id);

    invalidateGamificationCaches();
    check("امتیاز هنرجو الف فقط به اندازه مثبت‌های حذف‌شده کم شد", (await getStudentTotalScore(studentA.id)) === totalABefore - 50);
    check("امتیاز هنرجو ب فقط به اندازه مثبت‌های حذف‌شده کم شد", (await getStudentTotalScore(studentB.id)) === totalBBefore - 100);
    check("امتیاز هنرجو ج دست‌نخورده ماند", (await getStudentTotalScore(studentC.id)) === totalCBefore);
    check("امتیاز تکلیف هنرجو پس از حذف مثبت‌ها دست‌نخورده ماند", (await db.studentScore.findUnique({ where: { id: studentScore.id } }))?.score === 80);

    // ---------- ۴) انتخاب نامعتبر/بدون انتخاب در جلسه دارای مثبت ----------
    const s5 = await makeSession("جلسه نیازمند انتخاب", groupAId);
    const p5 = await addPositive(s5.attendance.id, studentC.id, teacherA.id, groupAId, 50);

    const resMissingChoice = await deleteSessionWithChoice(teacherA, s5.session.id, undefined);
    check("حذف جلسه دارای مثبت بدون انتخاب صریح رد می‌شود", Boolean(resMissingChoice.error), resMissingChoice);
    check("جلسه پس از رد شدن دست‌نخورده ماند", Boolean(await db.session.findUnique({ where: { id: s5.session.id } })));
    check("مثبت جلسه پس از رد شدن دست‌نخورده ماند", (await db.attendancePositive.findUnique({ where: { id: p5.id } }))?.attendanceSessionId === s5.attendance.id);

    const resBadChoice = await deleteSessionWithChoice(teacherA, s5.session.id, "INVALID" as never);
    check("انتخاب نامعتبر از سمت کلاینت رد می‌شود", Boolean(resBadChoice.error));

    // ---------- ۵) کنترل دسترسی ادمین و مدرس ----------
    const s6 = await makeSession("جلسه گروه ب", groupBId);
    const p6 = await addPositive(s6.attendance.id, studentC.id, teacherB.id, groupBId, 50);
    const resWrongTeacher = await deleteSessionWithChoice(teacherA, s6.session.id, "KEEP_POSITIVES");
    check("مدرس گروه دیگر اجازه حذف ندارد", Boolean(resWrongTeacher.error), resWrongTeacher);
    check("جلسه گروه دیگر پس از تلاش غیرمجاز باقی ماند", Boolean(await db.session.findUnique({ where: { id: s6.session.id } })));

    const resAdmin = await deleteSessionWithChoice(admin, s6.session.id, "KEEP_POSITIVES");
    check("ادمین مجاز به حذف جلسه است", Boolean(resAdmin.outcome), resAdmin);
    check("مثبت جلسه پس از حذف ادمین حفظ شد", (await db.attendancePositive.findUnique({ where: { id: p6.id } }))?.attendanceSessionId === null);

    const resStudent = await deleteSessionWithChoice(studentA as never, s5.session.id, "KEEP_POSITIVES");
    check("هنرجو اجازه حذف جلسه ندارد", Boolean(resStudent.error));

    // ---------- ۶) عملیات هم‌زمان ----------
    const s7 = await makeSession("جلسه عملیات هم‌زمان", groupAId);
    const p7a = await addPositive(s7.attendance.id, studentA.id, teacherA.id, groupAId, 50);
    const p7b = await addPositive(s7.attendance.id, studentB.id, teacherA.id, groupAId, 50);
    const concurrent = await Promise.all([
      deleteSessionWithChoice(teacherA, s7.session.id, "DELETE_POSITIVES"),
      deleteSessionWithChoice(teacherA, s7.session.id, "DELETE_POSITIVES"),
    ]);
    const successCount = concurrent.filter((r) => r.outcome).length;
    const errorCount = concurrent.filter((r) => r.error).length;
    check("در حذف هم‌زمان فقط یک عملیات موفق است", successCount === 1 && errorCount === 1, concurrent);
    check(
      "هر دو مثبت جلسه هم‌زمان فقط یک‌بار حذف شدند",
      (await db.attendancePositive.count({ where: { id: { in: [p7a.id, p7b.id] } } })) === 0
    );
    check(
      "مثبت‌های جلسات دیگر در عملیات هم‌زمان سالم ماندند",
      (await db.attendancePositive.findMany({ where: { id: { in: [pA1.id, pA2.id, pB1.id, pC1.id] } } })).length === 4
    );

    // ---------- ۷) Rollback تراکنش ----------
    const s8 = await makeSession("جلسه تست Rollback", groupAId);
    const p8a = await addPositive(s8.attendance.id, studentA.id, teacherA.id, groupAId, 50);
    await db.$executeRawUnsafe(
      `CREATE TRIGGER fail_session_delete BEFORE DELETE ON "Session" WHEN old.id = ${s8.session.id} BEGIN SELECT RAISE(ABORT, 'forced-failure'); END;`
    );
    const resRollback = await deleteSessionWithChoice(teacherA, s8.session.id, "KEEP_POSITIVES");
    check("خطای میانی تراکنش باعث خطای عملیات می‌شود", Boolean(resRollback.error), resRollback);
    check("پس از خطا جلسه همچنان وجود دارد (Rollback)", Boolean(await db.session.findUnique({ where: { id: s8.session.id } })));
    check("پس از خطا AttendanceSession همچنان وجود دارد (Rollback)", Boolean(await db.attendanceSession.findUnique({ where: { id: s8.attendance.id } })));
    const p8aAfter = await db.attendancePositive.findUnique({ where: { id: p8a.id } });
    check("پس از خطا ارتباط مثبت با جلسه حفظ شد (Rollback)", p8aAfter?.attendanceSessionId === s8.attendance.id, p8aAfter?.attendanceSessionId);
    await db.$executeRawUnsafe(`DROP TRIGGER fail_session_delete`);
    const resAfterRollback = await deleteSessionWithChoice(teacherA, s8.session.id, "DELETE_POSITIVES");
    check("پس از رفع خطا حذف جلسه موفق است", Boolean(resAfterRollback.outcome));

    // ---------- ۸) بررسی Migration ----------
    const tableInfo = await db.$queryRawUnsafe<Array<{ name: string; notnull: number }>>(
      `PRAGMA table_info('AttendancePositive')`
    );
    const sessionCol = tableInfo.find((c) => c.name === "attendanceSessionId");
    check("ستون attendanceSessionId در Migration اختیاری (nullable) است", Number(sessionCol?.notnull) === 0, {
      name: sessionCol?.name,
      notnull: Number(sessionCol?.notnull),
    });
    const fks = await db.$queryRawUnsafe<Array<{ table: string; from: string; on_delete: string }>>(
      `PRAGMA foreign_key_list('AttendancePositive')`
    );
    const sessionFk = fks.find((fk) => fk.from === "attendanceSessionId");
    check(
      "کلید خارجی جلسه با ON DELETE SET NULL تعریف شده است",
      sessionFk?.table === "AttendanceSession" && sessionFk?.on_delete === "SET NULL",
      sessionFk ? { table: sessionFk.table, from: sessionFk.from, on_delete: sessionFk.on_delete } : null
    );

    // حذف مستقیم AttendanceSession باید مثبت را حفظ و ارتباط را NULL کند
    const s9 = await makeSession("جلسه تست FK", groupAId);
    const p9 = await addPositive(s9.attendance.id, studentC.id, teacherA.id, groupAId, 50);
    await db.attendanceSession.delete({ where: { id: s9.attendance.id } });
    const p9After = await db.attendancePositive.findUnique({ where: { id: p9.id } });
    check("حذف مستقیم AttendanceSession مثبت را حفظ و ارتباط را NULL می‌کند", Boolean(p9After) && p9After?.attendanceSessionId === null);
  } finally {
    try {
      const groups = await db.courseGroup.findMany({ where: { courseId }, select: { id: true } });
      const groupIds = groups.map((g) => g.id);
      const attendanceRows = await db.attendanceSession.findMany({
        where: { courseId },
        select: { id: true },
      });
      const attendanceIds = attendanceRows.map((a) => a.id);
      await db.attendanceAuditLog.deleteMany({ where: { attendanceSessionId: { in: attendanceIds } } });
      await db.attendancePositive.deleteMany({ where: { courseId } });
      await db.attendanceQrToken.deleteMany({ where: { attendanceSessionId: { in: attendanceIds } } });
      await db.attendanceRecord.deleteMany({ where: { attendanceSessionId: { in: attendanceIds } } });
      await db.attendanceSession.deleteMany({ where: { id: { in: attendanceIds } } });
      await db.studentScore.deleteMany({ where: { courseId } });
      await db.scoreHistory.deleteMany({ where: { courseId } });
      await db.assignment.deleteMany({ where: { courseId } });
      await db.teacherCourse.deleteMany({ where: { courseId } });
      await db.courseEnrollment.deleteMany({ where: { courseId } });
      await db.session.deleteMany({ where: { courseId } });
      await db.course.deleteMany({ where: { id: courseId } });
      await db.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
      console.log("✔ داده‌های تست در دیتابیس موقت پاک‌سازی شد.");
      console.log(`✔ گروه‌های پاک‌شده: ${groupIds.join(",") || "—"}`);
    } catch (error) {
      console.error("خطا در پاک‌سازی داده تست:", error);
    }
    await db.$disconnect().catch(() => undefined);
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (failures.length > 0) {
    console.log("موارد ناموفق:");
    for (const name of failures) console.log(` - ${name}`);
    process.exit(1);
  }
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
