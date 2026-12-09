#!/usr/bin/env node
/**
 * آپدیت ۲۱ — پاک‌سازی نشست‌های منقضی‌شده (اجرای دستی یا زمان‌بند سیستم)
 *
 *   npm run db:purge-sessions              → فقط گزارش (پیش‌فرض، هیچ داده‌ای تغییر نمی‌کند)
 *   npm run db:purge-sessions -- --apply   → حذف واقعی
 *
 * روش امن:
 *   • فقط ردیف‌هایی حذف می‌شوند که expiresAt آن‌ها گذشته است (نشست منقضی).
 *   • حذف دسته‌ای (SESSION_PURGE_BATCH، پیش‌فرض ۱۰۰۰) تا قفل SQLite کوتاه بماند.
 *   • ستون expiresAt نمایه دارد؛ حذف با یک دستور ایندکس‌محور انجام می‌شود.
 *   • نشست‌های معتبر و کاربران هیچ تغییری نمی‌کنند.
 *
 * در برنامه هم پاک‌سازی فرصت‌طلبانه (هنگام ورود و حداکثر هر ۶ ساعت) انجام می‌شود؛
 * این اسکریپت فقط برای پاک‌سازی سریع‌تر یا زمان‌بندی‌شده است.
 */
import "./load-env.mjs"; // باید قبل از Prisma بارگذاری شود تا DATABASE_URL در دسترس باشد
import { PrismaClient } from "@prisma/client";

const apply = process.argv.includes("--apply");
const batchSize = Math.max(1, Number(process.env.SESSION_PURGE_BATCH ?? 1000) || 1000);
const db = new PrismaClient();

async function main() {
  const now = new Date();
  const expired = await db.authSession.count({ where: { expiresAt: { lt: now } } });
  const total = await db.authSession.count();
  console.log(`نشست‌های کل: ${total}`);
  console.log(`نشست‌های منقضی: ${expired}`);

  if (!apply) {
    console.log("\nحالت گزارش (بدون تغییر). برای حذف: npm run db:purge-sessions -- --apply");
    return;
  }

  let deleted = 0;
  for (;;) {
    const rows = await db.authSession.findMany({
      where: { expiresAt: { lt: now } },
      select: { id: true },
      take: batchSize,
    });
    if (rows.length === 0) break;
    const result = await db.authSession.deleteMany({
      where: { id: { in: rows.map((row) => row.id) } },
    });
    deleted += result.count;
    console.log(`حذف دسته‌ای: ${result.count} (جمع: ${deleted})`);
    if (rows.length < batchSize) break;
  }

  const left = await db.authSession.count();
  console.log(`\nحذف‌شده: ${deleted}`);
  console.log(`باقی‌مانده: ${left}`);
}

main()
  .catch((error) => {
    console.error("خطا در پاک‌سازی نشست‌ها:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
