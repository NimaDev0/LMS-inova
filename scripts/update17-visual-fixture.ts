/**
 * آپدیت ۱۷ — ساخت داده نمایشی روی یک کپی ایزوله دیتابیس برای تست Responsive
 *
 * دیتابیس اصلی (prisma/dev.db) خوانده و کپی می‌شود؛ همه نوشتن‌ها فقط روی کپی
 * انجام می‌شود. سپس سرور توسعه با DATABASE_URL همان کپی اجرا می‌شود.
 */
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const COPY = path.resolve("storage/bench/update17-visual.db");
const PASSWORD = "VisualTest1234";

async function main() {
  await fs.mkdir(path.dirname(COPY), { recursive: true });
  await fs.copyFile(path.resolve("prisma/dev.db"), COPY);

  const db = new PrismaClient({ datasources: { db: { url: `file:${COPY}` } } });
  const passwordHash = await hashPassword(PASSWORD);

  async function upsertUser(username: string, fullName: string, role: string) {
    return db.user.upsert({
      where: { username },
      update: { passwordHash, role, isActive: true },
      create: { username, fullName, role, passwordHash },
    });
  }

  const admin = await upsertUser("qa.admin", "مدیر تست رابط", "ADMIN");
  const teacher = await upsertUser("qa.teacher", "مدرس تست رابط", "TEACHER");
  const student = await upsertUser("qa.student", "هنرجوی تست رابط", "STUDENT");

  // یک جلسه حضور واقعی با رکوردها برای صفحه‌های حضور و غیاب
  const session = await db.attendanceSession.findFirst({
    where: { records: { some: {} } },
    orderBy: { createdAt: "desc" },
  });
  if (!session) throw new Error("هیچ جلسه حضور با رکورد یافت نشد");

  const existingTeacherCourse = await db.teacherCourse.findFirst({
    where: { teacherId: teacher.id, courseId: session.courseId },
    select: { id: true },
  });
  if (!existingTeacherCourse) {
    await db.teacherCourse.create({
      data: { teacherId: teacher.id, courseId: session.courseId, groupId: session.groupId },
    });
  }
  await db.courseEnrollment.upsert({
    where: { studentId_courseId: { studentId: student.id, courseId: session.courseId } },
    update: { groupId: session.groupId },
    create: { courseId: session.courseId, studentId: student.id, groupId: session.groupId },
  });

  // چند جلسه حضور دیگر برای همان دوره تا فهرست جلسات طولانی‌تر شود
  const courseSessions = await db.session.findMany({
    where: { courseId: session.courseId },
    take: 4,
    orderBy: { sortOrder: "asc" },
  });
  for (const row of courseSessions) {
    await db.attendanceSession.upsert({
      where: { sessionId: row.id },
      update: {},
      create: {
        sessionId: row.id,
        courseId: session.courseId,
        status: "COMPLETED",
        startedAt: new Date(Date.now() - 86_400_000 * 7),
        endedAt: new Date(Date.now() - 86_400_000 * 7 + 5_400_000),
        endMode: "AUTOMATIC",
        durationMinutes: 90,
      },
    });
  }

  // ۲۵ رکورد تاریخچه تکلیف برای دیدن صفحه‌بندی واقعی (۳ صفحه)
  const assignment =
    (await db.assignment.findFirst({ where: { courseId: session.courseId } })) ??
    (await db.assignment.findFirst());
  if (assignment) {
    const existing = await db.auditLog.count({
      where: { entityType: "Assignment", entityId: assignment.id },
    });
    for (let i = existing; i < 25; i++) {
      await db.auditLog.create({
        data: {
          actorId: admin.id,
          actorName: admin.fullName,
          action: i % 3 === 0 ? "ASSIGNMENT_UPDATED" : "ASSIGNMENT_CREATED",
          entityType: "Assignment",
          entityId: assignment.id,
          details: JSON.stringify({
            title: assignment.title,
            note: `تغییر آزمایشی شماره ${i + 1}`,
          }),
          createdAt: new Date(Date.now() - i * 3_600_000),
        },
      });
    }
  }

  // یک Badge با آیکون اختصاصی (همان لوگو) برای بررسی مسیر امن آیکون
  const badge = await db.gamificationBadge.upsert({
    where: { code: "QA_CUSTOM_ICON" },
    update: {},
    create: {
      code: "QA_CUSTOM_ICON",
      title: "نشان تست آیکون",
      description: "Badge نمایشی برای بررسی آیکون اختصاصی",
      kind: "SUCCESS_COUNT",
      threshold: 1,
      iconName: "trophy",
      sortOrder: 99,
    },
  });
  const iconKey = `uploads/badges/${badge.id}/qa-icon.webp`;
  await fs.mkdir(path.dirname(path.resolve("storage", iconKey)), { recursive: true });
  await fs.copyFile(path.resolve("public/images/inova-logo.webp"), path.resolve("storage", iconKey));
  await db.gamificationBadge.update({ where: { id: badge.id }, data: { iconKey } });

  const historyCount = assignment
    ? await db.auditLog.count({
        where: { entityType: "Assignment", entityId: assignment.id },
      })
    : 0;

  console.log(
    JSON.stringify(
      {
        db: COPY,
        users: { admin: admin.username, teacher: teacher.username, student: student.username },
        courseId: session.courseId,
        attendanceSessionId: session.sessionId,
        assignmentId: assignment?.id ?? null,
        historyCount,
      },
      null,
      2
    )
  );
  await db.$disconnect();
  console.log("fixture ready");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
