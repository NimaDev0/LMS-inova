-- DropIndex

-- پاک‌سازی جدول قدیمی و غیرمدیریت‌شده «CourseGroup» (در دیتابیس فعلی خالی است)
DROP TABLE IF EXISTS "CourseGroup";

-- CreateTable
CREATE TABLE "CourseGroup" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "courseId" INTEGER NOT NULL,
    "letter" TEXT NOT NULL,
    "term" INTEGER,
    "code" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CourseGroup_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Assignment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "maxScore" REAL NOT NULL,
    "publishedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAt" DATETIME NOT NULL,
    "allowLate" BOOLEAN NOT NULL DEFAULT false,
    "audienceAll" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" DATETIME,
    "archivedById" INTEGER,
    "scoresExcluded" BOOLEAN NOT NULL DEFAULT false,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Assignment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assignment_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assignment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Assignment_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Assignment" ("allowLate", "archivedAt", "archivedById", "audienceAll", "courseId", "createdAt", "createdById", "description", "dueAt", "id", "isActive", "isArchived", "maxScore", "publishedAt", "scoresExcluded", "title", "updatedAt") SELECT "allowLate", "archivedAt", "archivedById", "audienceAll", "courseId", "createdAt", "createdById", "description", "dueAt", "id", "isActive", "isArchived", "maxScore", "publishedAt", "scoresExcluded", "title", "updatedAt" FROM "Assignment";
DROP TABLE "Assignment";
ALTER TABLE "new_Assignment" RENAME TO "Assignment";
CREATE INDEX "Assignment_courseId_isArchived_isActive_idx" ON "Assignment"("courseId", "isArchived", "isActive");
CREATE INDEX "Assignment_groupId_isArchived_isActive_idx" ON "Assignment"("groupId", "isArchived", "isActive");
CREATE INDEX "Assignment_courseId_publishedAt_idx" ON "Assignment"("courseId", "publishedAt");
CREATE INDEX "Assignment_groupId_publishedAt_idx" ON "Assignment"("groupId", "publishedAt");
CREATE INDEX "Assignment_dueAt_idx" ON "Assignment"("dueAt");
CREATE TABLE "new_AttendanceRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "attendanceSessionId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'UNRECORDED',
    "source" TEXT,
    "recordedAt" DATETIME,
    "recordedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AttendanceRecord_attendanceSessionId_fkey" FOREIGN KEY ("attendanceSessionId") REFERENCES "AttendanceSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendanceRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendanceRecord_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendanceRecord_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendanceRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AttendanceRecord" ("attendanceSessionId", "courseId", "createdAt", "id", "recordedAt", "recordedById", "source", "status", "studentId", "updatedAt") SELECT "attendanceSessionId", "courseId", "createdAt", "id", "recordedAt", "recordedById", "source", "status", "studentId", "updatedAt" FROM "AttendanceRecord";
DROP TABLE "AttendanceRecord";
ALTER TABLE "new_AttendanceRecord" RENAME TO "AttendanceRecord";
CREATE INDEX "AttendanceRecord_studentId_courseId_idx" ON "AttendanceRecord"("studentId", "courseId");
CREATE INDEX "AttendanceRecord_studentId_groupId_idx" ON "AttendanceRecord"("studentId", "groupId");
CREATE INDEX "AttendanceRecord_courseId_status_idx" ON "AttendanceRecord"("courseId", "status");
CREATE INDEX "AttendanceRecord_groupId_status_idx" ON "AttendanceRecord"("groupId", "status");
CREATE UNIQUE INDEX "AttendanceRecord_attendanceSessionId_studentId_key" ON "AttendanceRecord"("attendanceSessionId", "studentId");
CREATE TABLE "new_AttendanceSession" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "sessionId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "startedAt" DATETIME,
    "endedAt" DATETIME,
    "endMode" TEXT,
    "durationMinutes" INTEGER,
    "expiresAt" DATETIME,
    "startedById" INTEGER,
    "endedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AttendanceSession_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendanceSession_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendanceSession_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendanceSession_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AttendanceSession_endedById_fkey" FOREIGN KEY ("endedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AttendanceSession" ("courseId", "createdAt", "durationMinutes", "endMode", "endedAt", "endedById", "expiresAt", "id", "sessionId", "startedAt", "startedById", "status", "updatedAt") SELECT "courseId", "createdAt", "durationMinutes", "endMode", "endedAt", "endedById", "expiresAt", "id", "sessionId", "startedAt", "startedById", "status", "updatedAt" FROM "AttendanceSession";
DROP TABLE "AttendanceSession";
ALTER TABLE "new_AttendanceSession" RENAME TO "AttendanceSession";
CREATE UNIQUE INDEX "AttendanceSession_sessionId_key" ON "AttendanceSession"("sessionId");
CREATE INDEX "AttendanceSession_courseId_status_idx" ON "AttendanceSession"("courseId", "status");
CREATE INDEX "AttendanceSession_groupId_status_idx" ON "AttendanceSession"("groupId", "status");
CREATE INDEX "AttendanceSession_status_expiresAt_idx" ON "AttendanceSession"("status", "expiresAt");
CREATE TABLE "new_Competition" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "rules" TEXT NOT NULL DEFAULT '',
    "coverKey" TEXT,
    "organizerId" INTEGER,
    "organizerName" TEXT NOT NULL,
    "organizerRole" TEXT NOT NULL DEFAULT 'TEACHER',
    "audienceType" TEXT NOT NULL DEFAULT 'COURSE',
    "courseId" INTEGER,
    "groupId" INTEGER,
    "startsAt" DATETIME NOT NULL,
    "endsAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" DATETIME,
    "archivedById" INTEGER,
    "cancelReason" TEXT NOT NULL DEFAULT '',
    "publishedAt" DATETIME,
    "maxFileSizeMb" INTEGER NOT NULL DEFAULT 20,
    "allowedExtensions" TEXT NOT NULL DEFAULT 'zip,jpg,jpeg,png,webp,pdf',
    "maxScore" REAL NOT NULL DEFAULT 100,
    "gamificationEnabled" BOOLEAN NOT NULL DEFAULT false,
    "resultsAt" DATETIME,
    "endedAt" DATETIME,
    "endedById" INTEGER,
    "endedByName" TEXT NOT NULL DEFAULT '',
    "endSource" TEXT NOT NULL DEFAULT '',
    "endReason" TEXT NOT NULL DEFAULT '',
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Competition_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Competition_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Competition_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Competition_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Competition_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Competition" ("allowedExtensions", "archivedAt", "archivedById", "audienceType", "cancelReason", "courseId", "coverKey", "createdAt", "createdById", "description", "endReason", "endSource", "endedAt", "endedById", "endedByName", "endsAt", "gamificationEnabled", "id", "isActive", "isArchived", "maxFileSizeMb", "maxScore", "organizerId", "organizerName", "organizerRole", "publishedAt", "resultsAt", "rules", "startsAt", "status", "title", "updatedAt") SELECT "allowedExtensions", "archivedAt", "archivedById", "audienceType", "cancelReason", "courseId", "coverKey", "createdAt", "createdById", "description", "endReason", "endSource", "endedAt", "endedById", "endedByName", "endsAt", "gamificationEnabled", "id", "isActive", "isArchived", "maxFileSizeMb", "maxScore", "organizerId", "organizerName", "organizerRole", "publishedAt", "resultsAt", "rules", "startsAt", "status", "title", "updatedAt" FROM "Competition";
DROP TABLE "Competition";
ALTER TABLE "new_Competition" RENAME TO "Competition";
CREATE INDEX "Competition_status_startsAt_idx" ON "Competition"("status", "startsAt");
CREATE INDEX "Competition_status_endedAt_endsAt_idx" ON "Competition"("status", "endedAt", "endsAt");
CREATE INDEX "Competition_organizerId_idx" ON "Competition"("organizerId");
CREATE INDEX "Competition_courseId_idx" ON "Competition"("courseId");
CREATE INDEX "Competition_groupId_idx" ON "Competition"("groupId");
CREATE INDEX "Competition_isArchived_isActive_idx" ON "Competition"("isArchived", "isActive");
CREATE TABLE "new_CourseEnrollment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "studentId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CourseEnrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CourseEnrollment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CourseEnrollment_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CourseEnrollment" ("courseId", "createdAt", "id", "studentId") SELECT "courseId", "createdAt", "id", "studentId" FROM "CourseEnrollment";
DROP TABLE "CourseEnrollment";
ALTER TABLE "new_CourseEnrollment" RENAME TO "CourseEnrollment";
CREATE INDEX "CourseEnrollment_courseId_idx" ON "CourseEnrollment"("courseId");
CREATE INDEX "CourseEnrollment_studentId_idx" ON "CourseEnrollment"("studentId");
CREATE INDEX "CourseEnrollment_groupId_studentId_idx" ON "CourseEnrollment"("groupId", "studentId");
CREATE UNIQUE INDEX "CourseEnrollment_studentId_courseId_key" ON "CourseEnrollment"("studentId", "courseId");
CREATE TABLE "new_ScheduleSlot" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER,
    "teacherId" INTEGER NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinutes" INTEGER NOT NULL,
    "endMinutes" INTEGER NOT NULL,
    "validFrom" DATETIME NOT NULL,
    "validTo" DATETIME NOT NULL,
    "location" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ScheduleSlot_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ScheduleSlot_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ScheduleSlot_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ScheduleSlot_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ScheduleSlot" ("courseId", "createdAt", "createdById", "description", "endMinutes", "id", "isActive", "location", "startMinutes", "teacherId", "updatedAt", "validFrom", "validTo", "weekday") SELECT "courseId", "createdAt", "createdById", "description", "endMinutes", "id", "isActive", "location", "startMinutes", "teacherId", "updatedAt", "validFrom", "validTo", "weekday" FROM "ScheduleSlot";
DROP TABLE "ScheduleSlot";
ALTER TABLE "new_ScheduleSlot" RENAME TO "ScheduleSlot";
CREATE INDEX "ScheduleSlot_courseId_weekday_isActive_idx" ON "ScheduleSlot"("courseId", "weekday", "isActive");
CREATE INDEX "ScheduleSlot_groupId_weekday_isActive_idx" ON "ScheduleSlot"("groupId", "weekday", "isActive");
CREATE INDEX "ScheduleSlot_teacherId_weekday_isActive_idx" ON "ScheduleSlot"("teacherId", "weekday", "isActive");
CREATE INDEX "ScheduleSlot_isActive_validFrom_validTo_idx" ON "ScheduleSlot"("isActive", "validFrom", "validTo");
CREATE TABLE "new_ScoreHistory" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "studentId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER,
    "assignmentId" INTEGER NOT NULL,
    "previousScore" REAL,
    "newScore" REAL,
    "previousFeedback" TEXT,
    "newFeedback" TEXT,
    "action" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "evaluatorId" INTEGER,
    "evaluatorName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScoreHistory_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ScoreHistory_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ScoreHistory_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ScoreHistory_evaluatorId_fkey" FOREIGN KEY ("evaluatorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ScoreHistory" ("action", "assignmentId", "courseId", "createdAt", "evaluatorId", "evaluatorName", "id", "newFeedback", "newScore", "previousFeedback", "previousScore", "reason", "studentId") SELECT "action", "assignmentId", "courseId", "createdAt", "evaluatorId", "evaluatorName", "id", "newFeedback", "newScore", "previousFeedback", "previousScore", "reason", "studentId" FROM "ScoreHistory";
DROP TABLE "ScoreHistory";
ALTER TABLE "new_ScoreHistory" RENAME TO "ScoreHistory";
CREATE INDEX "ScoreHistory_studentId_createdAt_idx" ON "ScoreHistory"("studentId", "createdAt");
CREATE INDEX "ScoreHistory_groupId_createdAt_idx" ON "ScoreHistory"("groupId", "createdAt");
CREATE INDEX "ScoreHistory_assignmentId_idx" ON "ScoreHistory"("assignmentId");
CREATE TABLE "new_Session" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "category" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Session_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Session_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Session_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Session" ("category", "courseId", "createdAt", "createdById", "description", "id", "sortOrder", "title", "updatedAt") SELECT "category", "courseId", "createdAt", "createdById", "description", "id", "sortOrder", "title", "updatedAt" FROM "Session";
DROP TABLE "Session";
ALTER TABLE "new_Session" RENAME TO "Session";
CREATE INDEX "Session_courseId_sortOrder_idx" ON "Session"("courseId", "sortOrder");
CREATE INDEX "Session_groupId_sortOrder_idx" ON "Session"("groupId", "sortOrder");
CREATE INDEX "Session_createdById_idx" ON "Session"("createdById");
CREATE INDEX "Session_category_idx" ON "Session"("category");
CREATE TABLE "new_StudentScore" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "studentId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER,
    "assignmentId" INTEGER NOT NULL,
    "submissionId" INTEGER,
    "evaluationId" INTEGER,
    "score" REAL NOT NULL DEFAULT 0,
    "maxScore" REAL NOT NULL DEFAULT 0,
    "monthKey" TEXT NOT NULL,
    "submittedAt" DATETIME NOT NULL,
    "evaluatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StudentScore_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StudentScore_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StudentScore_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StudentScore_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StudentScore_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_StudentScore" ("assignmentId", "courseId", "createdAt", "evaluatedAt", "evaluationId", "id", "isActive", "maxScore", "monthKey", "score", "studentId", "submissionId", "submittedAt", "updatedAt") SELECT "assignmentId", "courseId", "createdAt", "evaluatedAt", "evaluationId", "id", "isActive", "maxScore", "monthKey", "score", "studentId", "submissionId", "submittedAt", "updatedAt" FROM "StudentScore";
DROP TABLE "StudentScore";
ALTER TABLE "new_StudentScore" RENAME TO "StudentScore";
CREATE UNIQUE INDEX "StudentScore_submissionId_key" ON "StudentScore"("submissionId");
CREATE UNIQUE INDEX "StudentScore_evaluationId_key" ON "StudentScore"("evaluationId");
CREATE INDEX "StudentScore_courseId_isActive_idx" ON "StudentScore"("courseId", "isActive");
CREATE INDEX "StudentScore_groupId_isActive_idx" ON "StudentScore"("groupId", "isActive");
CREATE INDEX "StudentScore_monthKey_isActive_idx" ON "StudentScore"("monthKey", "isActive");
CREATE INDEX "StudentScore_studentId_monthKey_idx" ON "StudentScore"("studentId", "monthKey");
CREATE UNIQUE INDEX "StudentScore_studentId_assignmentId_key" ON "StudentScore"("studentId", "assignmentId");
CREATE TABLE "new_TeacherCourse" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "teacherId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TeacherCourse_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TeacherCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TeacherCourse_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_TeacherCourse" ("courseId", "createdAt", "id", "teacherId") SELECT "courseId", "createdAt", "id", "teacherId" FROM "TeacherCourse";
DROP TABLE "TeacherCourse";
ALTER TABLE "new_TeacherCourse" RENAME TO "TeacherCourse";
CREATE INDEX "TeacherCourse_courseId_idx" ON "TeacherCourse"("courseId");
CREATE INDEX "TeacherCourse_groupId_idx" ON "TeacherCourse"("groupId");
CREATE INDEX "TeacherCourse_teacherId_idx" ON "TeacherCourse"("teacherId");
CREATE UNIQUE INDEX "TeacherCourse_teacherId_groupId_key" ON "TeacherCourse"("teacherId", "groupId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "CourseGroup_courseId_isActive_idx" ON "CourseGroup"("courseId", "isActive");

-- CreateIndex
CREATE INDEX "CourseGroup_courseId_letter_term_idx" ON "CourseGroup"("courseId", "letter", "term");

-- CreateIndex
CREATE UNIQUE INDEX "CourseGroup_courseId_code_key" ON "CourseGroup"("courseId", "code");


-- ===============================================================
-- Backfill: یک گروه پیش‌فرض «A» برای هر دوره و اتصال داده‌های موجود
-- هیچ ردیفی حذف نمی‌شود؛ فقط groupId خالی پر می‌گردد.
-- ===============================================================

INSERT INTO "CourseGroup" ("courseId", "letter", "term", "code", "isActive", "createdAt", "updatedAt")
SELECT c."id", 'A', NULL, 'A', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Course" c
WHERE NOT EXISTS (SELECT 1 FROM "CourseGroup" g WHERE g."courseId" = c."id");

UPDATE "Session" SET "groupId" = (SELECT g."id" FROM "CourseGroup" g WHERE g."courseId" = "Session"."courseId" ORDER BY g."id" LIMIT 1) WHERE "groupId" IS NULL;
UPDATE "CourseEnrollment" SET "groupId" = (SELECT g."id" FROM "CourseGroup" g WHERE g."courseId" = "CourseEnrollment"."courseId" ORDER BY g."id" LIMIT 1) WHERE "groupId" IS NULL;
UPDATE "Assignment" SET "groupId" = (SELECT g."id" FROM "CourseGroup" g WHERE g."courseId" = "Assignment"."courseId" ORDER BY g."id" LIMIT 1) WHERE "groupId" IS NULL;
UPDATE "StudentScore" SET "groupId" = (SELECT g."id" FROM "CourseGroup" g WHERE g."courseId" = "StudentScore"."courseId" ORDER BY g."id" LIMIT 1) WHERE "groupId" IS NULL;
UPDATE "ScoreHistory" SET "groupId" = (SELECT g."id" FROM "CourseGroup" g WHERE g."courseId" = "ScoreHistory"."courseId" ORDER BY g."id" LIMIT 1) WHERE "groupId" IS NULL;
UPDATE "AttendanceSession" SET "groupId" = (SELECT g."id" FROM "CourseGroup" g WHERE g."courseId" = "AttendanceSession"."courseId" ORDER BY g."id" LIMIT 1) WHERE "groupId" IS NULL;
UPDATE "AttendanceRecord" SET "groupId" = (SELECT g."id" FROM "CourseGroup" g WHERE g."courseId" = "AttendanceRecord"."courseId" ORDER BY g."id" LIMIT 1) WHERE "groupId" IS NULL;
UPDATE "ScheduleSlot" SET "groupId" = (SELECT g."id" FROM "CourseGroup" g WHERE g."courseId" = "ScheduleSlot"."courseId" ORDER BY g."id" LIMIT 1) WHERE "groupId" IS NULL;
UPDATE "TeacherCourse" SET "groupId" = (SELECT g."id" FROM "CourseGroup" g WHERE g."courseId" = "TeacherCourse"."courseId" ORDER BY g."id" LIMIT 1) WHERE "groupId" IS NULL;
UPDATE "Competition" SET "groupId" = (SELECT g."id" FROM "CourseGroup" g WHERE g."courseId" = "Competition"."courseId" ORDER BY g."id" LIMIT 1) WHERE "groupId" IS NULL AND "courseId" IS NOT NULL;
