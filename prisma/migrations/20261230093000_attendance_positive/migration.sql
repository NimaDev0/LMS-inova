-- CreateTable
CREATE TABLE "AttendancePositive" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "attendanceSessionId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "teacherId" INTEGER,
    "courseId" INTEGER NOT NULL,
    "groupId" INTEGER NOT NULL,
    "requestId" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 50,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AttendancePositive_attendanceSessionId_fkey" FOREIGN KEY ("attendanceSessionId") REFERENCES "AttendanceSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendancePositive_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendancePositive_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "AttendancePositive_requestId_key" ON "AttendancePositive"("requestId");

-- CreateIndex
CREATE INDEX "AttendancePositive_attendanceSessionId_studentId_idx" ON "AttendancePositive"("attendanceSessionId", "studentId");

-- CreateIndex
CREATE INDEX "AttendancePositive_studentId_monthKey_idx" ON "AttendancePositive"("studentId", "monthKey");

-- CreateIndex
CREATE INDEX "AttendancePositive_groupId_studentId_idx" ON "AttendancePositive"("groupId", "studentId");

-- CreateIndex
CREATE INDEX "AttendancePositive_courseId_studentId_idx" ON "AttendancePositive"("courseId", "studentId");

-- CreateIndex
CREATE INDEX "AttendancePositive_monthKey_studentId_idx" ON "AttendancePositive"("monthKey", "studentId");
