-- حذف جلسه نباید مثبت‌ها و امتیازهای هنرجویان را حذف کند.
-- attendanceSessionId اختیاری می‌شود و حذف AttendanceSession آن را NULL می‌کند.
-- این migration افزایشی است و همه ردیف‌ها و ایندکس‌ها را حفظ می‌کند.
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_AttendancePositive" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "attendanceSessionId" INTEGER,
    "studentId" INTEGER NOT NULL,
    "teacherId" INTEGER,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER NOT NULL,
    "requestId" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 50,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AttendancePositive_attendanceSessionId_fkey" FOREIGN KEY ("attendanceSessionId") REFERENCES "AttendanceSession" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AttendancePositive_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendancePositive_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

INSERT INTO "new_AttendancePositive" (
    "id", "attendanceSessionId", "studentId", "teacherId", "courseId", "groupId",
    "requestId", "monthKey", "score", "createdAt"
)
SELECT
    "id", "attendanceSessionId", "studentId", "teacherId", "courseId", "groupId",
    "requestId", "monthKey", "score", "createdAt"
FROM "AttendancePositive";

DROP TABLE "AttendancePositive";
ALTER TABLE "new_AttendancePositive" RENAME TO "AttendancePositive";

CREATE UNIQUE INDEX "AttendancePositive_requestId_key" ON "AttendancePositive"("requestId");
CREATE INDEX "AttendancePositive_attendanceSessionId_studentId_idx" ON "AttendancePositive"("attendanceSessionId", "studentId");
CREATE INDEX "AttendancePositive_studentId_monthKey_idx" ON "AttendancePositive"("studentId", "monthKey");
CREATE INDEX "AttendancePositive_groupId_studentId_idx" ON "AttendancePositive"("groupId", "studentId");
CREATE INDEX "AttendancePositive_courseId_studentId_idx" ON "AttendancePositive"("courseId", "studentId");
CREATE INDEX "AttendancePositive_monthKey_studentId_idx" ON "AttendancePositive"("monthKey", "studentId");

PRAGMA foreign_keys=ON;
