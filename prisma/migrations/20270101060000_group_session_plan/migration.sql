ALTER TABLE "CourseGroup" ADD COLUMN "sessionMinutes" INTEGER NOT NULL DEFAULT 90;
ALTER TABLE "CourseGroup" ADD COLUMN "totalSessions" INTEGER;
UPDATE "CourseGroup" SET "sessionMinutes" = COALESCE((
  SELECT CAST(ROUND(CAST("value" AS REAL)) AS INTEGER) FROM "AppSetting"
  WHERE "key" = 'attendance.defaultDurationMinutes'
    AND ROUND(CAST("value" AS REAL)) BETWEEN 5 AND 600
), 90);
