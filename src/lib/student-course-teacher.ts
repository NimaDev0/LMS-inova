/**
 * مدرس مسئول گروه هنرجو در یک دوره — انتخاب قطعی سمت سرور
 *
 * قواعد:
 *  - فقط تخصیص دقیق «همان دوره + همان گروه ثبت‌نام هنرجو» معتبر است.
 *  - حساب مدرس باید فعال و نقش آن TEACHER باشد (فیلتر در Query).
 *  - مدل TeacherCourse فیلد «مدرس اصلی» ندارد؛ پس قدیمی‌ترین تخصیص گروه
 *    (createdAt صعودی و سپس id صعودی) به‌عنوان مدرس مسئول انتخاب می‌شود.
 *    این ترتیب پایدار و مستقل از ترتیب بازگشتی Query است.
 *  - خروجی فقط یک نام (یا null) است؛ فهرست مدرسان هرگز برنمی‌گردد.
 */
import type { Prisma } from "@prisma/client";

export interface GroupTeacherAssignment {
  id: number;
  courseId: number;
  groupId: number | null;
  createdAt: Date;
  teacher: { id: number; fullName: string };
}

export interface EnrollmentGroupWithTeachers {
  id: number;
  teacherCourses: GroupTeacherAssignment[];
}

/** انتخاب گروه به‌همراه تخصیص‌های مدرس واجد شرایط (فعال با نقش TEACHER) */
export const groupTeacherAssignmentsSelect = {
  id: true,
  teacherCourses: {
    where: { teacher: { isActive: true, role: "TEACHER" } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      courseId: true,
      groupId: true,
      createdAt: true,
      teacher: { select: { id: true, fullName: true } },
    },
  },
} satisfies Prisma.CourseGroupSelect;

/** نام مدرس مسئول گروه هنرجو در همین دوره، یا null اگر مدرسی نباشد */
export function selectPrimaryGroupTeacher(input: {
  courseId: number;
  groupId: number | null;
  group: EnrollmentGroupWithTeachers | null;
}): string | null {
  const { courseId, groupId, group } = input;
  if (!groupId || !group || group.id !== groupId) return null;

  const eligible = group.teacherCourses.filter(
    (row) =>
      row.courseId === courseId &&
      row.groupId === groupId &&
      Boolean(row.teacher?.fullName)
  );
  if (eligible.length === 0) return null;

  const primary = [...eligible].sort((a, b) => {
    const byCreatedAt = a.createdAt.getTime() - b.createdAt.getTime();
    return byCreatedAt !== 0 ? byCreatedAt : a.id - b.id;
  })[0]!;
  return primary.teacher.fullName;
}
