/**
 * آپدیت ۲۷ — تست‌های پنل مدرس (گروه‌بندی، دوره‌های من، جلسه، اعلان پیام)
 *
 *   npx tsx scripts/test-update27-groups.ts
 *
 * پیش‌نیاز: سرور روی TEST_BASE_URL (پیش‌فرض http://localhost:3100) در حال اجرا باشد
 *
 * داده‌های موقت روی prisma/dev.db ساخته و در پایان پاک می‌شوند.
 */
import path from "node:path";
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

async function main() {
  process.env.DATABASE_URL = `file:${path.resolve("prisma/dev.db").replace(/\\/g, "/")}`;
  const db = new PrismaClient();

  const createdUserIds: number[] = [];
  const createdCourseIds: number[] = [];
  const createdTicketIds: number[] = [];
  const createdAssignmentIds: number[] = [];
  const createdAuthSessionIds: number[] = [];

  async function makeUser(label: string, role: "ADMIN" | "TEACHER" | "STUDENT") {
    const user = await db.user.create({
      data: {
        fullName: `تست۲۷ ${label} ${STAMP}`,
        username: `t27-${label}-${STAMP}`,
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

  try {
    const admin = await makeUser("admin", "ADMIN");
    const teacherA = await makeUser("teacher-a", "TEACHER");
    const teacherB = await makeUser("teacher-b", "TEACHER");
    const studentA1 = await makeUser("student-a1", "STUDENT");
    const studentC1 = await makeUser("student-c1", "STUDENT");
    const studentB1 = await makeUser("student-b1", "STUDENT");

    const courseMain = await db.course.create({
      data: {
        title: `دوره تست اصلی ${STAMP}`,
        isActive: true,
        groups: {
          create: [
            { letter: "A", term: 1, code: "A1" },
            { letter: "C", term: 1, code: "C1" },
          ],
        },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseMain.id);
    const groupA1 = courseMain.groups.find((g) => g.code === "A1")!;
    const groupC1 = courseMain.groups.find((g) => g.code === "C1")!;

    const courseB = await db.course.create({
      data: {
        title: `دوره تست B ${STAMP}`,
        isActive: true,
        groups: { create: [{ letter: "B", term: 1, code: "B1" }] },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseB.id);
    const groupB1 = courseB.groups[0]!;

    // teacherA -> A1 و C1 (دو گروه)
    await db.teacherCourse.createMany({
      data: [
        { teacherId: teacherA.id, courseId: courseMain.id, groupId: groupA1.id },
        { teacherId: teacherA.id, courseId: courseMain.id, groupId: groupC1.id },
      ],
    });
    // teacherB -> B1
    await db.teacherCourse.create({
      data: { teacherId: teacherB.id, courseId: courseB.id, groupId: groupB1.id },
    });

    await db.courseEnrollment.createMany({
      data: [
        { studentId: studentA1.id, courseId: courseMain.id, groupId: groupA1.id },
        { studentId: studentC1.id, courseId: courseMain.id, groupId: groupC1.id },
        { studentId: studentB1.id, courseId: courseB.id, groupId: groupB1.id },
      ],
    });

    const cookieTeacherA = await makeToken(teacherA.id);
    const cookieTeacherB = await makeToken(teacherB.id);
    const cookieStudentA1 = await makeToken(studentA1.id);

    // ---------- خواسته ۲: دوره‌های من ----------
    const coursesPage = await fetch(`${BASE}/teacher/courses`, {
      headers: { Cookie: cookieTeacherA },
    });
    const coursesHtml = await coursesPage.text();
    check("دوره‌های من مدرس بارگذاری می‌شود → 200", coursesPage.status === 200, coursesPage.status);
    check("دوره‌های من شامل A1 است", coursesHtml.includes("A1"));
    check("دوره‌های من شامل C1 است", coursesHtml.includes("C1"));
    check("دوره‌های من شامل B1 نیست", !coursesHtml.includes("B1"));

    const unauthorizedCourse = await fetch(`${BASE}/teacher/courses/${courseB.id}`, {
      headers: { Cookie: cookieTeacherA },
    });
    check("آدرس مستقیم دوره غیرمجاز → 404", unauthorizedCourse.status === 404, unauthorizedCourse.status);

    const unauthorizedSessions = await fetch(`${BASE}/teacher/courses/${courseB.id}/sessions`, {
      headers: { Cookie: cookieTeacherA },
    });
    check("آدرس مستقیم جلسات دوره غیرمجاز → 404", unauthorizedSessions.status === 404, unauthorizedSessions.status);

    // ---------- خواسته ۱: تکالیف ----------
    const formOwn = new FormData();
    formOwn.set("courseId", String(courseMain.id));
    formOwn.set("groupId", String(groupA1.id));
    formOwn.set("title", `تکلیف تست ${STAMP}`);
    formOwn.set("description", "توضیح");
    formOwn.set("maxScore", "20");
    formOwn.set("publishedAt", new Date().toISOString().slice(0, 16));
    formOwn.set("dueAt", new Date(Date.now() + 86400000).toISOString().slice(0, 16));
    formOwn.set("audienceAll", "on");
    formOwn.set("isActive", "on");
    const ownAssignmentRes = await fetch(`${BASE}/api/assignments`, {
      method: "POST",
      headers: { Cookie: cookieTeacherA, Origin: BASE },
      body: formOwn,
    });
    const ownAssignmentBody = (await ownAssignmentRes.json().catch(() => ({}))) as {
      assignmentId?: number;
      id?: number;
    };
    const ownAssignmentId = ownAssignmentBody.assignmentId ?? ownAssignmentBody.id ?? 0;
    if (ownAssignmentId) createdAssignmentIds.push(ownAssignmentId);
    check("مدرس A1 تکلیف گروه خودش را می‌سازد → 201", ownAssignmentRes.status === 201 && ownAssignmentId > 0, {
      status: ownAssignmentRes.status,
      body: ownAssignmentBody,
    });

    const formCross = new FormData();
    formCross.set("courseId", String(courseB.id));
    formCross.set("groupId", String(groupB1.id));
    formCross.set("title", `تکلیف غیرمجاز ${STAMP}`);
    formCross.set("description", "x");
    formCross.set("maxScore", "20");
    formCross.set("publishedAt", new Date().toISOString().slice(0, 16));
    formCross.set("dueAt", new Date(Date.now() + 86400000).toISOString().slice(0, 16));
    formCross.set("audienceAll", "on");
    formCross.set("isActive", "on");
    const crossAssignmentRes = await fetch(`${BASE}/api/assignments`, {
      method: "POST",
      headers: { Cookie: cookieTeacherA, Origin: BASE },
      body: formCross,
    });
    check("مدرس A1 برای گروه B1 تکلیف نمی‌سازد → 403", crossAssignmentRes.status === 403, crossAssignmentRes.status);

    // فرم تکلیف فقط گروه‌های خودش را نشان می‌دهد
    const assignmentFormPage = await fetch(`${BASE}/teacher/assignments/new`, {
      headers: { Cookie: cookieTeacherA },
    });
    const assignmentFormHtml = await assignmentFormPage.text();
    check("فرم تکلیف بارگذاری می‌شود → 200", assignmentFormPage.status === 200, assignmentFormPage.status);
    check("فرم تکلیف شامل A1 است", assignmentFormHtml.includes("A1"));
    check("فرم تکلیف شامل C1 است", assignmentFormHtml.includes("C1"));
    check("فرم تکلیف شامل B1 نیست", !assignmentFormHtml.includes("B1"));

    // ---------- خواسته ۳: جلسه ----------
    // دسترسی گروهی (سرور): isTeacherOfGroup معادل teacherCourse
    const teacherCourseA1 = await db.teacherCourse.findFirst({
      where: { teacherId: teacherA.id, courseId: courseMain.id, groupId: groupA1.id },
    });
    const teacherCourseB1 = await db.teacherCourse.findFirst({
      where: { teacherId: teacherA.id, courseId: courseB.id, groupId: groupB1.id },
    });
    check("مدرس A1 به گروه A1 تخصیص دارد", Boolean(teacherCourseA1));
    check("مدرس A1 به گروه B1 تخصیص ندارد", !teacherCourseB1);

    const sessionsPage = await fetch(`${BASE}/teacher/courses/${courseMain.id}/sessions`, {
      headers: { Cookie: cookieTeacherA },
    });
    const sessionsHtml = await sessionsPage.text();
    check("صفحه جلسات گروه خودش بارگذاری می‌شود → 200", sessionsPage.status === 200, sessionsPage.status);
    check("فرم جلسه شامل A1 است", sessionsHtml.includes("A1"));
    check("فرم جلسه شامل C1 است", sessionsHtml.includes("C1"));
    check("فرم جلسه شامل B1 نیست", !sessionsHtml.includes("B1"));

    // ---------- خواسته ۴: اعلان پیام/تیکت ----------
    const ticketForm = new FormData();
    ticketForm.set("courseId", String(courseMain.id));
    ticketForm.set("teacherId", String(teacherA.id));
    ticketForm.set("subject", `پیام تست ${STAMP}`);
    ticketForm.set("messageBody", "سلام، پیام تست");
    const ticketRes = await fetch(`${BASE}/api/tickets`, {
      method: "POST",
      headers: { Cookie: cookieStudentA1, Origin: BASE },
      body: ticketForm,
    });
    const ticketBody = (await ticketRes.json().catch(() => ({}))) as { ticketId?: number };
    const ticketId = ticketBody.ticketId ?? 0;
    if (ticketId) createdTicketIds.push(ticketId);
    check("هنرجو تیکت می‌سازد → 201", ticketRes.status === 201 && ticketId > 0, {
      status: ticketRes.status,
      body: ticketBody,
    });

    const ticketHref = `/dashboard/tickets/${ticketId}`;
    const teacherTicketHref = `/teacher/tickets/${ticketId}`;

    // اعلان برای مدرس ساخته شده (پیام هنرجو)
    let teacherNotifCount = await db.notification.count({
      where: { userId: teacherA.id, href: teacherTicketHref },
    });
    check("پیام هنرجو اعلان برای مدرس می‌سازد", teacherNotifCount === 1, teacherNotifCount);

    // فرستنده (هنرجو) اعلان نمی‌گیرد
    const studentSelfNotif = await db.notification.count({
      where: { userId: studentA1.id, href: ticketHref },
    });
    check("فرستنده (هنرجو) اعلان نمی‌گیرد", studentSelfNotif === 0, studentSelfNotif);

    // مدرس گروه دیگر اعلان نمی‌گیرد
    const otherTeacherNotif = await db.notification.count({
      where: { userId: teacherB.id },
    });
    check("مدرس گروه دیگر اعلان نمی‌گیرد", otherTeacherNotif === 0, otherTeacherNotif);

    // پاسخ مدرس -> اعلان برای هنرجو
    const replyTeacherForm = new FormData();
    replyTeacherForm.set("messageBody", "پاسخ مدرس");
    const replyTeacher = await fetch(`${BASE}/api/tickets/${ticketId}/messages`, {
      method: "POST",
      headers: { Cookie: cookieTeacherA, Origin: BASE },
      body: replyTeacherForm,
    });
    check("پاسخ مدرس → 201", replyTeacher.status === 201, replyTeacher.status);

    let studentNotifCount = await db.notification.count({
      where: { userId: studentA1.id, href: ticketHref },
    });
    check("پیام مدرس اعلان برای هنرجو می‌سازد", studentNotifCount === 1, studentNotifCount);

    // فرستنده (مدرس) اعلان نمی‌گیرد (تعداد اعلان‌های مدرس برای همین گفتگو همچنان ۱)
    teacherNotifCount = await db.notification.count({
      where: { userId: teacherA.id, href: teacherTicketHref },
    });
    check("فرستنده (مدرس) اعلان اضافی نمی‌گیرد", teacherNotifCount === 1, teacherNotifCount);

    // پیام‌های پشت‌سرهم اعلان تکراری نمی‌سازند
    const replyTeacherForm2 = new FormData();
    replyTeacherForm2.set("messageBody", "پاسخ دوم مدرس");
    const replyTeacher2 = await fetch(`${BASE}/api/tickets/${ticketId}/messages`, {
      method: "POST",
      headers: { Cookie: cookieTeacherA, Origin: BASE },
      body: replyTeacherForm2,
    });
    check("پاسخ دوم مدرس → 201", replyTeacher2.status === 201, replyTeacher2.status);
    studentNotifCount = await db.notification.count({
      where: { userId: studentA1.id, href: ticketHref },
    });
    check("پیام‌های پشت‌سرهم اعلان تکراری نمی‌سازند", studentNotifCount === 1, studentNotifCount);

    // پیام هنرجوی دوم -> اعلان مدرس همچنان یکی می‌ماند
    const replyStudentForm2 = new FormData();
    replyStudentForm2.set("messageBody", "پیام دوم هنرجو");
    const replyStudent2 = await fetch(`${BASE}/api/tickets/${ticketId}/messages`, {
      method: "POST",
      headers: { Cookie: cookieStudentA1, Origin: BASE },
      body: replyStudentForm2,
    });
    check("پیام دوم هنرجو → 201", replyStudent2.status === 201, replyStudent2.status);
    teacherNotifCount = await db.notification.count({
      where: { userId: teacherA.id, href: teacherTicketHref },
    });
    check("پیام‌های پشت‌سرهم برای مدرس هم تکراری نمی‌سازند", teacherNotifCount === 1, teacherNotifCount);

    // خواندن گفتگو اعلان را خوانده می‌کند
    await fetch(`${BASE}/dashboard/tickets/${ticketId}`, { headers: { Cookie: cookieStudentA1 } });
    await fetch(`${BASE}/teacher/tickets/${ticketId}`, { headers: { Cookie: cookieTeacherA } });
    const studentUnread = await db.notification.count({
      where: { userId: studentA1.id, href: ticketHref, isRead: false },
    });
    const teacherUnread = await db.notification.count({
      where: { userId: teacherA.id, href: teacherTicketHref, isRead: false },
    });
    check("خواندن گفتگو اعلان هنرجو را خوانده می‌کند", studentUnread === 0, studentUnread);
    check("خواندن گفتگو اعلان مدرس را خوانده می‌کند", teacherUnread === 0, teacherUnread);
  } finally {
    // ---------- پاک‌سازی ----------
    if (createdTicketIds.length > 0) {
      await db.notification.deleteMany({
        where: { href: { in: createdTicketIds.flatMap((id) => [`/dashboard/tickets/${id}`, `/teacher/tickets/${id}`, `/admin/tickets/${id}`]) } },
      });
      await db.ticketAttachment.deleteMany({
        where: { ticketMessage: { ticketId: { in: createdTicketIds } } },
      });
      await db.ticketMessage.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
      await db.ticket.deleteMany({ where: { id: { in: createdTicketIds } } });
    }
    if (createdAssignmentIds.length > 0) {
      await db.notification.deleteMany({
        where: { href: { in: createdAssignmentIds.map((id) => `/dashboard/assignments/${id}`) } },
      });
      await db.assignmentRecipient.deleteMany({ where: { assignmentId: { in: createdAssignmentIds } } });
      await db.assignment.deleteMany({ where: { id: { in: createdAssignmentIds } } });
    }
    // پاک‌سازی teacherCourse برای کاربران تست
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
