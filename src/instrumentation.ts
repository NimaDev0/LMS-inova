/**
 * نقطه راه‌اندازی سرور Next.js.
 * زمان‌سنج مسابقات در فرایند Node ثبت می‌شود تا پایان خودکار مسابقات
 * مستقل از بازبودن صفحه کاربر و مستقل از ساعت مرورگر انجام شود.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { ensureCompetitionScheduler } = await import("@/lib/competition-schedule");
  ensureCompetitionScheduler();
}
