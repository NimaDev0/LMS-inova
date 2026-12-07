/**
 * محدودیت تلاش ورود ناموفق (حافظه درون‌پردازشی — مناسب اجرای تک‌نمونه محلی)
 * اگر در آینده چند نمونه سرور اجرا شود، این ماژول باید به مخزن مشترک منتقل شود.
 */
const MAX_ATTEMPTS = Number(process.env.LOGIN_MAX_ATTEMPTS ?? 5) || 5;
const LOCK_MINUTES = Number(process.env.LOGIN_LOCK_MINUTES ?? 15) || 15;

const WINDOW_MS = LOCK_MINUTES * 60 * 1000;

interface AttemptRecord {
  count: number;
  windowStart: number;
  lockedUntil: number;
}

const globalForLimiter = globalThis as unknown as {
  inovaLoginAttempts?: Map<string, AttemptRecord>;
};

const attempts: Map<string, AttemptRecord> =
  globalForLimiter.inovaLoginAttempts ?? new Map();
globalForLimiter.inovaLoginAttempts = attempts;

/** ثانیه باقی‌مانده تا رفع قفل؛ صفر یعنی قفل نیست */
export function checkLock(key: string): number {
  const rec = attempts.get(key);
  if (!rec || rec.lockedUntil <= Date.now()) return 0;
  return Math.ceil((rec.lockedUntil - Date.now()) / 1000);
}

/** ثبت یک تلاش ناموفق؛ در صورت عبور از سقف، قفل می‌شود */
export function recordFailure(key: string): void {
  const now = Date.now();
  const rec = attempts.get(key);

  if (!rec || now - rec.windowStart > WINDOW_MS) {
    attempts.set(key, { count: 1, windowStart: now, lockedUntil: 0 });
    return;
  }

  rec.count += 1;
  if (rec.count >= MAX_ATTEMPTS) {
    rec.lockedUntil = now + WINDOW_MS;
    rec.count = 0;
    rec.windowStart = now;
  }
}

/** پاک‌کردن سابقه پس از ورود موفق */
export function resetAttempts(key: string): void {
  attempts.delete(key);
}

/** پاک‌سازی دوره‌ای رکوردهای کهنه (فرصت‌طلبانه) */
export function cleanupAttempts(): void {
  const now = Date.now();
  for (const [key, rec] of attempts) {
    if (rec.lockedUntil < now && now - rec.windowStart > WINDOW_MS * 2) {
      attempts.delete(key);
    }
  }
}
