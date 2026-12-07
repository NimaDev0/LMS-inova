-- آپدیت ۱۰ — اطلاعیه غیرفعال‌سازی حساب هنرجو
-- این Migration کاملاً افزایشی است: فقط شش ستون اختیاری به جدول User اضافه می‌کند.
-- هیچ ستون، جدول یا داده‌ای حذف یا بازنویسی نمی‌شود و نام کاربری کاربران قبلی تغییر نمی‌کند.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "deactivationReason" TEXT;
ALTER TABLE "User" ADD COLUMN "deactivationAmount" INTEGER;
ALTER TABLE "User" ADD COLUMN "deactivationPayUrl" TEXT;
ALTER TABLE "User" ADD COLUMN "deactivationPayTitle" TEXT;
ALTER TABLE "User" ADD COLUMN "deactivatedAt" DATETIME;
ALTER TABLE "User" ADD COLUMN "deactivatedById" INTEGER;
