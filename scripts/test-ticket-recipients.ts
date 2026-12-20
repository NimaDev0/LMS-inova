/**
 * تست‌های دسترسی گیرندگان پیام هنرجو (مدرس گروه خودش + مدیریت سامانه)
 *
 *   npx tsx scripts/test-ticket-recipients.ts
 *
 * پیش‌نیاز: سرور روی TEST_BASE_URL (پیش‌فرض http://localhost:3100) در حال اجرا باشد
 * داده‌های موقت ساخته و در پایان پاک می‌شوند؛ داده واقعی تغییر نمی‌کند.
 */
import path from "node:path";
import fs from "node:fs/promises";
import { randomBytes, createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3100";
const STAMP = Date.now().toString(36);

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`✔ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.error(`✘ ${name}`, extra ?? "");
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function makePng(): Buffer {
  // امضای PNG + چند بایت تصادفی برای عبور از بررسی Magic Bytes
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from("inova-test-png-data"),
  ]);
}

async function main() {
  process.env.DATABASE_URL = `file:${path.resolve("prisma/dev.db").replace(/\\/g, "/")}`;
  const db = new PrismaClient();

  const createdUserIds: number[] = [];
  const createdCourseIds: number[] = [];
  const createdTicketIds: number[] = [];
  const createdAuthSessionIds: number[] = [];
  const createdFilePaths: string[] = [];

  async function makeUser(label: string, role: "ADMIN" | "TEACHER" | "STUDENT") {
    const user = await db.user.create({
      data: {
        fullName: `تست‌گیرنده ${label} ${STAMP}`,
        username: `tr-${label}-${STAMP}`,
        passwordHash: "test-only-not-a-real-hash",
        role,
        isActive: true,
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  async function makeToken(userId: number) {
    const token = randomBytes(32).toString("base64url");
    const session = await db.authSession.create({
      data: {
        userId,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    createdAuthSessionIds.push(session.id);
    return `inova_session=${token}`;
  }

  async function createTicket(cookie: string, fields: Record<string, string>, file?: File) {
    const fd = new FormData();
    for (const [key, value] of Object.entries(fields)) fd.set(key, value);
    if (file) fd.append("files", file);
    const res = await fetch(`${BASE}/api/tickets`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: BASE },
      body: fd,
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      ticketId?: number;
      error?: string;
    };
    if (body.ticketId) createdTicketIds.push(body.ticketId);
    return { res, body };
  }

  async function reply(cookie: string, ticketId: number, messageBody: string) {
    const fd = new FormData();
    fd.set("messageBody", messageBody);
    return fetch(`${BASE}/api/tickets/${ticketId}/messages`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: BASE },
      body: fd,
    });
  }

  async function getRecipients(cookie: string, courseId?: number) {
    const url = courseId
      ? `${BASE}/api/tickets/recipients?courseId=${courseId}`
      : `${BASE}/api/tickets/recipients`;
    const res = await fetch(url, { headers: { Cookie: cookie } });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      courses?: { id: number; title: string }[];
      teachers?: { id: number; fullName: string }[];
      management?: { available: boolean; label: string };
      error?: string;
    };
    return { res, body };
  }

  try {
    const admin = await makeUser("admin", "ADMIN");
    const teacherA = await makeUser("teacher-a", "TEACHER");
    const teacherB = await makeUser("teacher-b", "TEACHER");
    const teacherC = await makeUser("teacher-c", "TEACHER");
    const studentA = await makeUser("student-a", "STUDENT");
    const studentB = await makeUser("student-b", "STUDENT");
    const studentMulti = await makeUser("student-multi", "STUDENT");
    const studentNoTeacher = await makeUser("student-noteacher", "STUDENT");

    const courseMain = await db.course.create({
      data: {
        title: `دوره تست پیام اصلی ${STAMP}`,
        isActive: true,
        groups: {
          create: [
            { letter: "A", term: 1, code: "A1" },
            { letter: "B", term: 1, code: "B1" },
            { letter: "N", term: 1, code: "N1" },
          ],
        },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseMain.id);
    const groupA1 = courseMain.groups.find((g) => g.code === "A1")!;
    const groupB1 = courseMain.groups.find((g) => g.code === "B1")!;
    const groupN1 = courseMain.groups.find((g) => g.code === "N1")!;

    const courseOther = await db.course.create({
      data: {
        title: `دوره تست پیام دوم ${STAMP}`,
        isActive: true,
        groups: { create: [{ letter: "C", term: 1, code: "C1" }] },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseOther.id);
    const groupC1 = courseOther.groups[0]!;

    // teacherA -> A1، teacherB -> B1 (هر دو در همان دوره)، teacherC -> C1 (دوره دیگر)
    await db.teacherCourse.createMany({
      data: [
        { teacherId: teacherA.id, courseId: courseMain.id, groupId: groupA1.id },
        { teacherId: teacherB.id, courseId: courseMain.id, groupId: groupB1.id },
        { teacherId: teacherC.id, courseId: courseOther.id, groupId: groupC1.id },
      ],
    });

    await db.courseEnrollment.createMany({
      data: [
        { studentId: studentA.id, courseId: courseMain.id, groupId: groupA1.id },
        { studentId: studentB.id, courseId: courseMain.id, groupId: groupB1.id },
        { studentId: studentMulti.id, courseId: courseMain.id, groupId: groupA1.id },
        { studentId: studentMulti.id, courseId: courseOther.id, groupId: groupC1.id },
        { studentId: studentNoTeacher.id, courseId: courseMain.id, groupId: groupN1.id },
      ],
    });

    const cookieAdmin = await makeToken(admin.id);
    const cookieTeacherA = await makeToken(teacherA.id);
    const cookieTeacherB = await makeToken(teacherB.id);
    const cookieStudentA = await makeToken(studentA.id);
    const cookieStudentB = await makeToken(studentB.id);
    const cookieStudentMulti = await makeToken(studentMulti.id);
    const cookieStudentNoTeacher = await makeToken(studentNoTeacher.id);

    // ۱) هنرجوی گروه A فقط مدرس گروه A را می‌بیند
    const recA = await getRecipients(cookieStudentA, courseMain.id);
    check("۱. API گیرندگان برای هنرجوی گروه A موفق است", recA.res.status === 200 && recA.body.ok === true);
    check(
      "۱. هنرجوی گروه A فقط مدرس گروه A را می‌بیند",
      recA.body.teachers?.length === 1 && recA.body.teachers[0]?.id === teacherA.id,
      recA.body.teachers
    );

    // ۲) مدرس گروه B در همان دوره نمایش داده نمی‌شود (API و صفحه)
    const recAIds = (recA.body.teachers ?? []).map((t) => t.id);
    check("۲. مدرس گروه B در همان دوره در API نمایش داده نمی‌شود", !recAIds.includes(teacherB.id));
    const studentPage = await fetch(`${BASE}/dashboard/tickets`, {
      headers: { Cookie: cookieStudentA },
    });
    const studentHtml = await studentPage.text();
    check("۲. صفحه پیام‌های هنرجو بارگذاری می‌شود", studentPage.status === 200);
    check(
      "۲. نام مدرس گروه B در HTML صفحه هنرجو افشا نمی‌شود",
      !studentHtml.includes(teacherB.fullName)
    );

    // ۳) مدیریت به‌عنوان گیرنده مستقل از دوره/مدرس قابل انتخاب است
    const recInitial = await getRecipients(cookieStudentA);
    check(
      "۳. گزینه مدیریت با برچسب مشخص در فهرست گیرندگان هست",
      recInitial.body.management?.available === true &&
        recInitial.body.management?.label === "مدیریت سامانه",
      recInitial.body.management
    );
    check(
      "۳. بدون انتخاب دوره هیچ مدرسی از API افشا نمی‌شود",
      (recInitial.body.teachers ?? []).length === 0
    );
    check(
      "۳. دوره‌های فعال هنرجو در فهرست اولیه می‌آید",
      (recInitial.body.courses ?? []).some((c) => c.id === courseMain.id)
    );

    // ۴) ارسال پیام متنی به مدیریت بدون دوره/مدرس
    const mgmtSubject = `پیام تست مدیریت ${STAMP}`;
    const mgmtTicket = await createTicket(cookieStudentA, {
      recipientType: "MANAGEMENT",
      subject: mgmtSubject,
      messageBody: "سلام مدیریت، این یک پیام تست است.",
    });
    const mgmtTicketId = mgmtTicket.body.ticketId ?? 0;
    check(
      "۴. هنرجو می‌تواند پیام متنی به مدیریت ارسال کند → 201",
      mgmtTicket.res.status === 201 && mgmtTicketId > 0,
      { status: mgmtTicket.res.status, body: mgmtTicket.body }
    );
    const resolvedAdmin = await db.user.findFirst({
      where: { role: "ADMIN", isActive: true },
      orderBy: { id: "asc" },
    });
    const mgmtRow = await db.ticket.findUnique({ where: { id: mgmtTicketId } });
    check(
      "۴. گیرنده مدیریت در دیتابیس حساب ADMIN فعال است",
      Boolean(mgmtRow && mgmtRow.teacherId && resolvedAdmin && mgmtRow.teacherId === resolvedAdmin.id && mgmtRow.courseId === null)
    );
    const adminNotif = await db.notification.count({
      where: { userId: resolvedAdmin?.id ?? -1, href: `/admin/tickets/${mgmtTicketId}` },
    });
    check("۴. اعلان پیام جدید برای حساب مدیریت ساخته می‌شود", adminNotif === 1, adminNotif);

    // ۵) پیام در صندوق مدیریت دیده می‌شود
    const adminInbox = await fetch(`${BASE}/admin/tickets`, { headers: { Cookie: cookieAdmin } });
    const adminInboxHtml = await adminInbox.text();
    check("۵. صندوق پیام‌های مدیریت بارگذاری می‌شود", adminInbox.status === 200);
    check("۵. پیام ارسالی هنرجو در صندوق مدیریت نمایش داده می‌شود", adminInboxHtml.includes(mgmtSubject));

    // ۶) مدیریت پیام را می‌بیند و پاسخ می‌دهد
    const adminDetail = await fetch(`${BASE}/admin/tickets/${mgmtTicketId}`, {
      headers: { Cookie: cookieAdmin },
    });
    const adminDetailHtml = await adminDetail.text();
    check("۶. مدیریت صفحه پیام را می‌بیند → 200", adminDetail.status === 200);
    check("۶. متن پیام هنرجو در صفحه مدیریت دیده می‌شود", adminDetailHtml.includes("این یک پیام تست است."));
    const adminReplyRes = await reply(cookieAdmin, mgmtTicketId, "پاسخ مدیریت به هنرجو");
    check("۶. مدیریت می‌تواند به پیام پاسخ دهد → 201", adminReplyRes.status === 201, adminReplyRes.status);
    const studentMgmtDetail = await fetch(`${BASE}/dashboard/tickets/${mgmtTicketId}`, {
      headers: { Cookie: cookieStudentA },
    });
    const studentMgmtHtml = await studentMgmtDetail.text();
    check("۶. پاسخ مدیریت برای هنرجو قابل مشاهده است", studentMgmtHtml.includes("پاسخ مدیریت به هنرجو"));

    // ۷) پیوست فایل به مدیریت
    const png = makePng();
    const attachFile = new File([new Uint8Array(png)], `test-${STAMP}.png`, { type: "image/png" });
    const attachTicket = await createTicket(
      cookieStudentA,
      {
        recipientType: "MANAGEMENT",
        subject: `پیام پیوست مدیریت ${STAMP}`,
        messageBody: "پیام با پیوست برای مدیریت",
      },
      attachFile
    );
    const attachTicketId = attachTicket.body.ticketId ?? 0;
    check(
      "۷. ارسال پیام با فایل پیوست به مدیریت → 201",
      attachTicket.res.status === 201 && attachTicketId > 0,
      { status: attachTicket.res.status, body: attachTicket.body }
    );
    const attachment = await db.ticketAttachment.findFirst({
      where: { ticketMessage: { ticketId: attachTicketId } },
    });
    if (attachment) createdFilePaths.push(attachment.filePath);
    check("۷. پیوست در دیتابیس ثبت شده است", Boolean(attachment && attachment.fileSize === png.length));
    if (attachment) {
      const studentDownload = await fetch(`${BASE}/api/ticket-attachments/${attachment.id}`, {
        headers: { Cookie: cookieStudentA },
      });
      const adminDownload = await fetch(`${BASE}/api/ticket-attachments/${attachment.id}`, {
        headers: { Cookie: cookieAdmin },
      });
      check("۷. هنرجو می‌تواند پیوست پیام مدیریت را دریافت کند → 200", studentDownload.status === 200);
      check("۷. مدیریت می‌تواند پیوست را دریافت کند → 200", adminDownload.status === 200);
      const otherDownload = await fetch(`${BASE}/api/ticket-attachments/${attachment.id}`, {
        headers: { Cookie: cookieStudentB },
      });
      check("۷. هنرجوی دیگر به پیوست دسترسی ندارد → 403", otherDownload.status === 403, otherDownload.status);
    }

    // ۸) درخواست مستقیم با شناسه مدرس گروه دیگر رد می‌شود
    const crossGroup = await createTicket(cookieStudentA, {
      recipientType: "TEACHER",
      courseId: String(courseMain.id),
      teacherId: String(teacherB.id),
      subject: `تلاش غیرمجاز ${STAMP}`,
      messageBody: "ارسال به مدرس گروه دیگر",
    });
    check(
      "۸. ارسال مستقیم به مدرس گروه دیگر همان دوره → 403",
      crossGroup.res.status === 403,
      { status: crossGroup.res.status, body: crossGroup.body }
    );

    // ۹) گیرنده غیرمجاز با دستکاری درخواست رد می‌شود
    const fakeStudent = await createTicket(cookieStudentA, {
      recipientType: "TEACHER",
      courseId: String(courseMain.id),
      teacherId: String(studentB.id),
      subject: `تلاش غیرمجاز دو ${STAMP}`,
      messageBody: "ارسال به هنرجوی دیگر",
    });
    check("۹. ارسال به هنرجوی دیگر به‌عنوان مدرس → 403", fakeStudent.res.status === 403, fakeStudent.res.status);
    const fakeType = await createTicket(cookieStudentA, {
      recipientType: "FAKE",
      courseId: String(courseMain.id),
      teacherId: String(teacherA.id),
      subject: `تلاش غیرمجاز سه ${STAMP}`,
      messageBody: "نوع گیرنده جعلی",
    });
    check("۹. نوع گیرنده جعلی رد می‌شود → 400", fakeType.res.status === 400, fakeType.res.status);
    const wrongCourse = await createTicket(cookieStudentA, {
      recipientType: "TEACHER",
      courseId: String(courseOther.id),
      teacherId: String(teacherC.id),
      subject: `تلاش غیرمجاز چهار ${STAMP}`,
      messageBody: "دوره‌ای که هنرجو در آن ثبت‌نام ندارد",
    });
    check("۹. ارسال به دوره‌ای که هنرجو ثبت‌نام ندارد → 403", wrongCourse.res.status === 403, wrongCourse.res.status);

    // ۱۰) تغییر دوره فهرست مدرس‌ها را درست عوض می‌کند
    const multiMain = await getRecipients(cookieStudentMulti, courseMain.id);
    const multiOther = await getRecipients(cookieStudentMulti, courseOther.id);
    check(
      "۱۰. دوره اول فقط مدرس گروه همان دوره را برمی‌گرداند",
      multiMain.res.status === 200 &&
        multiMain.body.teachers?.length === 1 &&
        multiMain.body.teachers[0]?.id === teacherA.id,
      multiMain.body.teachers
    );
    check(
      "۱۰. تغییر دوره فهرست مدرس‌ها را به مدرس گروه دوره دوم تغییر می‌دهد",
      multiOther.res.status === 200 &&
        multiOther.body.teachers?.length === 1 &&
        multiOther.body.teachers[0]?.id === teacherC.id,
      multiOther.body.teachers
    );
    const crossMulti = await createTicket(cookieStudentMulti, {
      recipientType: "TEACHER",
      courseId: String(courseMain.id),
      teacherId: String(teacherC.id),
      subject: `تلاش غیرمجاز پنج ${STAMP}`,
      messageBody: "مدرس دوره دیگر در این دوره",
    });
    check("۱۰. مدرس دوره دیگر برای دوره فعلی رد می‌شود → 403", crossMulti.res.status === 403, crossMulti.res.status);

    // ۱۱) گروه بدون مدرس: فهرست خالی
    const noTeacherRec = await getRecipients(cookieStudentNoTeacher, courseMain.id);
    check(
      "۱۱. گروه بدون مدرس فهرست مدرس خالی برمی‌گرداند (بدون خطا)",
      noTeacherRec.res.status === 200 && (noTeacherRec.body.teachers ?? []).length === 0,
      noTeacherRec.body
    );
    const noTeacherSend = await createTicket(cookieStudentNoTeacher, {
      recipientType: "TEACHER",
      courseId: String(courseMain.id),
      teacherId: String(teacherA.id),
      subject: `تلاش غیرمجاز شش ${STAMP}`,
      messageBody: "مدرس گروه دیگر برای گروه بدون مدرس",
    });
    check("۱۱. ارسال به مدرس غیرمرتبط برای گروه بدون مدرس → 403", noTeacherSend.res.status === 403);

    // ۱۲) مدرس تکراری در فهرست نیست
    const allTeacherIds = (recA.body.teachers ?? []).map((t) => t.id);
    check(
      "۱۲. شناسه مدرس تکراری در فهرست وجود ندارد",
      new Set(allTeacherIds).size === allTeacherIds.length
    );

    // ۱۳) رفتار پیام‌رسانی ادمین و مدرس همچنان سالم است
    const teacherTicket = await createTicket(cookieStudentA, {
      recipientType: "TEACHER",
      courseId: String(courseMain.id),
      teacherId: String(teacherA.id),
      subject: `پیام تست مدرس ${STAMP}`,
      messageBody: "پیام به مدرس گروه خودم",
    });
    const teacherTicketId = teacherTicket.body.ticketId ?? 0;
    check(
      "۱۳. هنرجو می‌تواند به مدرس گروه خودش پیام بفرستد → 201",
      teacherTicket.res.status === 201 && teacherTicketId > 0,
      { status: teacherTicket.res.status, body: teacherTicket.body }
    );
    const teacherInbox = await fetch(`${BASE}/teacher/tickets`, {
      headers: { Cookie: cookieTeacherA },
    });
    const teacherInboxHtml = await teacherInbox.text();
    check("۱۳. صندوق مدرس پیام جدید را نشان می‌دهد", teacherInbox.status === 200 && teacherInboxHtml.includes(`پیام تست مدرس ${STAMP}`));
    const teacherReplyRes = await reply(cookieTeacherA, teacherTicketId, "پاسخ مدرس گروه");
    check("۱۳. پاسخ مدرس به هنرجو → 201", teacherReplyRes.status === 201, teacherReplyRes.status);
    const studentTeacherDetail = await fetch(`${BASE}/dashboard/tickets/${teacherTicketId}`, {
      headers: { Cookie: cookieStudentA },
    });
    const studentTeacherHtml = await studentTeacherDetail.text();
    check("۱۳. پاسخ مدرس برای هنرجو قابل مشاهده است", studentTeacherHtml.includes("پاسخ مدرس گروه"));
    const adminSeesTeacherTicket = await fetch(`${BASE}/admin/tickets/${teacherTicketId}`, {
      headers: { Cookie: cookieAdmin },
    });
    check("۱۳. مدیریت همچنان به گفتگوی مدرس دسترسی دارد → 200", adminSeesTeacherTicket.status === 200);
    const adminReplyTeacherTicket = await reply(cookieAdmin, teacherTicketId, "پاسخ مدیریت در گفتگوی مدرس");
    check("۱۳. مدیریت همچنان می‌تواند در گفتگوی مدرس پاسخ دهد → 201", adminReplyTeacherTicket.status === 201);

    // ۱۴) مجوزهای مشاهده، پاسخ و تاریخچه گفتگو حفظ می‌شوند
    const otherStudentDetail = await fetch(`${BASE}/dashboard/tickets/${mgmtTicketId}`, {
      headers: { Cookie: cookieStudentB },
    });
    check("۱۴. هنرجوی دیگر به صفحه پیام مدیریت دسترسی ندارد → 404", otherStudentDetail.status === 404, otherStudentDetail.status);
    const otherStudentReply = await reply(cookieStudentB, mgmtTicketId, "تلاش پاسخ غیرمجاز");
    check("۱۴. هنرجوی دیگر به API پاسخ پیام مدیریت دسترسی ندارد → 403", otherStudentReply.status === 403, otherStudentReply.status);
    const teacherOnMgmt = await fetch(`${BASE}/teacher/tickets/${mgmtTicketId}`, {
      headers: { Cookie: cookieTeacherA },
    });
    check("۱۴. مدرس به گفتگوی مدیریت دسترسی ندارد → 404", teacherOnMgmt.status === 404, teacherOnMgmt.status);
    const teacherReplyMgmt = await reply(cookieTeacherA, mgmtTicketId, "تلاش پاسخ مدرس به مدیریت");
    check("۱۴. مدرس به API پاسخ گفتگوی مدیریت دسترسی ندارد → 403", teacherReplyMgmt.status === 403, teacherReplyMgmt.status);
    const teacherBOwn = await fetch(`${BASE}/teacher/tickets/${teacherTicketId}`, {
      headers: { Cookie: cookieTeacherB },
    });
    check("۱۴. مدرس گروه دیگر به گفتگوی مدرس A دسترسی ندارد → 404", teacherBOwn.status === 404, teacherBOwn.status);
    const history = await db.ticketMessage.findMany({
      where: { ticketId: mgmtTicketId },
      orderBy: { id: "asc" },
    });
    check(
      "۱۴. تاریخچه کامل گفتگو (پیام هنرجو + پاسخ مدیریت) حفظ شده است",
      history.length === 2 &&
        history[0]?.senderRole === "STUDENT" &&
        history[1]?.senderRole === "ADMIN",
      history.map((m) => m.senderRole)
    );
    const teacherInboxNoMgmt = await fetch(`${BASE}/teacher/tickets`, {
      headers: { Cookie: cookieTeacherA },
    });
    const teacherInboxNoMgmtHtml = await teacherInboxNoMgmt.text();
    check(
      "۱۴. پیام مدیریت در صندوق مدرس نمایش داده نمی‌شود",
      !teacherInboxNoMgmtHtml.includes(mgmtSubject)
    );
  } finally {
    // ---------- پاک‌سازی داده‌های موقت ----------
    if (createdTicketIds.length > 0) {
      const hrefs = createdTicketIds.flatMap((id) => [
        `/dashboard/tickets/${id}`,
        `/teacher/tickets/${id}`,
        `/admin/tickets/${id}`,
      ]);
      await db.notification.deleteMany({ where: { href: { in: hrefs } } });
      const attachments = await db.ticketAttachment.findMany({
        where: { ticketMessage: { ticketId: { in: createdTicketIds } } },
        select: { filePath: true },
      });
      for (const a of attachments) createdFilePaths.push(a.filePath);
      await db.ticketInboxDeletion.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
      await db.ticketAttachment.deleteMany({
        where: { ticketMessage: { ticketId: { in: createdTicketIds } } },
      });
      await db.ticketMessage.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
      await db.ticket.deleteMany({ where: { id: { in: createdTicketIds } } });
    }
    // فقط فایل‌های پیوستی که خود تست ساخته پاک می‌شوند
    for (const key of Array.from(new Set(createdFilePaths))) {
      const abs = path.resolve(process.cwd(), "storage", key);
      await fs.unlink(abs).catch(() => undefined);
    }
    await db.teacherCourse.deleteMany({ where: { teacherId: { in: createdUserIds } } });
    await db.courseEnrollment.deleteMany({ where: { studentId: { in: createdUserIds } } });
    await db.courseGroup.deleteMany({ where: { courseId: { in: createdCourseIds } } });
    await db.course.deleteMany({ where: { id: { in: createdCourseIds } } });
    await db.authSession.deleteMany({ where: { id: { in: createdAuthSessionIds } } });
    await db.user.deleteMany({ where: { id: { in: createdUserIds } } });

    await db.$disconnect();
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.log("موارد ناموفق:");
    for (const name of failures) console.log(` - ${name}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
