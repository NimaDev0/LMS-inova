/**
 * آپدیت ۲۵ — تست‌های امنیتی جداسازی گروه‌ها
 *
 *   npx tsx scripts/test-update25-security.ts
 *
 * پیش‌نیاز: سرور روی TEST_BASE_URL (پیش‌فرض http://localhost:3100) در حال اجرا باشد
 *   (npm run dev -- -p 3100   یا   npx next start -p 3100)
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
        fullName: `تست۲۵ ${label} ${STAMP}`,
        username: `t25-${label}-${STAMP}`,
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
    const studentA1 = await makeUser("student-a1", "STUDENT");
    const studentB1 = await makeUser("student-b1", "STUDENT");

    const courseA = await db.course.create({
      data: {
        title: `دوره تست A ${STAMP}`,
        groups: { create: [{ letter: "A", term: 1, code: "A1" }] },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseA.id);
    const groupA1 = courseA.groups[0]!;

    const courseB = await db.course.create({
      data: {
        title: `دوره تست B ${STAMP}`,
        groups: { create: [{ letter: "B", term: 1, code: "B1" }] },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseB.id);
    const groupB1 = courseB.groups[0]!;

    await db.teacherCourse.createMany({
      data: [
        { teacherId: teacherA.id, courseId: courseA.id, groupId: groupA1.id },
        { teacherId: teacherA.id, courseId: courseB.id, groupId: groupB1.id },
      ],
    });
    // مدرس A فقط برای گروه A1 مسئول است؛ دسترسی گروه B1 داده نمی‌شود
    await db.teacherCourse.deleteMany({
      where: { teacherId: teacherA.id, courseId: courseB.id },
    });

    await db.courseEnrollment.createMany({
      data: [
        { studentId: studentA1.id, courseId: courseA.id, groupId: groupA1.id },
        { studentId: studentB1.id, courseId: courseB.id, groupId: groupB1.id },
      ],
    });

    const cookieAdmin = await makeToken(admin.id);
    const cookieTeacherA = await makeToken(teacherA.id);
    const cookieStudentB = await makeToken(studentB1.id);

    // ---------- (الف) خروجی Excel حضور و غیاب ----------
    const noGroup = await fetch(`${BASE}/api/attendance/export`, {
      headers: { Cookie: cookieTeacherA },
    });
    check("مدرس بدون پارامتر گروه → 400", noGroup.status === 400, noGroup.status);

    const otherGroup = await fetch(
      `${BASE}/api/attendance/export?groupId=${groupB1.id}`,
      { headers: { Cookie: cookieTeacherA } }
    );
    check(
      "مدرس A1 خروجی Excel گروه B1 را نمی‌گیرد → 403",
      otherGroup.status === 403,
      otherGroup.status
    );

    const ownGroup = await fetch(
      `${BASE}/api/attendance/export?groupId=${groupA1.id}`,
      { headers: { Cookie: cookieTeacherA } }
    );
    const ownDisposition = ownGroup.headers.get("content-disposition") ?? "";
    check(
      "مدرس A1 خروجی گروه خودش را می‌گیرد → 200",
      ownGroup.status === 200,
      ownGroup.status
    );
    check(
      "نام فایل خروجی شامل دوره - گروه و شناسه گروه است",
      ownDisposition.includes(`group-${groupA1.id}`) &&
        ownDisposition.includes(encodeURIComponent(" - A1")),
      ownDisposition
    );

    const adminExport = await fetch(
      `${BASE}/api/attendance/export?courseId=${courseB.id}&groupId=${groupB1.id}`,
      { headers: { Cookie: cookieAdmin } }
    );
    check(
      "ادمین خروجی «دوره + گروه» را می‌گیرد → 200",
      adminExport.status === 200,
      adminExport.status
    );

    // ---------- (ب) تیکت با شناسه مستقیم ----------
    const ticket = await db.ticket.create({
      data: {
        studentId: studentB1.id,
        courseId: courseB.id,
        teacherId: teacherA.id,
        subject: `تیکت تست ${STAMP}`,
        status: "OPEN",
      },
    });
    createdTicketIds.push(ticket.id);
    const message = await db.ticketMessage.create({
      data: {
        ticketId: ticket.id,
        senderId: studentB1.id,
        senderName: studentB1.fullName,
        senderRole: "STUDENT",
        messageBody: "پیام تست",
      },
    });
    const attachment = await db.ticketAttachment.create({
      data: {
        ticketMessageId: message.id,
        originalName: "test.txt",
        storedName: `test-${STAMP}.txt`,
        filePath: `uploads/tickets/test-${STAMP}.txt`,
        mimeType: "text/plain",
        fileSize: 3,
      },
    });

    const teacherTicketPage = await fetch(`${BASE}/teacher/tickets/${ticket.id}`, {
      headers: { Cookie: cookieTeacherA },
      redirect: "manual",
    });
    check(
      "مدرس A1 با id مستقیم صفحه تیکت هنرجوی B1 را نمی‌بیند → 404",
      teacherTicketPage.status === 404,
      teacherTicketPage.status
    );

    const replyForm = new FormData();
    replyForm.set("messageBody", "پاسخ غیرمجاز");
    const reply = await fetch(`${BASE}/api/tickets/${ticket.id}/messages`, {
      method: "POST",
      headers: { Cookie: cookieTeacherA, Origin: BASE },
      body: replyForm,
    });
    check(
      "مدرس A1 به تیکت هنرجوی B1 پیام نمی‌دهد → 403",
      reply.status === 403,
      reply.status
    );

    const attachmentRes = await fetch(
      `${BASE}/api/ticket-attachments/${attachment.id}`,
      { headers: { Cookie: cookieTeacherA } }
    );
    check(
      "مدرس A1 پیوست تیکت هنرجوی B1 را نمی‌گیرد → 403",
      attachmentRes.status === 403,
      attachmentRes.status
    );

    const studentOwnTicket = await fetch(`${BASE}/dashboard/tickets/${ticket.id}`, {
      headers: { Cookie: cookieStudentB },
      redirect: "manual",
    });
    check(
      "هنرجوی صاحب تیکت همچنان به تیکت خودش دسترسی دارد → 200",
      studentOwnTicket.status === 200,
      studentOwnTicket.status
    );

    // ---------- (پ) اعلان انتشار تکلیف فقط داخل گروه ----------
    const form = new FormData();
    form.set("courseId", String(courseA.id));
    form.set("groupId", String(groupA1.id));
    form.set("title", `تکلیف تست اعلان ${STAMP}`);
    form.set("description", "توضیح تست");
    form.set("maxScore", "20");
    form.set("publishedAt", new Date().toISOString().slice(0, 16));
    form.set("dueAt", new Date(Date.now() + 86400000).toISOString().slice(0, 16));
    form.set("audienceAll", "on");
    form.set("isActive", "on");
    const assignmentRes = await fetch(`${BASE}/api/assignments`, {
      method: "POST",
      headers: { Cookie: cookieTeacherA, Origin: BASE },
      body: form,
    });
    const assignmentBody = (await assignmentRes.json().catch(() => ({}))) as {
      assignmentId?: number;
      id?: number;
    };
    const assignmentId = assignmentBody.assignmentId ?? assignmentBody.id ?? 0;
    if (assignmentId) createdAssignmentIds.push(assignmentId);
    check(
      "مدرس A1 تکلیف گروه خودش را منتشر می‌کند → 201",
      assignmentRes.status === 201 && assignmentId > 0,
      { status: assignmentRes.status, body: assignmentBody }
    );

    if (assignmentId) {
      const href = `/dashboard/assignments/${assignmentId}`;
      const forA1 = await db.notification.count({
        where: { userId: studentA1.id, href },
      });
      const forB1 = await db.notification.count({
        where: { userId: studentB1.id, href },
      });
      check("اعلان تکلیف به هنرجوی همان گروه می‌رسد", forA1 === 1, forA1);
      check("اعلان مدرس A1 به هنرجوی B1 نمی‌رسد", forB1 === 0, forB1);
    }

    const crossGroupAssignment = new FormData();
    crossGroupAssignment.set("courseId", String(courseB.id));
    crossGroupAssignment.set("groupId", String(groupB1.id));
    crossGroupAssignment.set("title", `تکلیف غیرمجاز ${STAMP}`);
    crossGroupAssignment.set("description", "x");
    crossGroupAssignment.set("maxScore", "20");
    crossGroupAssignment.set("publishedAt", new Date().toISOString().slice(0, 16));
    crossGroupAssignment.set("dueAt", new Date(Date.now() + 86400000).toISOString().slice(0, 16));
    crossGroupAssignment.set("audienceAll", "on");
    crossGroupAssignment.set("isActive", "on");
    const crossRes = await fetch(`${BASE}/api/assignments`, {
      method: "POST",
      headers: { Cookie: cookieTeacherA, Origin: BASE },
      body: crossGroupAssignment,
    });
    check(
      "مدرس A1 برای گروه B1 تکلیف نمی‌سازد → 403",
      crossRes.status === 403,
      crossRes.status
    );
  } finally {
    // ---------- پاک‌سازی ----------
    if (createdAssignmentIds.length > 0) {
      await db.notification.deleteMany({
        where: { href: { in: createdAssignmentIds.map((id) => `/dashboard/assignments/${id}`) } },
      });
      await db.assignmentRecipient.deleteMany({ where: { assignmentId: { in: createdAssignmentIds } } });
      await db.assignment.deleteMany({ where: { id: { in: createdAssignmentIds } } });
    }
    if (createdTicketIds.length > 0) {
      await db.ticketAttachment.deleteMany({
        where: { ticketMessage: { ticketId: { in: createdTicketIds } } },
      });
      await db.ticketMessage.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
      await db.ticket.deleteMany({ where: { id: { in: createdTicketIds } } });
    }
    await db.teacherCourse.deleteMany({ where: { teacherId: { in: createdUserIds } } });
    await db.courseEnrollment.deleteMany({ where: { studentId: { in: createdUserIds } } });
    await db.authSession.deleteMany({ where: { id: { in: createdAuthSessionIds } } });
    await db.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
    await db.auditLog.deleteMany({ where: { actorId: { in: createdUserIds } } });
    await db.courseGroup.deleteMany({ where: { courseId: { in: createdCourseIds } } });
    await db.course.deleteMany({ where: { id: { in: createdCourseIds } } });
    await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await db.$disconnect();
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.error("موارد ناموفق:", failures);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
