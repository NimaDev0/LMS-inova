-- آپدیت ۰۸ — سیستم مسابقات
-- این Migration کاملاً افزایشی است: فقط جدول‌های جدید مسابقات ساخته می‌شوند.
-- هیچ جدول، ستون یا داده‌ای حذف، بازنویسی یا تغییر نمی‌کند.

-- CreateTable
CREATE TABLE "Competition" (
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
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Competition_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Competition_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Competition_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Competition_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompetitionFile" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "competitionId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "storedName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "uploadedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CompetitionFile_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompetitionFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompetitionParticipant" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "competitionId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CompetitionParticipant_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompetitionParticipant_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompetitionSubmission" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "competitionId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "firstSubmittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSubmittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CompetitionSubmission_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompetitionSubmission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompetitionSubmissionVersion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "submissionId" INTEGER NOT NULL,
    "versionNo" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "submittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isFinal" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CompetitionSubmissionVersion_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "CompetitionSubmission" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompetitionSubmissionFile" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "versionId" INTEGER NOT NULL,
    "originalName" TEXT NOT NULL,
    "storedName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CompetitionSubmissionFile_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "CompetitionSubmissionVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompetitionJudgment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "competitionId" INTEGER NOT NULL,
    "submissionId" INTEGER NOT NULL,
    "versionId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "score" REAL NOT NULL,
    "maxScore" REAL NOT NULL,
    "feedback" TEXT NOT NULL DEFAULT '',
    "judgeId" INTEGER,
    "judgeName" TEXT NOT NULL,
    "judgedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CompetitionJudgment_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompetitionJudgment_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "CompetitionSubmission" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompetitionJudgment_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "CompetitionSubmissionVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompetitionJudgment_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompetitionScore" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "competitionId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "judgmentId" INTEGER,
    "courseId" INTEGER,
    "score" REAL NOT NULL DEFAULT 0,
    "maxScore" REAL NOT NULL DEFAULT 0,
    "monthKey" TEXT NOT NULL,
    "submittedAt" DATETIME NOT NULL,
    "judgedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CompetitionScore_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompetitionScore_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompetitionScore_judgmentId_fkey" FOREIGN KEY ("judgmentId") REFERENCES "CompetitionJudgment" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompetitionAuditLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "competitionId" INTEGER,
    "actorId" INTEGER,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL DEFAULT '',
    "action" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CompetitionAuditLog_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompetitionAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Competition_status_startsAt_idx" ON "Competition"("status", "startsAt");

-- CreateIndex
CREATE INDEX "Competition_organizerId_idx" ON "Competition"("organizerId");

-- CreateIndex
CREATE INDEX "Competition_courseId_idx" ON "Competition"("courseId");

-- CreateIndex
CREATE INDEX "Competition_isArchived_isActive_idx" ON "Competition"("isArchived", "isActive");

-- CreateIndex
CREATE INDEX "CompetitionFile_competitionId_kind_idx" ON "CompetitionFile"("competitionId", "kind");

-- CreateIndex
CREATE INDEX "CompetitionParticipant_studentId_idx" ON "CompetitionParticipant"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitionParticipant_competitionId_studentId_key" ON "CompetitionParticipant"("competitionId", "studentId");

-- CreateIndex
CREATE INDEX "CompetitionSubmission_competitionId_status_idx" ON "CompetitionSubmission"("competitionId", "status");

-- CreateIndex
CREATE INDEX "CompetitionSubmission_studentId_idx" ON "CompetitionSubmission"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitionSubmission_competitionId_studentId_key" ON "CompetitionSubmission"("competitionId", "studentId");

-- CreateIndex
CREATE INDEX "CompetitionSubmissionVersion_submissionId_submittedAt_idx" ON "CompetitionSubmissionVersion"("submissionId", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitionSubmissionVersion_submissionId_versionNo_key" ON "CompetitionSubmissionVersion"("submissionId", "versionNo");

-- CreateIndex
CREATE INDEX "CompetitionSubmissionFile_versionId_idx" ON "CompetitionSubmissionFile"("versionId");

-- CreateIndex
CREATE INDEX "CompetitionJudgment_competitionId_judgedAt_idx" ON "CompetitionJudgment"("competitionId", "judgedAt");

-- CreateIndex
CREATE INDEX "CompetitionJudgment_submissionId_judgedAt_idx" ON "CompetitionJudgment"("submissionId", "judgedAt");

-- CreateIndex
CREATE INDEX "CompetitionJudgment_studentId_idx" ON "CompetitionJudgment"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitionJudgment_id_versionId_key" ON "CompetitionJudgment"("id", "versionId");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitionScore_judgmentId_key" ON "CompetitionScore"("judgmentId");

-- CreateIndex
CREATE INDEX "CompetitionScore_studentId_isActive_idx" ON "CompetitionScore"("studentId", "isActive");

-- CreateIndex
CREATE INDEX "CompetitionScore_monthKey_isActive_idx" ON "CompetitionScore"("monthKey", "isActive");

-- CreateIndex
CREATE INDEX "CompetitionScore_courseId_isActive_idx" ON "CompetitionScore"("courseId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitionScore_competitionId_studentId_key" ON "CompetitionScore"("competitionId", "studentId");

-- CreateIndex
CREATE INDEX "CompetitionAuditLog_competitionId_createdAt_idx" ON "CompetitionAuditLog"("competitionId", "createdAt");

-- CreateIndex
CREATE INDEX "CompetitionAuditLog_createdAt_idx" ON "CompetitionAuditLog"("createdAt");
