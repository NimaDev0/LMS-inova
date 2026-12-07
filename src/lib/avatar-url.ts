/**
 * آدرس کنترل‌شده تصویر پروفایل — بدون هیچ وابستگی سمت سرور
 * تا در کامپوننت‌های کلاینت هم قابل استفاده باشد.
 *
 * پارامتر v برای بی‌اعتبارکردن کش پس از تغییر تصویر است.
 */
export function avatarSrc(
  userId: number,
  avatarKey: string | null | undefined
): string | null {
  if (!avatarKey) return null;
  return `/api/avatars/${userId}?v=${encodeURIComponent(avatarKey.slice(-12))}`;
}
