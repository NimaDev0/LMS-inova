/**
 * Update 12 — اثر انگشت دادهٔ دیتابیس (پیش و پس از بار)
 *
 * تعداد و مجموع کلیدهای اصلی/امتیازی را می‌خواند تا مشخص شود بنچمارک فقط
 * داده‌های نوشتنی مورد انتظار (خوانده‌شدن اعلان‌ها) را تغییر داده است.
 *
 * اجرا:
 *   DATABASE_URL="file:.../benchmark.db" node scripts/benchmark/integrity.mjs --out <file.json>
 */
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { ensureDir, parseArgs } from "./lib/util.mjs";

const args = parseArgs();
const db = new PrismaClient();

async function main() {
  const [
    users,
    students,
    courses,
    enrollments,
    sessions,
    attendanceSessions,
    attendanceRecords,
    materials,
    assignments,
    submissions,
    submissionVersions,
    evaluations,
    studentScores,
    scoreHistories,
    competitionScores,
    studentBadges,
    monthlyLeaderboard,
    notifications,
    unreadNotifications,
    tickets,
    authSessions,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { role: "STUDENT" } }),
    db.course.count(),
    db.courseEnrollment.count(),
    db.session.count(),
    db.attendanceSession.count(),
    db.attendanceRecord.count(),
    db.material.count(),
    db.assignment.count(),
    db.submission.count(),
    db.submissionVersion.count(),
    db.submissionEvaluation.count(),
    db.studentScore.count(),
    db.scoreHistory.count(),
    db.competitionScore.count(),
    db.studentBadge.count(),
    db.monthlyLeaderboard.count(),
    db.notification.count(),
    db.notification.count({ where: { isRead: false } }),
    db.ticket.count(),
    db.authSession.count(),
  ]);

  const scoreSum = await db.studentScore.aggregate({ _sum: { score: true }, _count: { _all: true } });
  const competitionSum = await db.competitionScore.aggregate({
    _sum: { score: true },
    _count: { _all: true },
  });
  const badgeSum = await db.studentBadge.count();

  const snapshot = {
    capturedAt: new Date().toISOString(),
    database: process.env.DATABASE_URL ?? "",
    counts: {
      users,
      students,
      courses,
      enrollments,
      sessions,
      attendanceSessions,
      attendanceRecords,
      materials,
      assignments,
      submissions,
      submissionVersions,
      evaluations,
      studentScores,
      scoreHistories,
      competitionScores,
      studentBadges: badgeSum,
      monthlyLeaderboard,
      notifications,
      unreadNotifications,
      tickets,
      authSessions,
    },
    sums: {
      studentScore: scoreSum._sum.score ?? 0,
      studentScoreRows: scoreSum._count._all,
      competitionScore: competitionSum._sum.score ?? 0,
      competitionScoreRows: competitionSum._count._all,
    },
  };

  if (args.out) {
    ensureDir(path.dirname(path.resolve(String(args.out))));
    writeFileSync(String(args.out), JSON.stringify(snapshot, null, 2));
  }
  console.log(JSON.stringify(snapshot, null, 2));
  await db.$disconnect();
}

main().catch(async (error) => {
  console.error("[integrity] FAILED", error);
  await db.$disconnect();
  process.exit(1);
});
