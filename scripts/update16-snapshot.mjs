/**
 * Update 16 — عکس فوری داده‌ها برای مقایسه قبل/بعد (فقط خواندن)
 *
 * اجرا:  npx tsx scripts/update16-snapshot.mjs <out.json>
 */
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const out = process.argv[2];
if (!out) {
  console.error("usage: npx tsx scripts/update16-snapshot.mjs <out.json>");
  process.exit(1);
}

const db = new PrismaClient();
const md5 = (value) => createHash("md5").update(value).digest("hex");

const counts = {};
counts.users = await db.user.count();
counts.students = await db.user.count({ where: { role: "STUDENT" } });
counts.teachers = await db.user.count({ where: { role: "TEACHER" } });
counts.admins = await db.user.count({ where: { role: "ADMIN" } });
counts.courses = await db.course.count();
counts.enrollments = await db.courseEnrollment.count();
counts.teacherCourses = await db.teacherCourse.count();
counts.assignments = await db.assignment.count();
counts.submissions = await db.submission.count();
counts.submissionVersions = await db.submissionVersion.count();
counts.submissionEvaluations = await db.submissionEvaluation.count();
counts.evaluationAttachments = await db.evaluationAttachment.count();
counts.studentScores = await db.studentScore.count();
counts.scoreHistories = await db.scoreHistory.count();
counts.attendanceSessions = await db.attendanceSession.count();
counts.attendanceRecords = await db.attendanceRecord.count();
counts.attendanceAuditLogs = await db.attendanceAuditLog.count();
counts.studentBadges = await db.studentBadge.count();
counts.competitions = await db.competition.count();
counts.notifications = await db.notification.count();
counts.auditLogs = await db.auditLog.count();
counts.appSettings = await db.appSetting.count();

const scores = await db.studentScore.findMany({
  orderBy: { id: "asc" },
  select: { id: true, studentId: true, courseId: true, assignmentId: true, score: true, maxScore: true, isActive: true },
});
const attendance = await db.attendanceRecord.findMany({
  orderBy: { id: "asc" },
  select: { id: true, studentId: true, courseId: true, status: true, recordedAt: true },
});
const evaluations = await db.submissionEvaluation.findMany({
  orderBy: { id: "asc" },
  select: { id: true, submissionId: true, score: true, maxScore: true, decision: true, feedback: true },
});

const snapshot = {
  capturedAt: new Date().toISOString(),
  counts,
  digests: {
    studentScores: md5(JSON.stringify(scores)),
    attendanceRecords: md5(JSON.stringify(attendance)),
    submissionEvaluations: md5(JSON.stringify(evaluations)),
  },
};

writeFileSync(out, JSON.stringify(snapshot, null, 2));
console.log(JSON.stringify(counts, null, 2));
await db.$disconnect();
