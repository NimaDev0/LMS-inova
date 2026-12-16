/**
 * فهرست گروه‌های تخصیص‌یافته به مدرس، دسته‌بندی‌شده بر اساس دوره
 *
 * - فقط گروه‌هایی برمی‌گردند که تخصیص دقیق (teacherId, groupId) دارند.
 * - دو کوئری موازی/پشت‌سرهم: گروه‌ها با `_count.sessions` و یک تجمیع SQL
 *   برای شمارش جزوه‌های هر گروه (بدون N+1).
 */
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { SessionGroupRow } from "@/lib/group-sessions-types";

export interface TeacherContentCourseSection {
  courseId: number;
  courseTitle: string;
  groups: SessionGroupRow[];
}

export async function loadTeacherContentGroups(
  teacherId: number
): Promise<TeacherContentCourseSection[]> {
  if (!Number.isInteger(teacherId) || teacherId <= 0) return [];

  const groups = await db.courseGroup.findMany({
    where: { teacherCourses: { some: { teacherId } } },
    orderBy: [
      { courseId: "asc" },
      { letter: "asc" },
      { term: "asc" },
      { code: "asc" },
      { id: "asc" },
    ],
    select: {
      id: true,
      courseId: true,
      code: true,
      isActive: true,
      course: { select: { id: true, title: true } },
      _count: { select: { sessions: true } },
    },
  });

  if (groups.length === 0) return [];

  const groupIds = groups.map((group) => group.id);
  const materialCounts = await db.$queryRaw<
    { groupId: number | bigint; count: number | bigint }[]
  >`
    SELECT s."groupId" AS "groupId", COUNT(m."id") AS "count"
    FROM "Material" m
    INNER JOIN "Session" s ON s."id" = m."sessionId"
    WHERE s."groupId" IN (${Prisma.join(groupIds)})
    GROUP BY s."groupId"
  `;

  const countByGroup = new Map<number, number>();
  for (const row of materialCounts) {
    countByGroup.set(Number(row.groupId), Number(row.count));
  }

  const sectionByCourse = new Map<number, TeacherContentCourseSection>();
  for (const group of groups) {
    const row: SessionGroupRow = {
      id: group.id,
      code: group.code,
      isActive: group.isActive,
      sessionCount: group._count.sessions,
      courseId: group.courseId,
      courseTitle: group.course.title,
      materialCount: countByGroup.get(group.id) ?? 0,
    };
    let section = sectionByCourse.get(group.courseId);
    if (!section) {
      section = {
        courseId: group.courseId,
        courseTitle: group.course.title,
        groups: [],
      };
      sectionByCourse.set(group.courseId, section);
    }
    section.groups.push(row);
  }

  return [...sectionByCourse.values()].sort((a, b) =>
    a.courseTitle.localeCompare(b.courseTitle, "fa")
  );
}
