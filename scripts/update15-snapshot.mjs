/**
 * Update 15 — عکس فوری داده‌ها (فقط خواندن)
 *
 * تعداد رکوردها و چکیده محتوا (md5 از ردیف‌های مرتب‌شده) را در JSON می‌نویسد
 * تا قبل/بعد از تغییرات مقایسه شود. هیچ نوشتنی در دیتابیس انجام نمی‌دهد.
 *
 * اجرا:  npx tsx scripts/update15-snapshot.mjs <out.json>
 */
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const out = process.argv[2];
if (!out) {
  console.error("usage: npx tsx scripts/update15-snapshot.mjs <out.json>");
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
counts.enrollments = await db.courseEnrollment.count();
counts.teacherCourses = await db.teacherCourse.count();
counts.tickets = await db.ticket.count();
counts.ticketMessages = await db.ticketMessage.count();
counts.ticketsByStatus = Object.fromEntries(
  (await db.ticket.groupBy({ by: ["status"], _count: { _all: true } })).map((g) => [g.status, g._count._all])
);
counts.assignments = await db.assignment.count();
counts.submissions = await db.submission.count();
counts.studentScores = await db.studentScore.count();
counts.gamificationRanks = await db.gamificationRank.count();
counts.gamificationBadges = await db.gamificationBadge.count();
counts.studentBadges = await db.studentBadge.count();
counts.attendanceSessions = await db.attendanceSession.count();
counts.attendanceRecords = await db.attendanceRecord.count();
counts.competitions = await db.competition.count();
counts.competitionJudgments = await db.competitionJudgment.count();
counts.notifications = await db.notification.count();
counts.authSessions = await db.authSession.count();
// ---------- آپدیت ۱۵: جدول‌هایی که Audit Log گیمیفیکیشن به آن‌ها دست نمی‌زند ----------
counts.auditLogs = await db.auditLog.count();
counts.appSettings = await db.appSetting.count();
counts.auditDeletionRecords = await db.appSetting.count({
  where: { key: { startsWith: "audit.deletion." } },
});

/** چکیده محتوای اصلی گیمیفیکیشن — حذف Audit Log نباید این‌ها را تغییر دهد */
const auditLogs = await db.auditLog.findMany({
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  select: { id: true, actorId: true, actorName: true, action: true, entityType: true, entityId: true, details: true, createdAt: true },
});
const badges = await db.gamificationBadge.findMany({
  orderBy: { id: "asc" },
  select: { id: true, code: true, title: true, kind: true, threshold: true, isActive: true },
});
const ranks = await db.gamificationRank.findMany({
  orderBy: { id: "asc" },
  select: { id: true, title: true, minScore: true, isActive: true },
});
const awards = await db.studentBadge.findMany({
  orderBy: { id: "asc" },
  select: { id: true, studentId: true, badgeId: true, monthKey: true, courseId: true, dedupeKey: true },
});
const scores = await db.studentScore.findMany({
  orderBy: { id: "asc" },
  select: { id: true, studentId: true, courseId: true, assignmentId: true, score: true, isActive: true, monthKey: true },
});
const competitions = await db.competition.findMany({
  orderBy: { id: "asc" },
  select: { id: true, title: true, status: true },
});

const snapshot = {
  capturedAt: new Date().toISOString(),
  counts,
  digests: {
    auditLogs: md5(JSON.stringify(auditLogs)),
    gamificationBadges: md5(JSON.stringify(badges)),
    gamificationRanks: md5(JSON.stringify(ranks)),
    studentBadges: md5(JSON.stringify(awards)),
    studentScores: md5(JSON.stringify(scores)),
    competitions: md5(JSON.stringify(competitions)),
  },
};

writeFileSync(out, JSON.stringify(snapshot, null, 2));
console.log(JSON.stringify(snapshot.counts, null, 2));
await db.$disconnect();
