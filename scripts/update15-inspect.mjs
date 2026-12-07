/**
 * Update 15 — بازرسی Audit Log و سابقه حذف (فقط خواندن)
 *
 * اجرا: DATABASE_URL="file:../../benchmark-results/update-15/work.db" npx tsx scripts/update15-inspect.mjs
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const AUDIT_DELETION_KEY_PREFIX = "audit.deletion.";

console.log("auditLogs:", await db.auditLog.count());
console.log(
  "auditLogsByEntity:",
  Object.fromEntries(
    (await db.auditLog.groupBy({ by: ["entityType"], _count: { _all: true } })).map((g) => [
      g.entityType,
      g._count._all,
    ])
  )
);
const history = await db.appSetting.findMany({
  where: { key: { startsWith: AUDIT_DELETION_KEY_PREFIX } },
  orderBy: { updatedAt: "desc" },
  take: 5,
});
console.log("deletionHistoryCount:", await db.appSetting.count({ where: { key: { startsWith: AUDIT_DELETION_KEY_PREFIX } } }));
for (const row of history) {
  console.log("history:", row.key, row.value);
}
console.log("gamificationData:", {
  studentScores: await db.studentScore.count(),
  studentBadges: await db.studentBadge.count(),
  badgeDefs: await db.gamificationBadge.count(),
  ranks: await db.gamificationRank.count(),
  competitions: await db.competition.count(),
  assignments: await db.assignment.count(),
  attendance: await db.attendanceRecord.count(),
});
await db.$disconnect();
