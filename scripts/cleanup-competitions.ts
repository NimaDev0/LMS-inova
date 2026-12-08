/**
 * پاک‌سازی کامل داده مسابقات (فقط مسابقات و وابستگی‌های اختصاصی آن‌ها)
 *
 * - همه حذف‌ها در یک تراکنش انجام می‌شود؛ در صورت خطا هیچ تغییری ثبت نمی‌شود.
 * - ترتیب حذف از برگ به ریشه است تا کلید خارجی نقض نشود.
 * - داده‌های غیرمسابقه‌ای (کاربر، دوره، تکلیف، نمره، حضور، نشان، امتیاز، تیکت)
 *   اصلاً لمس نمی‌شوند؛ شمارش قبل/بعد مقایسه و چاپ می‌شود.
 * - اعلان‌ها فقط با ارتباط قطعی (`dedupeKey` با پیشوند `notif:comp`) حذف می‌شوند.
 * - `AuditLog` عمومی و ردیف‌های `CompetitionAuditLog` بدون competitionId (یتیم)
 *   دست‌نخورده می‌مانند چون به مسابقه موجود نسبت داده نمی‌شوند.
 * - پس از حذف، integrity_check و foreign_key_check بررسی می‌شود.
 * - پوشه فایل‌های هر مسابقه حذف‌شده در storage پاک می‌شود (بکاپ گرفته شده است).
 */
import { PrismaClient } from "@prisma/client";
import { rm } from "node:fs/promises";
import path from "node:path";

const db = new PrismaClient();

const NON_COMPETITION_TABLES = [
  "user",
  "course",
  "courseEnrollment",
  "teacherCourse",
  "assignment",
  "submission",
  "submissionVersion",
  "submissionEvaluation",
  "studentScore",
  "scoreHistory",
  "attendanceSession",
  "attendanceRecord",
  "studentBadge",
  "gamificationBadge",
  "gamificationRank",
  "monthlyLeaderboard",
  "ticket",
  "auditLog",
  "notification",
] as const;

async function nonCompetitionCounts() {
  const counts: Record<string, number> = {};
  for (const table of NON_COMPETITION_TABLES) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    counts[table] = await (db as any)[table].count();
  }
  return counts;
}

async function competitionCounts(competitionIds: number[]) {
  return {
    competition: await db.competition.count(),
    competitionFile: await db.competitionFile.count(),
    competitionParticipant: await db.competitionParticipant.count(),
    competitionSubmission: await db.competitionSubmission.count(),
    competitionSubmissionVersion: await db.competitionSubmissionVersion.count(),
    competitionSubmissionFile: await db.competitionSubmissionFile.count(),
    competitionJudgment: await db.competitionJudgment.count(),
    competitionScore: await db.competitionScore.count(),
    competitionAuditLog: await db.competitionAuditLog.count(),
    competitionAuditLogOrphans: await db.competitionAuditLog.count({
      where: { competitionId: null },
    }),
    competitionNotifications: await db.notification.count({
      where: { dedupeKey: { startsWith: "notif:comp" } },
    }),
    competitionIds,
  };
}

async function integrity() {
  const integrityRows = await db.$queryRawUnsafe<Array<{ integrity_check: string }>>(
    "PRAGMA integrity_check"
  );
  const fkRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(
    "PRAGMA foreign_key_check"
  );
  return {
    integrityCheck: integrityRows[0]?.integrity_check ?? "unknown",
    foreignKeyViolations: fkRows.length,
  };
}

async function main() {
  const targets = await db.competition.findMany({
    orderBy: { id: "asc" },
    select: { id: true, title: true, status: true },
  });
  const ids = targets.map((row) => row.id);

  if (ids.length === 0) {
    console.log("هیچ مسابقه‌ای برای حذف وجود ندارد.");
    return;
  }

  const before = {
    competitions: await competitionCounts(ids),
    nonCompetition: await nonCompetitionCounts(),
    db: await integrity(),
  };

  const idsFilter = { in: ids };
  const deleted: Record<string, number> = {};

  await db.$transaction(
    async (tx) => {
      deleted.competitionSubmissionFile =
        (
          await tx.competitionSubmissionFile.deleteMany({
            where: { version: { submission: { competitionId: idsFilter } } },
          })
        ).count;
      deleted.competitionSubmissionVersion =
        (
          await tx.competitionSubmissionVersion.deleteMany({
            where: { submission: { competitionId: idsFilter } },
          })
        ).count;
      deleted.competitionJudgment = (
        await tx.competitionJudgment.deleteMany({ where: { competitionId: idsFilter } })
      ).count;
      deleted.competitionScore = (
        await tx.competitionScore.deleteMany({ where: { competitionId: idsFilter } })
      ).count;
      deleted.competitionSubmission = (
        await tx.competitionSubmission.deleteMany({ where: { competitionId: idsFilter } })
      ).count;
      deleted.competitionParticipant = (
        await tx.competitionParticipant.deleteMany({ where: { competitionId: idsFilter } })
      ).count;
      deleted.competitionFile = (
        await tx.competitionFile.deleteMany({ where: { competitionId: idsFilter } })
      ).count;
      deleted.competitionAuditLog = (
        await tx.competitionAuditLog.deleteMany({ where: { competitionId: idsFilter } })
      ).count;
      // فقط اعلان‌هایی که ارتباط قطعی با مسابقات دارند
      deleted.competitionNotifications = (
        await tx.notification.deleteMany({
          where: { dedupeKey: { startsWith: "notif:comp" } },
        })
      ).count;
      deleted.competition = (
        await tx.competition.deleteMany({ where: { id: idsFilter } })
      ).count;
    },
    { timeout: 120_000 }
  );

  // پوشه فایل‌های مسابقات حذف‌شده (فقط همان شناسه‌ها؛ پوشه‌های یتیم دست‌نخورده)
  const removedDirs: string[] = [];
  const storageRoot = process.env.STORAGE_DIR ?? "./storage";
  for (const id of ids) {
    const dir = path.join(storageRoot, "uploads", "competitions", String(id));
    try {
      await rm(dir, { recursive: true, force: true });
      removedDirs.push(dir);
    } catch {
      // نبود پوشه یا محدودیت دسترسی — حذف داده دیتابیس انجام شده است
    }
  }

  const after = {
    competitions: await competitionCounts(ids),
    nonCompetition: await nonCompetitionCounts(),
    db: await integrity(),
  };

  const changedNonCompetition = NON_COMPETITION_TABLES.filter(
    (table) =>
      table !== "notification" && before.nonCompetition[table] !== after.nonCompetition[table]
  );

  console.log(
    JSON.stringify(
      {
        targets,
        deleted,
        deletedTotal: Object.values(deleted).reduce((sum, n) => sum + n, 0),
        removedDirs,
        before,
        after,
        changedNonCompetition,
        notificationsBefore: before.nonCompetition.notification,
        notificationsAfter: after.nonCompetition.notification,
      },
      null,
      2
    )
  );
}

main()
  .catch((error) => {
    console.error("CLEANUP_FAILED", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
