-- آپدیت ۱۷ — آیکون اختصاصی Badge
-- تغییر کاملاً افزایشی: دو ستون اختیاری (nullable). هیچ جدول/ستون/داده‌ای حذف
-- یا بازنویسی نمی‌شود و Badgeهای قدیمی بدون آیکون با آیکون پیش‌فرض نمایش
-- داده می‌شوند.

ALTER TABLE "GamificationBadge" ADD COLUMN "iconName" TEXT;
ALTER TABLE "GamificationBadge" ADD COLUMN "iconKey" TEXT;
