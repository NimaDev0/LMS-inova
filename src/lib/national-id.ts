import { db } from "@/lib/db";

export const DUPLICATE_NATIONAL_ID_MESSAGE = "این کد ملی قبلاً در سامانه ثبت شده است.";

/**
 * بررسی سمت سرور برای تکراری نبودن کد ملی در کل سامانه (هنرجو و مدرس).
 * هنگام ویرایش، شناسه خود کاربر مستثنی می‌شود تا مقدار فعلی‌اش تعارض محسوب نشود.
 * مقدار NULL/خالی همیشه مجاز است.
 */
export async function isNationalIdTaken(
  nationalId: string | null,
  excludeUserId?: number
): Promise<boolean> {
  if (!nationalId) return false;

  const conflict = await db.user.findFirst({
    where: {
      nationalId,
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
    select: { id: true },
  });

  return conflict !== null;
}

function uniqueViolationTargets(error: unknown): string[] | null {
  if (typeof error !== "object" || error === null) return null;
  const candidate = error as { code?: unknown; meta?: { target?: unknown } };
  if (candidate.code !== "P2002") return null;

  const target = candidate.meta?.target;
  if (Array.isArray(target)) return target.map(String);
  if (typeof target === "string") return [target];
  return [];
}

/** خطای یکتایی کد ملی از سمت دیتابیس (برای درخواست‌های هم‌زمان که بررسی پیشین کافی نیست) */
export function isNationalIdUniqueViolation(error: unknown): boolean {
  const targets = uniqueViolationTargets(error);
  return targets !== null && targets.includes("nationalId");
}

/** هر خطای نقض یکتایی Prisma */
export function isUniqueViolation(error: unknown): boolean {
  return uniqueViolationTargets(error) !== null;
}