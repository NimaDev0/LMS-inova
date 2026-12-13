-- آپدیت ۲۶ — افزایشی و بدون حذف داده
-- ۱) گروه امتیاز مسابقه (CompetitionScore.groupId)
-- ۲) گروه نشان رتبه اول (StudentBadge.groupId)
-- ۳) گروه اعلان گروهی (Notification.groupId)
-- ستون‌ها عمداً بدون FK اضافه می‌شوند تا migration کاملاً افزایشی و
-- بدون بازسازی جدول‌های موجود باشد (مانند User.deactivatedById).

ALTER TABLE "CompetitionScore" ADD COLUMN "groupId" INTEGER;
ALTER TABLE "StudentBadge" ADD COLUMN "groupId" INTEGER;
ALTER TABLE "Notification" ADD COLUMN "groupId" INTEGER;

-- Backfill امتیاز مسابقات:
-- ۱) اگر مسابقه به یک گروه اختصاص دارد، همان گروه
UPDATE "CompetitionScore"
SET "groupId" = (
  SELECT c."groupId" FROM "Competition" c WHERE c."id" = "CompetitionScore"."competitionId"
)
WHERE "groupId" IS NULL
  AND EXISTS (
    SELECT 1 FROM "Competition" c
    WHERE c."id" = "CompetitionScore"."competitionId" AND c."groupId" IS NOT NULL
  );

-- ۲) وگرنه گروه ثبت‌نام هنرجو در همان دوره
UPDATE "CompetitionScore"
SET "groupId" = (
  SELECT e."groupId" FROM "CourseEnrollment" e
  WHERE e."studentId" = "CompetitionScore"."studentId"
    AND e."courseId" = "CompetitionScore"."courseId"
)
WHERE "groupId" IS NULL
  AND "courseId" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "CourseEnrollment" e
    WHERE e."studentId" = "CompetitionScore"."studentId"
      AND e."courseId" = "CompetitionScore"."courseId"
      AND e."groupId" IS NOT NULL
  );

-- Indexهای رتبه‌بندی گروهی
CREATE INDEX "CompetitionScore_groupId_studentId_idx" ON "CompetitionScore"("groupId", "studentId");
CREATE INDEX "CompetitionScore_groupId_isActive_idx" ON "CompetitionScore"("groupId", "isActive");
CREATE INDEX "StudentBadge_groupId_idx" ON "StudentBadge"("groupId");
CREATE INDEX "Notification_groupId_idx" ON "Notification"("groupId");
