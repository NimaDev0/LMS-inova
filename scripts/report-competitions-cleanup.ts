/**
 * گزارش فقط-خواندنی وضعیت داده‌های مسابقات پیش از پاک‌سازی.
 * هیچ رکوردی حذف یا تغییر داده نمی‌شود.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  const counts = {
    Competition: await db.competition.count(),
    CompetitionFile: await db.competitionFile.count(),
    CompetitionParticipant: await db.competitionParticipant.count(),
    CompetitionSubmission: await db.competitionSubmission.count(),
    CompetitionSubmissionVersion: await db.competitionSubmissionVersion.count(),
    CompetitionSubmissionFile: await db.competitionSubmissionFile.count(),
    CompetitionJudgment: await db.competitionJudgment.count(),
    CompetitionScore: await db.competitionScore.count(),
    CompetitionAuditLog: await db.competitionAuditLog.count(),
  };

  console.log("=== جدول‌های اختصاصی مسابقات ===");
  for (const [name, value] of Object.entries(counts)) console.log(`${name}\t${value}`);
  console.log(
    `SUM\t${Object.values(counts).reduce((a, b) => a + b, 0)}`
  );

  const byStatus = await db.competition.groupBy({
    by: ["status"],
    _count: { _all: true },
  });
  console.log("\n=== Competition.status ===");
  for (const row of byStatus) console.log(`${row.status}\t${row._count._all}`);

  const notificationTypes = await db.notification.groupBy({
    by: ["type"],
    where: { type: { startsWith: "COMPETITION" } },
    _count: { _all: true },
  });
  const notifByDedupe = await db.notification.count({
    where: { dedupeKey: { startsWith: "notif:comp" } },
  });
  const notifByHref = await db.notification.count({
    where: { href: { startsWith: "/dashboard/competitions" } },
  });
  const notifAllCompTypes = await db.notification.count({
    where: { type: { startsWith: "COMPETITION" } },
  });
  console.log("\n=== Notification ===");
  for (const row of notificationTypes) console.log(`${row.type}\t${row._count._all}`);
  console.log(`notif type COMPETITION* total\t${notifAllCompTypes}`);
  console.log(`dedupeKey notif:comp*\t${notifByDedupe}`);
  console.log(`href /dashboard/competitions*\t${notifByHref}`);
  console.log(`Notification total\t${await db.notification.count()}`);

  const auditEntityTypes = await db.auditLog.groupBy({
    by: ["entityType"],
    _count: { _all: true },
  });
  console.log("\n=== AuditLog.entityType (عمومی) ===");
  for (const row of auditEntityTypes) console.log(`${row.entityType}\t${row._count._all}`);

  console.log("\n=== داده‌های غیرمسابقه‌ای که باید حفظ شوند ===");
  for (const [name, value] of Object.entries({
    User: await db.user.count(),
    Course: await db.course.count(),
    CourseEnrollment: await db.courseEnrollment.count(),
    TeacherCourse: await db.teacherCourse.count(),
    Assignment: await db.assignment.count(),
    Submission_edu: await db.submission.count(),
    SubmissionVersion_edu: await db.submissionVersion.count(),
    SubmissionEvaluation: await db.submissionEvaluation.count(),
    StudentScore: await db.studentScore.count(),
    ScoreHistory: await db.scoreHistory.count(),
    AttendanceSession: await db.attendanceSession.count(),
    AttendanceRecord: await db.attendanceRecord.count(),
    StudentBadge: await db.studentBadge.count(),
    GamificationBadge: await db.gamificationBadge.count(),
    GamificationRank: await db.gamificationRank.count(),
    MonthlyLeaderboard: await db.monthlyLeaderboard.count(),
    Ticket: await db.ticket.count(),
    Notification: await db.notification.count(),
  })) {
    console.log(`${name}\t${value}`);
  }

  const compScoreByActive = await db.competitionScore.groupBy({
    by: ["isActive"],
    _sum: { score: true },
    _count: { _all: true },
  });
  console.log("\n=== CompetitionScore.isActive ===");
  for (const row of compScoreByActive) {
    console.log(`${row.isActive}\t${row._count._all} rows\t sum=${row._sum.score}`);
  }

  const studentsWithCompScore = await db.competitionScore.groupBy({
    by: ["studentId"],
    _count: { _all: true },
  });
  console.log(`\nهنرجویان دارای امتیاز مسابقه\t${studentsWithCompScore.length}`);

  const integrity = await db.$queryRawUnsafe<Array<{ integrity_check: string }>>(
    "PRAGMA integrity_check"
  );
  console.log(`PRAGMA integrity_check\t${integrity[0]?.integrity_check}`);

  const fkViolations = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(
    "PRAGMA foreign_key_check"
  );
  console.log(`PRAGMA foreign_key_check rows\t${fkViolations.length}`);

  const compFiles = await db.competitionFile.findMany({ select: { filePath: true } });
  console.log(`\nفایل‌های مسابقه (روی دیسک)\t${compFiles.length}`);
  const subFiles = await db.competitionSubmissionFile.findMany({
    select: { filePath: true },
  });
  console.log(`فایل‌های پاسخ مسابقه (روی دیسک)\t${subFiles.length}`);
  console.log(`نمونه مسیر\t${compFiles[0]?.filePath ?? "—"} | ${subFiles[0]?.filePath ?? "—"}`);

  await db.$disconnect();
}

void main().catch(async (error) => {
  console.error(error);
  await db.$disconnect();
  process.exitCode = 1;
});
