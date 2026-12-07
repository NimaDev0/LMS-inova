/**
 * Update 14 — عکس فوری داده‌ها (فقط خواندن)
 *
 * تعداد رکوردها و چکیده محتوا (md5 از ردیف‌های مرتب‌شده) را در JSON می‌نویسد
 * تا قبل/بعد از تغییرات مقایسه شود. هیچ نوشتنی در دیتابیس انجام نمی‌دهد.
 *
 * اجرا:  npx tsx scripts/update14-snapshot.mjs <out.json>
 */
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const out = process.argv[2];
if (!out) {
  console.error("usage: npx tsx scripts/update14-snapshot.mjs <out.json>");
  process.exit(1);
}

const db = new PrismaClient();
const md5 = (value) => createHash("md5").update(value).digest("hex");

const counts = {};
counts.users = await db.user.count();
counts.usersByRole = Object.fromEntries(
  (await db.user.groupBy({ by: ["role"], _count: { _all: true } })).map((g) => [g.role, g._count._all])
);
counts.courses = await db.course.count();
counts.sessions = await db.session.count();
counts.materials = await db.material.count();
counts.enrollments = await db.courseEnrollment.count();
counts.teacherCourses = await db.teacherCourse.count();
counts.tickets = await db.ticket.count();
counts.ticketMessages = await db.ticketMessage.count();
counts.ticketAttachments = await db.ticketAttachment.count();
counts.ticketsByStatus = Object.fromEntries(
  (await db.ticket.groupBy({ by: ["status"], _count: { _all: true } })).map((g) => [g.status, g._count._all])
);
counts.assignments = await db.assignment.count();
counts.submissions = await db.submission.count();
counts.attendanceSessions = await db.attendanceSession.count();
counts.attendanceRecords = await db.attendanceRecord.count();
counts.competitions = await db.competition.count();
counts.competitionJudgments = await db.competitionJudgment.count();
counts.notifications = await db.notification.count();
counts.studentBadges = await db.studentBadge.count();
counts.authSessions = await db.authSession.count();

// چکیده محتوا — هر تغییر در متن پیام/تیکت یا ساختار دوره این هش را تغییر می‌دهد
const tickets = await db.ticket.findMany({
  orderBy: { id: "asc" },
  select: { id: true, studentId: true, teacherId: true, courseId: true, subject: true, status: true },
});
const messages = await db.ticketMessage.findMany({
  orderBy: { id: "asc" },
  select: { id: true, ticketId: true, senderId: true, senderRole: true, messageBody: true },
});
const courses = await db.course.findMany({
  orderBy: { id: "asc" },
  select: { id: true, title: true, description: true, isActive: true },
});

const snapshot = {
  capturedAt: new Date().toISOString(),
  databaseUrl: process.env.DATABASE_URL,
  counts,
  digests: {
    tickets: md5(JSON.stringify(tickets)),
    ticketMessages: md5(JSON.stringify(messages)),
    courses: md5(JSON.stringify(courses)),
  },
};

writeFileSync(out, JSON.stringify(snapshot, null, 2));
console.log(JSON.stringify(snapshot, null, 2));
await db.$disconnect();
