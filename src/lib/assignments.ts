/**
 * قواعد دسترسی و وضعیت تکالیف — کاملاً سمت سرور
 * مخفی‌سازی در رابط کاربری هرگز جای کنترل سرور را نمی‌گیرد.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";

export type AssignmentState = "UPCOMING" | "OPEN" | "CLOSED";

export interface AccessibleAssignment {
  id: number;
  courseId: number;
  isActive: boolean;
  isArchived: boolean;
  publishedAt: Date;
  dueAt: Date;
  allowLate: boolean;
  audienceAll: boolean;
}

/**
 * دسترسی مدیریت دوره/گروه: ادمین یا مدرسِ اختصاص‌یافته.
 * با دادن groupId فقط مدرس همان گروه مجاز است؛ بدون آن، تخصیص به هر گروهی از دوره کافی است.
 */
export async function canManageCourse(
  user: CurrentUser,
  courseId: number,
  groupId?: number | null
): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  if (user.role !== "TEACHER") return false;
  const assigned = await db.teacherCourse.findFirst({
    where: groupId
      ? { teacherId: user.id, courseId, groupId }
      : { teacherId: user.id, courseId },
    select: { id: true },
  });
  return Boolean(assigned);
}

/** شناسه دوره‌های مجاز مدرس (برای فیلتر گزارش‌ها و فهرست‌ها) */
export async function getManagedCourseIds(user: CurrentUser): Promise<number[]> {
  if (user.role === "ADMIN") {
    const courses = await db.course.findMany({ select: { id: true } });
    return courses.map((c) => c.id);
  }
  if (user.role !== "TEACHER") return [];
  const rows = await db.teacherCourse.findMany({
    where: { teacherId: user.id },
    select: { courseId: true },
  });
  return rows.map((r) => r.courseId);
}

export function assignmentState(
  assignment: Pick<AccessibleAssignment, "publishedAt" | "dueAt" | "isActive" | "isArchived">,
  now = new Date()
): AssignmentState {
  if (assignment.isArchived || !assignment.isActive) return "CLOSED";
  if (assignment.publishedAt.getTime() > now.getTime()) return "UPCOMING";
  if (assignment.dueAt.getTime() < now.getTime()) return "CLOSED";
  return "OPEN";
}

/**
 * امکان ارسال نسخه جدید پاسخ:
 *  - پیش از پایان مهلت: آزاد
 *  - پس از مهلت: فقط اگر allowLate باشد یا مدرس درخواست اصلاح داده باشد
 *  - پس از ارزیابی نهایی: بسته است
 */
export function canStudentSubmit(params: {
  assignment: Pick<AccessibleAssignment, "isActive" | "isArchived" | "publishedAt" | "dueAt" | "allowLate">;
  submissionStatus: string | null;
  now?: Date;
}): { allowed: boolean; isLate: boolean; reason?: string } {
  const now = params.now ?? new Date();
  const { assignment } = params;
  if (assignment.isArchived || !assignment.isActive) {
    return { allowed: false, isLate: false, reason: "این تکلیف غیرفعال شده است." };
  }
  if (assignment.publishedAt.getTime() > now.getTime()) {
    return { allowed: false, isLate: false, reason: "زمان انتشار این تکلیف فرا نرسیده است." };
  }
  if (params.submissionStatus === "EVALUATED") {
    return { allowed: false, isLate: false, reason: "این تکلیف ارزیابی نهایی شده است." };
  }
  const isLate = assignment.dueAt.getTime() < now.getTime();
  if (!isLate) return { allowed: true, isLate: false };
  if (params.submissionStatus === "NEEDS_REVISION") {
    return { allowed: true, isLate: true };
  }
  if (assignment.allowLate) return { allowed: true, isLate: true };
  return { allowed: false, isLate: true, reason: "مهلت ارسال این تکلیف به پایان رسیده است." };
}

export function STUDENT_ASSIGNMENT_WHERE(studentId: number): Prisma.AssignmentWhereInput {
  return {
    isActive: true,
    isArchived: false,
    publishedAt: { lte: new Date() },
    course: { isActive: true, enrollments: { some: { studentId } } },
    AND: [
      // تکلیف گروه‌دار فقط برای هنرجوی همان گروه دیده می‌شود
      {
        OR: [
          { groupId: null },
          { group: { enrollments: { some: { studentId } } } },
        ],
      },
      { OR: [{ audienceAll: true }, { recipients: { some: { studentId } } }] },
    ],
  };
}

export const ATTACHMENT_PUBLIC_SELECT = {
  id: true,
  originalName: true,
  fileSize: true,
  mimeType: true,
} as const;

/**
 * بارگذاری تکلیف با کنترل دسترسی کامل هنرجو (در غیر این صورت null)
 * فقط فیلدهای موردنیاز صفحه انتخاب می‌شوند (بدون storedName/filePath) و
 * پاسخ هنرجو با take: 1 خوانده می‌شود.
 */
export async function loadStudentAssignment(studentId: number, assignmentId: number) {
  return db.assignment.findFirst({
    where: { id: assignmentId, ...STUDENT_ASSIGNMENT_WHERE(studentId) },
    select: {
      id: true,
      title: true,
      description: true,
      maxScore: true,
      publishedAt: true,
      dueAt: true,
      allowLate: true,
      audienceAll: true,
      isActive: true,
      isArchived: true,
      course: { select: { id: true, title: true } },
      attachments: { orderBy: { id: "asc" }, select: ATTACHMENT_PUBLIC_SELECT },
      submissions: {
        where: { studentId },
        take: 1,
        select: {
          status: true,
          versions: {
            orderBy: { versionNo: "desc" },
            select: {
              id: true,
              versionNo: true,
              note: true,
              submittedAt: true,
              isLate: true,
              attachments: { orderBy: { id: "asc" }, select: ATTACHMENT_PUBLIC_SELECT },
            },
          },
          evaluations: {
            orderBy: { evaluatedAt: "desc" },
            select: {
              id: true,
              versionId: true,
              score: true,
              maxScore: true,
              feedback: true,
              decision: true,
              reason: true,
              evaluatorName: true,
              evaluatedAt: true,
              attachments: { orderBy: { id: "asc" }, select: ATTACHMENT_PUBLIC_SELECT },
            },
          },
          score: { select: { score: true, maxScore: true } },
        },
      },
    },
  });
}

/** بارگذاری تکلیف برای ادمین/مدرس مجاز — در غیر این صورت null */
export async function loadAssignmentForStaff(user: CurrentUser, assignmentId: number) {
  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: { select: { id: true, title: true, isActive: true } },
      createdBy: { select: { fullName: true } },
      archivedBy: { select: { fullName: true } },
      attachments: { orderBy: { id: "asc" } },
      recipients: { include: { student: { select: { id: true, fullName: true } } } },
    },
  });
  if (!assignment) return null;
  if (!(await canManageCourse(user, assignment.courseId, assignment.groupId))) return null;
  return assignment;
}

/** هنرجویان یک دوره (برای انتخاب مخاطبان اختصاصی) */
export async function getCourseStudents(courseId: number) {
  return db.user.findMany({
    where: { role: "STUDENT", enrollments: { some: { courseId } } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, isActive: true },
  });
}

/** هنرجویان چند دوره به‌همراه دوره‌شان و گروه‌های آن‌ها (برای انتخاب مخاطب در فرم تکلیف) */
export async function getCoursesWithStudents(courseIds: number[], teacherId?: number) {
  return db.course.findMany({
    where: { id: { in: courseIds } },
    orderBy: { title: "asc" },
    select: {
      id: true,
      title: true,
      groups: {
        where: teacherId ? { teacherCourses: { some: { teacherId } } } : {},
        orderBy: [{ letter: "asc" }, { term: "asc" }],
        select: { id: true, code: true, isActive: true },
      },
      enrollments: {
        select: { student: { select: { id: true, fullName: true } }, groupId: true },
      },
    },
  });
}
