-- آپدیت ۱۹ — دسته‌بندی جلسات و جزوه‌ها
-- افزودن دو ستون اختیاری (nullable): هیچ ردیف موجودی تغییر نمی‌کند و
-- رکوردهای فعلی به‌صورت «بدون دسته‌بندی» نمایش داده می‌شوند.

ALTER TABLE "Session" ADD COLUMN "category" TEXT;
ALTER TABLE "Material" ADD COLUMN "category" TEXT;

CREATE INDEX "Session_category_idx" ON "Session"("category");
CREATE INDEX "Material_category_idx" ON "Material"("category");
