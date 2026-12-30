import { db } from "@/lib/db";
import { invalidateGamificationCaches } from "@/lib/gamification";
import { POSITIVE_POINTS } from "@/lib/positive-points";

export async function grantPositive(
  teacherId: number, sessionId: number, studentId: number, requestId: string
) {
  // Check access and the deadline in the write itself, even after waiting for a SQLite lock.
  const count = await db.$transaction(async tx => {
    const [grant] = await tx.$queryRaw<{ attendanceSessionId: number }[]>`
      INSERT INTO "AttendancePositive"
        (attendanceSessionId, studentId, teacherId, courseId, groupId, requestId, monthKey, score, createdAt)
      SELECT a.id, e.studentId, t.teacherId, a.courseId, a.groupId, ${requestId},
             strftime('%Y-%m','now'), ${POSITIVE_POINTS}, clock.ms
      FROM "AttendanceSession" a
      JOIN "Session" s ON s.id = a.sessionId AND s.courseId = a.courseId AND s.groupId = a.groupId
      JOIN "Course" c ON c.id = a.courseId AND c.isActive = 1
      JOIN "CourseGroup" g ON g.id = a.groupId AND g.courseId = a.courseId AND g.isActive = 1
      JOIN "TeacherCourse" t ON t.groupId = g.id AND t.courseId = a.courseId AND t.teacherId = ${teacherId}
      JOIN "User" teacher ON teacher.id = t.teacherId AND teacher.role = 'TEACHER' AND teacher.isActive = 1
      JOIN "CourseEnrollment" e ON e.groupId = g.id AND e.courseId = a.courseId AND e.studentId = ${studentId}
      JOIN "User" student ON student.id = e.studentId AND student.role = 'STUDENT' AND student.isActive = 1
      CROSS JOIN (SELECT CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER) AS ms) clock
      WHERE a.sessionId = ${sessionId} AND a.status = 'ACTIVE' AND a.endedAt IS NULL
        AND a.startedAt <= clock.ms AND a.expiresAt > clock.ms
      ON CONFLICT(requestId) DO UPDATE SET requestId = excluded.requestId
        WHERE teacherId = excluded.teacherId AND studentId = excluded.studentId
          AND attendanceSessionId = excluded.attendanceSessionId
      RETURNING attendanceSessionId
    `;
    if (!grant) return null;
    return tx.attendancePositive.count({
      where: { attendanceSessionId: Number(grant.attendanceSessionId), studentId },
    });
  });
  if (count !== null) invalidateGamificationCaches();
  return count;
}
