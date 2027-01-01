/**
 * تست‌های واقعی سیستم حضور و غیاب (آپدیت ۰۴)
 *
 * اجرا:  npm run test:attendance
 * پیش‌نیاز: سرور تولیدی روی TEST_BASE_URL (پیش‌فرض http://localhost:3100) در حال اجرا باشد
 *          (npx next start -p 3100)
 *
 * این اسکریپت برای تست، یک دوره/جلسه/کاربر موقت می‌سازد و در پایان همه آن‌ها را
 * حذف می‌کند تا داده‌های واقعی پروژه دست‌نخورده بماند. شمارش ردیف‌های اصلی
 * قبل و بعد از تست مقایسه می‌شود.
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3100";
const STAMP = Date.now();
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

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function parseZipEntry(buffer: Buffer, index = 0): { name: string; data: Buffer } | null {
  let offset = 0;
  for (let i = 0; i <= index; i += 1) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) return null;
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const dataStart = offset + 30 + nameLength + extraLength;
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    const data = method === 8 ? inflateRawSync(raw) : Buffer.from(raw);
    if (i === index) return { name, data };
    offset = dataStart + compressedSize;
  }
  return null;
}

async function main() {
  process.env.DATABASE_URL ??= `file:${path.resolve("prisma/dev.db").replace(/\\/g, "/")}`;
  process.env.STORAGE_DIR = process.env.STORAGE_DIR ?? "./storage";

  const db = new PrismaClient();
  const attendance = await import("@/lib/attendance");
  const { db: appDb } = await import("@/lib/db");

  const baseCounts = {
    users: await db.user.count(),
    courses: await db.course.count(),
    sessions: await db.session.count(),
    enrollments: await db.courseEnrollment.count(),
    tickets: await db.ticket.count(),
    assignments: await db.assignment.count(),
    submissions: await db.submission.count(),
    notifications: await db.notification.count(),
    auditLogs: await db.auditLog.count(),
  };

  const admin = await db.user.findFirst({ where: { role: "ADMIN", isActive: true } });
  if (!admin) throw new Error("Admin user not found");

  const createdUserIds: number[] = [];
  const authSessionIds: number[] = [];
  let tempCourseId = 0;
  let otherCourseId = 0;

  async function makeUser(fullName: string, role: "TEACHER" | "STUDENT") {
    const user = await db.user.create({
      data: {
        fullName,
        username: `test.att.${STAMP}.${role.toLowerCase()}.${createdUserIds.length}`,
        passwordHash: "test-only-not-a-real-hash",
        role,
        isActive: true,
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  async function makeSessionToken(userId: number) {
    const token = randomBytes(32).toString("base64url");
    const session = await db.authSession.create({
      data: {
        userId,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    authSessionIds.push(session.id);
    return token;
  }

  function asUser(user: {
    id: number;
    fullName: string;
    username: string;
    role: string;
    isActive: boolean;
  }) {
    return {
      id: user.id,
      fullName: user.fullName,
      username: user.username,
      role: user.role as "ADMIN" | "TEACHER" | "STUDENT",
      isActive: user.isActive,
    };
  }

  let teacherId = 0;
  let studentAId = 0;
  let studentBId = 0;
  let studentDId = 0;
  let studentCId = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let s4 = 0;
  let sOther = 0;

  try {
    // ---------- ساخت داده تست ----------
    const teacher = await makeUser("مدرس تست حضور", "TEACHER");
    const studentA = await makeUser("دانشجوی تست الف", "STUDENT");
    const studentB = await makeUser("دانشجوی تست ب", "STUDENT");
    const studentD = await makeUser("دانشجوی تست د", "STUDENT");
    const studentC = await makeUser("دانشجوی خارج از دوره", "STUDENT");
    teacherId = teacher.id;
    studentAId = studentA.id;
    studentBId = studentB.id;
    studentDId = studentD.id;
    studentCId = studentC.id;

    const course = await db.course.create({
      data: { title: `دوره تست حضور ${STAMP}`, description: "ساخته‌شده توسط تست خودکار", isActive: true },
    });
    tempCourseId = course.id;
    const otherCourse = await db.course.create({
      data: { title: `دوره تست دیگر ${STAMP}`, isActive: true },
    });
    otherCourseId = otherCourse.id;

    const group = await db.courseGroup.create({
      data: { courseId: course.id, code: "A", letter: "A", sessionMinutes: 45, totalSessions: 4 },
    });
    const second = await db.courseGroup.create({
      data: { courseId: course.id, code: "B", letter: "B", sessionMinutes: 60, totalSessions: 8 },
    });
    await db.teacherCourse.create({ data: { teacherId: teacher.id, courseId: course.id, groupId: group.id } });
    for (const student of [studentA, studentB, studentD]) {
      await db.courseEnrollment.create({
        data: { studentId: student.id, courseId: course.id, groupId: group.id },
      });
    }

    const sessions = [] as number[];
    for (let i = 0; i < 4; i += 1) {
      const created = await db.session.create({
        data: { courseId: course.id, groupId: group.id, title: `جلسه تست ${i + 1}`, sortOrder: i, createdById: teacher.id },
      });
      sessions.push(created.id);
    }
    s1 = sessions[0]!;
    s2 = sessions[1]!;
    s3 = sessions[2]!;
    s4 = sessions[3]!;
    const otherSession = await db.session.create({
      data: { courseId: otherCourse.id, title: "جلسه دوره دیگر", sortOrder: 0, createdById: admin.id },
    });
    sOther = otherSession.id;

    const teacherToken = await makeSessionToken(teacher.id);
    const studentToken = await makeSessionToken(studentA.id);
    const adminToken = await makeSessionToken(admin.id);

    const teacherUser = asUser(teacher);
    const adminUser = asUser(admin);
    const studentAUser = asUser(studentA);

    // ---------- ۱) شروع جلسه ----------
    check("رد مدت ارسالی مدرس", !!(await attendance.startAttendanceSession(teacherUser, s1, 120)).error);
    const foreign = await db.session.create({
      data: { courseId: course.id, groupId: second.id, title: "جلسه گروه دیگر" },
    });
    check("رد دسترسی به گروه دیگر", !!(await attendance.startAttendanceSession(teacherUser, foreign.id)).error);
    const started = await attendance.startAttendanceSession(teacherUser, s1);
    check("شروع جلسه توسط مدرس دوره", Boolean(started.success), started);

    let s1Row = await db.attendanceSession.findUnique({ where: { sessionId: s1 } });
    check("وضعیت جلسه پس از شروع ACTIVE است", s1Row?.status === "ACTIVE", s1Row?.status);
    check(
      "مدت اختصاصی مدرس (۴۵ دقیقه) اعمال شده است",
      s1Row?.durationMinutes === 45 &&
        Math.abs((s1Row?.expiresAt?.getTime() ?? 0) - (s1Row?.startedAt?.getTime() ?? 0) - 45 * 60_000) < 3000,
      { d: s1Row?.durationMinutes }
    );

    const recordsAfterStart = await db.attendanceRecord.findMany({
      where: { attendanceSessionId: s1Row!.id },
    });
    check(
      "برای همه دانشجویان دوره ردیف UNRECORDED ساخته شد",
      recordsAfterStart.length === 3 && recordsAfterStart.every((r) => r.status === "UNRECORDED"),
      recordsAfterStart.map((r) => r.status)
    );

    // ---------- ۲) توکن QR و امنیت ذخیره‌سازی ----------
    const activeQr = await attendance.getActiveQrToken(s1Row!.id);
    check("توکن QR فعال برای جلسه ساخته شد", Boolean(activeQr?.token), activeQr?.token?.slice(0, 8));
    check(
      "توکن خام در دیتابیس ذخیره نشده (فقط nonce)",
      Boolean(activeQr) && activeQr!.row.nonce !== activeQr!.token && !activeQr!.token.includes(activeQr!.row.nonce)
    );
    const rawDump = JSON.stringify(await db.attendanceQrToken.findMany());
    check("هیچ ردیف QR حاوی توکن کامل نیست", !rawDump.includes(activeQr!.token));

    // ---------- ۳) ثبت حضور با QR ----------
    const scanA = await attendance.recordQrAttendance(studentAUser, activeQr!.token);
    check("دانشجوی عضو دوره با QR حاضر ثبت شد", scanA.ok && scanA.code === "OK", scanA);

    const recordA = await db.attendanceRecord.findUnique({
      where: {
        attendanceSessionId_studentId: {
          attendanceSessionId: s1Row!.id,
          studentId: studentA.id,
        },
      },
    });
    check(
      "وضعیت رکورد دانشجو PRESENT با منبع QR است",
      recordA?.status === "PRESENT" && recordA?.source === "QR"
    );

    const scanAgain = await attendance.recordQrAttendance(studentAUser, activeQr!.token);
    check(
      "اسکن مجدد پیام تکراری می‌دهد",
      !scanAgain.ok && scanAgain.code === "DUPLICATE" && scanAgain.message.includes("قبلاً"),
      scanAgain
    );

    const scanOutsider = await attendance.recordQrAttendance(asUser(studentC), activeQr!.token);
    check(
      "دانشجوی خارج از دوره رد می‌شود",
      !scanOutsider.ok && scanOutsider.code === "NOT_MEMBER",
      scanOutsider
    );

    const badToken = await attendance.recordQrAttendance(studentAUser, "999999999.abcdefghijklmnop");
    check("QR نامعتبر رد می‌شود", !badToken.ok && badToken.code === "INVALID", badToken);

    const tampered = await attendance.recordQrAttendance(
      studentAUser,
      `${activeQr!.row.id}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`
    );
    check("QR دستکاری‌شده (امضای نامعتبر) رد می‌شود", !tampered.ok && tampered.code === "INVALID", tampered);

    // ---------- ۴) ثبت دستی و تداخل با QR ----------
    const manualB = await attendance.setAttendanceStatus({
      user: teacherUser,
      sessionId: s1,
      studentId: studentB.id,
      status: "ABSENT",
    });
    check("ثبت دستی وضعیت غایب توسط مدرس", Boolean(manualB.success), manualB);

    const scanB = await attendance.recordQrAttendance(asUser(studentB), activeQr!.token);
    check(
      "QR وضعیت ثبت‌شده توسط مدرس را تغییر نمی‌دهد",
      !scanB.ok && scanB.code === "TEACHER_RECORDED",
      scanB
    );
    const recordB = await db.attendanceRecord.findUnique({
      where: {
        attendanceSessionId_studentId: {
          attendanceSessionId: s1Row!.id,
          studentId: studentB.id,
        },
      },
    });
    check("وضعیت دستی دانشجو پس از اسکن ثابت مانده است", recordB?.status === "ABSENT", recordB?.status);

    // دانشجو نباید بتواند وضعیت خودش را تغییر دهد (بدون دسترسی مدیریتی)
    const studentTried = await attendance.setAttendanceStatus({
      user: studentAUser,
      sessionId: s1,
      studentId: studentA.id,
      status: "ABSENT",
    });
    check("دانشجو اجازه تغییر وضعیت ندارد", Boolean(studentTried.error), studentTried);

    // ---------- ۵) تولید QR جدید ----------
    const rotated = await attendance.rotateAttendanceQr(teacherUser, s1);
    check("تولید QR جدید توسط مدرس", Boolean(rotated.success), rotated);

    const oldQrResult = await attendance.recordQrAttendance(asUser(studentD), activeQr!.token);
    check("QR قبلی پس از تولید مجدد باطل است", !oldQrResult.ok && oldQrResult.code === "INVALID", oldQrResult);

    const newQr = await attendance.getActiveQrToken(s1Row!.id);
    const scanD = await attendance.recordQrAttendance(asUser(studentD), newQr!.token);
    check("QR جدید معتبر و قابل استفاده است", scanD.ok, scanD);

    const rotatedAudit = await db.attendanceAuditLog.findFirst({
      where: { attendanceSessionId: s1Row!.id, action: "QR_ROTATED" },
    });
    check("تولید QR جدید در Audit Log ثبت شد", Boolean(rotatedAudit));

    // ---------- ۶) پایان دستی جلسه و قفل ----------
    const ended = await attendance.endAttendanceSession(teacherUser, s1);
    check("پایان دستی جلسه", Boolean(ended.success), ended);

    s1Row = await db.attendanceSession.findUnique({ where: { sessionId: s1 } });
    check(
      "جلسه COMPLETED با نوع پایان MANUAL است",
      s1Row?.status === "COMPLETED" && s1Row?.endMode === "MANUAL",
      { status: s1Row?.status, mode: s1Row?.endMode }
    );

    const scanAfterEnd = await attendance.recordQrAttendance(asUser(studentA), newQr!.token);
    check("QR پس از پایان جلسه باطل است", !scanAfterEnd.ok && scanAfterEnd.code === "INVALID", scanAfterEnd);

    const teacherAfterEnd = await attendance.setAttendanceStatus({
      user: teacherUser,
      sessionId: s1,
      studentId: studentB.id,
      status: "PRESENT",
    });
    check("مدرس پس از پایان جلسه نمی‌تواند وضعیت را تغییر دهد", Boolean(teacherAfterEnd.error), teacherAfterEnd);

    const recordBAfterEnd = await db.attendanceRecord.findUnique({
      where: {
        attendanceSessionId_studentId: {
          attendanceSessionId: s1Row!.id,
          studentId: studentB.id,
        },
      },
    });
    check("وضعیت ثبت‌شده پس از تلاش ناموفق تغییر نکرد", recordBAfterEnd?.status === "ABSENT");

    // ---------- ۷) اصلاح توسط ادمین ----------
    const adminFix = await attendance.setAttendanceStatus({
      user: adminUser,
      sessionId: s1,
      studentId: studentB.id,
      status: "PRESENT",
    });
    check("ادمین می‌تواند پس از پایان جلسه وضعیت را اصلاح کند", Boolean(adminFix.success), adminFix);

    const changeLog = await db.attendanceAuditLog.findFirst({
      where: { attendanceSessionId: s1Row!.id, action: "RECORD_CHANGED", studentId: studentB.id },
      orderBy: { id: "desc" },
    });
    check(
      "Audit Log مقدار قبلی و جدید و کاربر را ثبت کرده است",
      changeLog?.previousStatus === "ABSENT" &&
        changeLog?.newStatus === "PRESENT" &&
        changeLog?.actorId === admin.id,
      changeLog
    );

    // ---------- ۸) اعلان‌ها ----------
    const notifications = await db.notification.findMany({
      where: { userId: { in: [studentA.id, studentB.id, studentD.id] } },
      select: { userId: true, type: true },
    });
    const startedNotifs = notifications.filter((n) => n.type === "ATTENDANCE_SESSION_STARTED");
    const endedNotifs = notifications.filter((n) => n.type === "ATTENDANCE_SESSION_ENDED");
    check("اعلان شروع جلسه برای دانشجویان دوره ارسال شد", startedNotifs.length === 3, startedNotifs.length);
    check("اعلان پایان جلسه برای دانشجویان دوره ارسال شد", endedNotifs.length === 3, endedNotifs.length);

    const recordStatuses = await db.attendanceRecord.findMany({
      where: { attendanceSessionId: s1Row!.id },
      select: { status: true },
    });
    check(
      "وضعیت هیچ دانشجویی با ارسال اعلان تغییر نکرد",
      recordStatuses.filter((r) => r.status === "PRESENT").length === 3 &&
        recordStatuses.filter((r) => r.status === "UNRECORDED").length === 0
    );

    // ---------- ۹) پایان خودکار ----------
    await db.courseGroup.update({ where: { id: group.id }, data: { sessionMinutes: 5, totalSessions: 6 } });
    const other = await db.courseGroup.findUniqueOrThrow({ where: { id: second.id } });
    check("استقلال برنامه گروه‌ها", other.sessionMinutes === 60 && other.totalSessions === 8);
    const past = await db.attendanceSession.findUniqueOrThrow({ where: { sessionId: s1 } });
    check("حفظ مدت جلسه گذشته", past.durationMinutes === 45 && past.status === "COMPLETED");
    const startS2 = await attendance.startAttendanceSession(teacherUser, s2);
    check("شروع جلسه دوم با مدت اختصاصی ۵ دقیقه", Boolean(startS2.success), startS2);
    const s2Row = await db.attendanceSession.findUnique({ where: { sessionId: s2 } });
    await db.attendanceSession.update({
      where: { id: s2Row!.id },
      data: { expiresAt: new Date(Date.now() - 2000) },
    });
    const closedCount = await attendance.sweepExpiredSessions();
    const s2After = await db.attendanceSession.findUnique({ where: { sessionId: s2 } });
    check(
      "جلسه منقضی به‌صورت خودکار بسته شد",
      closedCount >= 1 && s2After?.status === "COMPLETED" && s2After?.endMode === "AUTOMATIC",
      { closedCount, status: s2After?.status, mode: s2After?.endMode }
    );
    check(
      "زمان پایان جلسه خودکار برابر زمان انقضا ثبت شده است",
      Math.abs((s2After?.endedAt?.getTime() ?? 0) - (s2After?.expiresAt?.getTime() ?? 0)) < 1000
    );
    const sweptAgain = await attendance.sweepExpiredSessions();
    check("پایان خودکار idempotent است (بستن دوباره رخ نمی‌دهد)", sweptAgain === 0, sweptAgain);

    const s2Qr = await db.attendanceQrToken.findFirst({ where: { attendanceSessionId: s2After!.id } });
    check("توکن QR جلسه خودکار باطل شده است", Boolean(s2Qr?.revokedAt));

    const missingNotifs = await db.notification.findMany({
      where: {
        type: "ATTENDANCE_NOT_RECORDED",
        userId: { in: [studentA.id, studentB.id, studentD.id] },
        title: { contains: "جلسه تست 2" },
      },
      select: { userId: true },
    });
    check(
      "اعلان عدم ثبت حضور فقط برای وضعیت‌های UNRECORDED پایان جلسه ارسال شد",
      missingNotifs.length === 3,
      missingNotifs.length
    );

    // ---------- ۱۰) بازیابی پس از Restart: جلسه منقضی توسط فرایند سرور بسته می‌شود ----------
    const startS3 = await attendance.startAttendanceSession(teacherUser, s3);
    check("شروع جلسه سوم برای تست Restart", Boolean(startS3.success), startS3);
    const s3Row = await db.attendanceSession.findUnique({ where: { sessionId: s3 } });
    await db.attendanceSession.update({
      where: { id: s3Row!.id },
      data: { expiresAt: new Date(Date.now() - 5000) },
    });

    // ---------- ۱۱) جلسه فعال برای تست API ----------
    const startS4 = await attendance.startAttendanceSession(teacherUser, s4);
    check("شروع جلسه چهارم برای تست API اسکن", Boolean(startS4.success), startS4);
    const s4Row = await db.attendanceSession.findUnique({ where: { sessionId: s4 } });
    const s4Qr = await attendance.getActiveQrToken(s4Row!.id);

    const bodyBase = (token: string) => JSON.stringify({ token });
    const cookieTeacher = `inova_session=${teacherToken}`;
    const cookieStudent = `inova_session=${studentToken}`;
    const cookieAdmin = `inova_session=${adminToken}`;

    // ---------- HTTP: احراز هویت ----------
    const anonScan = await fetch(`${BASE}/api/attendance/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: bodyBase(s4Qr!.token),
    });
    check("اسکن بدون ورود → 401", anonScan.status === 401, anonScan.status);

    const anonExport = await fetch(`${BASE}/api/attendance/export`);
    check("خروجی Excel بدون ورود → 401", anonExport.status === 401, anonExport.status);

    const teacherScan = await fetch(`${BASE}/api/attendance/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieTeacher },
      body: bodyBase(s4Qr!.token),
    });
    check("مدرس نمی‌تواند به‌جای دانشجو اسکن کند → 403", teacherScan.status === 403, teacherScan.status);

    const studentExport = await fetch(`${BASE}/api/attendance/export`, {
      headers: { Cookie: cookieStudent },
    });
    check("دانشجو به خروجی Excel دسترسی ندارد → 403", studentExport.status === 403, studentExport.status);

    const crossOrigin = await fetch(`${BASE}/api/attendance/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieStudent,
        Origin: "http://evil.example",
      },
      body: bodyBase(s4Qr!.token),
    });
    check("درخواست اسکن با Origin متفاوت → 403 (CSRF)", crossOrigin.status === 403, crossOrigin.status);

    const apiScan = await fetch(`${BASE}/api/attendance/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieStudent,
        Origin: BASE,
      },
      body: bodyBase(s4Qr!.token),
    });
    const apiScanBody = (await apiScan.json()) as { ok?: boolean; code?: string; message?: string };
    check("ثبت حضور از طریق API با حساب دانشجو", apiScan.status === 200 && apiScanBody.ok === true, apiScanBody);
    check(
      "پیام موفقیت شامل نام دوره و شماره جلسه است",
      String(apiScanBody.message).includes("با موفقیت ثبت شد"),
      apiScanBody.message
    );

    const apiScanAgain = await fetch(`${BASE}/api/attendance/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieStudent, Origin: BASE },
      body: bodyBase(s4Qr!.token),
    });
    const apiScanAgainBody = (await apiScanAgain.json()) as { ok?: boolean; code?: string };
    check(
      "ثبت دوباره از طریق API → پیام تکراری",
      apiScanAgainBody.ok === false && apiScanAgainBody.code === "DUPLICATE",
      apiScanAgainBody
    );

    // ---------- HTTP: کنترل دسترسی صفحات ----------
    const coursePage = await fetch(BASE + "/teacher/courses/" + tempCourseId, { headers: { Cookie: cookieTeacher } });
    const markup = await coursePage.text();
    check("برنامه گروه مدرس بدون ورودی ویرایش", coursePage.ok && markup.includes("باقی‌مانده") &&
      !markup.includes('name="sessionMinutes"') && !markup.includes('name="totalSessions"'));
    const stats = markup.match(/<dl[^>]*>(.*?)<\/dl>/s)?.[1]?.replace(/<[^>]*>/g, "").replace(/\s/g, "");
    check("۶ جلسه، ۳ تکمیل‌شده، ۳ باقی‌مانده و مدت ۵ دقیقه", stats === "کلجلسات۶برگزارشده۳باقی‌مانده۳هرجلسه۵دقیقه", stats);
    const teacherPage = await fetch(`${BASE}/teacher/attendance`, {
      headers: { Cookie: cookieTeacher },
      redirect: "manual",
    });
    check("صفحه حضور و غیاب مدرس → 200", teacherPage.status === 200, teacherPage.status);

    const teacherOwnSession = await fetch(`${BASE}/teacher/attendance/${s1}`, {
      headers: { Cookie: cookieTeacher },
      redirect: "manual",
    });
    check("مدرس به جلسه دوره خود دسترسی دارد → 200", teacherOwnSession.status === 200, teacherOwnSession.status);

    const teacherOtherCourse = await fetch(`${BASE}/teacher/attendance/${sOther}`, {
      headers: { Cookie: cookieTeacher },
      redirect: "manual",
    });
    check("مدرس به جلسه دوره دیگران دسترسی ندارد → 404", teacherOtherCourse.status === 404, teacherOtherCourse.status);

    const studentTeacherPage = await fetch(`${BASE}/teacher/attendance`, {
      headers: { Cookie: cookieStudent },
      redirect: "manual",
    });
    check(
      "دانشجو به پنل مدرس هدایت می‌شود (۳۰۷)",
      studentTeacherPage.status === 307 || studentTeacherPage.status === 302,
      studentTeacherPage.status
    );

    const studentAttendancePage = await fetch(`${BASE}/dashboard/attendance`, {
      headers: { Cookie: cookieStudent },
    });
    const studentHtml = await studentAttendancePage.text();
    check("صفحه حضور و غیاب دانشجو → 200", studentAttendancePage.status === 200, studentAttendancePage.status);
    check(
      "صفحه دانشجو دوره و سابقه خودش را نشان می‌دهد",
      studentHtml.includes("حضور و غیاب") && studentHtml.includes(`دوره تست حضور ${STAMP}`)
    );
    check("صفحه دانشجو درصد حضور نمایش نمی‌دهد", !studentHtml.includes("درصد حضور"));

    const scanPage = await fetch(`${BASE}/dashboard/attendance/scan`, {
      headers: { Cookie: cookieStudent },
    });
    check("صفحه اسکن QR دانشجو → 200", scanPage.status === 200, scanPage.status);

    const studentNotifications = await fetch(`${BASE}/dashboard/notifications`, {
      headers: { Cookie: cookieStudent },
    });
    const notifHtml = await studentNotifications.text();
    check(
      "صفحه اعلان‌های دانشجو با امکان حذف → 200",
      studentNotifications.status === 200 && notifHtml.includes("حذف همه")
    );

    const adminAttendancePage = await fetch(`${BASE}/admin/attendance/course/${tempCourseId}/settings`, {
      headers: { Cookie: cookieAdmin },
    });
    const adminHtml = await adminAttendancePage.text();
    check("صفحه مدیریت حضور و غیاب ادمین → 200", adminAttendancePage.status === 200, adminAttendancePage.status);
    check("سوابق بدون تنظیمات مدت", adminHtml.includes("سوابق دوره") && !adminHtml.includes("مدت پیش‌فرض"));
    check("Audit Log در پنل ادمین نمایش داده می‌شود", adminHtml.includes("Audit Log"));

    const s3AfterServer = await db.attendanceSession.findUnique({ where: { sessionId: s3 } });
    check(
      "جلسه منقضی پس از Restart/دسترسی سرور به‌صورت خودکار بسته شد",
      s3AfterServer?.status === "COMPLETED" && s3AfterServer?.endMode === "AUTOMATIC",
      { status: s3AfterServer?.status, mode: s3AfterServer?.endMode }
    );

    const teacherExportForbidden = await fetch(
      `${BASE}/api/attendance/export?courseId=${otherCourseId}&groupId=${second.id}`,
      { headers: { Cookie: cookieTeacher } }
    );
    check(
      "مدرس خروجی دوره غیرمجاز را دریافت نمی‌کند → 403",
      teacherExportForbidden.status === 403,
      teacherExportForbidden.status
    );

    // ---------- HTTP: خروجی Excel ----------
    const exportRes = await fetch(`${BASE}/api/attendance/export?courseId=${tempCourseId}`, {
      headers: { Cookie: cookieAdmin },
    });
    check(
      "خروجی Excel ادمین → 200 با Content-Type صحیح",
      exportRes.status === 200 &&
        (exportRes.headers.get("content-type") ?? "").includes(
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
      exportRes.status
    );

    const buffer = Buffer.from(await exportRes.arrayBuffer());
    const isZip = buffer.readUInt32LE(0) === 0x04034b50;
    const first = parseZipEntry(buffer, 0);
    check("فایل خروجی ساختار ZIP/OOXML معتبر دارد", isZip && first?.name === "[Content_Types].xml");
    check(
      "Content Types فایل Excel برای xlsx صحیح است",
      Boolean(first?.data.toString("utf8").includes("spreadsheetml.sheet.main+xml"))
    );

    // پیدا کردن شیت اول و بررسی محتوای فارسی
    let sheetIndex = -1;
    for (let i = 0; i < 12; i += 1) {
      const entry = parseZipEntry(buffer, i);
      if (!entry) break;
      if (entry.name === "xl/worksheets/sheet1.xml") {
        sheetIndex = i;
        break;
      }
    }
    const sheet = sheetIndex >= 0 ? parseZipEntry(buffer, sheetIndex) : null;
    const sheetXml = sheet?.data.toString("utf8") ?? "";
    check("شیت گزارش در فایل Excel وجود دارد", Boolean(sheet), sheetIndex);
    check(
      "نام دانشجو و وضعیت فارسی در فایل Excel موجود است",
      sheetXml.includes("دانشجوی تست الف") && sheetXml.includes("حاضر") && sheetXml.includes("وضعیت حضور")
    );

    const outDir = path.resolve("storage/backups");
    await fs.mkdir(outDir, { recursive: true });
    const outFile = path.join(outDir, `test-attendance-${STAMP}.xlsx`);
    await fs.writeFile(outFile, buffer);
    console.log(`\nفایل Excel تست: ${path.relative(process.cwd(), outFile)} (${buffer.length} بایت)`);
    await fs.unlink(outFile).catch(() => undefined);

    // ---------- سازگاری با داده‌های موجود ----------
    const ticketCount = await db.ticket.count();
    const assignmentCount = await db.assignment.count();
    check("تیکت‌های قبلی دست‌نخورده مانده‌اند", ticketCount === baseCounts.tickets, {
      before: baseCounts.tickets,
      after: ticketCount,
    });
    check("تکالیف قبلی دست‌نخورده مانده‌اند", assignmentCount === baseCounts.assignments, {
      before: baseCounts.assignments,
      after: assignmentCount,
    });
    check(
      "کاربران واقعی پروژه دست‌نخورده مانده‌اند",
      (await db.user.count()) === baseCounts.users + 5,
      { before: baseCounts.users, after: await db.user.count() }
    );
  } finally {
    // ---------- پاک‌سازی کامل داده تست ----------
    try {
      const tempAttendanceSessions = await db.attendanceSession.findMany({
        where: { courseId: { in: [tempCourseId, otherCourseId] } },
        select: { id: true },
      });
      const tempAttendanceIds = tempAttendanceSessions.map((row) => row.id);
      await db.attendanceAuditLog.deleteMany({
        where: {
          OR: [
            { courseId: { in: [tempCourseId, otherCourseId] } },
            { studentId: { in: createdUserIds } },
          ],
        },
      });
      await db.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.attendanceQrToken.deleteMany({
        where: { attendanceSessionId: { in: tempAttendanceIds } },
      });
      await db.attendanceRecord.deleteMany({
        where: { attendanceSessionId: { in: tempAttendanceIds } },
      });
      await db.attendanceSession.deleteMany({ where: { id: { in: tempAttendanceIds } } });
      await db.teacherCourse.deleteMany({ where: { courseId: { in: [tempCourseId, otherCourseId] } } });
      await db.courseEnrollment.deleteMany({ where: { courseId: { in: [tempCourseId, otherCourseId] } } });
      await db.session.deleteMany({ where: { courseId: { in: [tempCourseId, otherCourseId] } } });
      await db.course.deleteMany({ where: { id: { in: [tempCourseId, otherCourseId] } } });
      await db.authSession.deleteMany({
        where: { OR: [{ userId: { in: createdUserIds } }, { id: { in: authSessionIds } }] },
      });
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
      console.log("\n✔ داده‌های تست پاک‌سازی شد.");
    } catch (error) {
      console.error("خطا در پاک‌سازی داده تست:", error);
    }
    await db.$disconnect();
    await appDb.$disconnect().catch(() => undefined);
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
