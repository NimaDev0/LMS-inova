-- AlterTable: پایان واقعی مسابقه (خودکار یا دستی) — افزایشی و بدون حذف داده
ALTER TABLE "Competition" ADD COLUMN "endedAt" DATETIME;
ALTER TABLE "Competition" ADD COLUMN "endedById" INTEGER;
ALTER TABLE "Competition" ADD COLUMN "endedByName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Competition" ADD COLUMN "endSource" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Competition" ADD COLUMN "endReason" TEXT NOT NULL DEFAULT '';

-- CreateIndex: پیمایش مسابقات منقضی‌شده بدون اسکن کل جدول
CREATE INDEX "Competition_status_endedAt_endsAt_idx" ON "Competition"("status", "endedAt", "endsAt");
