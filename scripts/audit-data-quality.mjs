#!/usr/bin/env node
/**
 * آپدیت ۲۱ — گزارش کیفیت داده (فقط خواندن)
 *
 *   npm run audit:data-quality
 *
 * این اسکریپت هیچ ردیفی را حذف یا ویرایش نمی‌کند و فقط شمارش و نمونه نشان می‌دهد:
 *   ۱) Audit Logهای مسابقات با متن آزمایشی یا ارجاع به کاربر/مسابقه حذف‌شده
 *   ۲) نشست‌های منقضی‌شده (AuthSession)
 *   ۳) رکوردهای حضور UNRECORDED در جلساتی که پایان یافته‌اند
 */
import "./load-env.mjs"; // باید قبل از Prisma بارگذاری شود تا DATABASE_URL در دسترس باشد
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

/** الگوهای متن آزمایشی در توضیحات یا نام عامل رویداد */
const TEST_PATTERNS = ["تست", "آزمایشی", "test", "demo", "seed", "sample", "fake", "dummy", "نمونه", "موقت"];

function looksLikeTest(text) {
  const value = (text ?? "").toLowerCase();
  return TEST_PATTERNS.some((pattern) => value.includes(pattern.toLowerCase()));
}

async function main() {
  // ---------- ۱) Audit Log مسابقات ----------
  const logs = await db.competitionAuditLog.findMany({
    select: {
      id: true,
      competitionId: true,
      actorId: true,
      actorName: true,
      action: true,
      details: true,
      createdAt: true,
    },
    orderBy: { id: "asc" },
  });

  const competitionIds = new Set((await db.competition.findMany({ select: { id: true } })).map((c) => c.id));
  const userIds = new Set((await db.user.findMany({ select: { id: true } })).map((u) => u.id));

  const testLike = logs.filter((row) => looksLikeTest(row.details) || looksLikeTest(row.actorName));
  const deletedCompetition = logs.filter((row) => row.competitionId === null);
  const deletedActor = logs.filter((row) => row.actorId === null);
  const brokenRef = logs.filter(
    (row) =>
      (row.competitionId !== null && !competitionIds.has(row.competitionId)) ||
      (row.actorId !== null && !userIds.has(row.actorId))
  );

  console.log("=== Audit Log مسابقات ===");
  console.log(`کل رکوردها: ${logs.length}`);
  console.log(`ارجاع به مسابقه حذف‌شده (competitionId خالی): ${deletedCompetition.length}`);
  console.log(`ارجاع به کاربر حذف‌شده (actorId خالی): ${deletedActor.length}`);
  console.log(`ارجاع شکسته (شناسه ناموجود): ${brokenRef.length}`);
  console.log(`متن یا نام شبیه تست: ${testLike.length}`);
  if (logs.length > 0) {
    console.log(`بازه زمانی: ${logs[0].createdAt.toISOString()} تا ${logs.at(-1).createdAt.toISOString()}`);
  }
  for (const row of testLike.slice(0, 10)) {
    console.log(
      `  #${row.id} ${row.action} | ${row.actorName} | مسابقه: ${row.competitionId ?? "حذف‌شده"} | ${row.details.slice(0, 70)}`
    );
  }
  if (testLike.length > 10) console.log(`  ... و ${testLike.length - 10} رکورد دیگر`);

  // ---------- ۲) نشست‌های منقضی ----------
  const now = new Date();
  const expired = await db.authSession.count({ where: { expiresAt: { lt: now } } });
  const sessions = await db.authSession.count();
  console.log("\n=== نشست‌ها (AuthSession) ===");
  console.log(`کل: ${sessions} | منقضی: ${expired} | معتبر: ${sessions - expired}`);

  // ---------- ۳) حضور و غیاب ----------
  const unrecorded = await db.attendanceRecord.groupBy({
    by: ["attendanceSessionId"],
    where: { status: "UNRECORDED" },
    _count: { _all: true },
  });
  const sessionsWithUnrecorded = await db.attendanceSession.findMany({
    where: { id: { in: unrecorded.map((u) => u.attendanceSessionId) } },
    select: {
      id: true,
      sessionId: true,
      courseId: true,
      status: true,
      startedAt: true,
      endedAt: true,
      session: { select: { title: true } },
      course: { select: { title: true } },
    },
    orderBy: { id: "asc" },
  });
  const counts = new Map(unrecorded.map((u) => [u.attendanceSessionId, u._count._all]));

  console.log("\n=== حضور و غیاب ===");
  console.log(`جلسات دارای رکورد UNRECORDED: ${sessionsWithUnrecorded.length}`);
  for (const row of sessionsWithUnrecorded) {
    console.log(
      `  جلسه حضور #${row.id} (${row.course.title} / ${row.session.title}) | وضعیت: ${row.status} | پایان: ${
        row.endedAt ? row.endedAt.toISOString() : "—"
      } | UNRECORDED: ${counts.get(row.id) ?? 0}`
    );
  }
  const inClosed = sessionsWithUnrecorded.filter((row) => row.status === "COMPLETED");
  console.log(`از این تعداد، در جلسات پایان‌یافته: ${inClosed.length}`);
  console.log("\nاین گزارش فقط خواندنی است؛ هیچ رکوردی تغییر نکرد.");
}

main()
  .catch((error) => {
    console.error("خطا در گزارش کیفیت داده:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
