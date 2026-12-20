/**
 * گیرندگان مجاز پیام‌های هنرجو — سمت سرور
 *
 * قواعد:
 *  - هویت هنرجو همیشه از Session گرفته می‌شود.
 *  - مدرس مجاز فقط مدرسِ تخصیص‌یافته به «همان دوره و همان گروه» ثبت‌نام هنرجو است.
 *  - مدیریت سامانه از حساب ADMIN فعال موجود در سامانه انتخاب می‌شود (بدون حساب جدید).
 */
import { db } from "@/lib/db";
import { MANAGEMENT_RECIPIENT_LABEL } from "@/lib/validation";

export interface StudentTicketCourse {
  id: number;
  title: string;
}

export interface StudentTicketTeacher {
  id: number;
  fullName: string;
}

export interface StudentTicketRecipients {
  courses: StudentTicketCourse[];
  teachers: StudentTicketTeacher[];
  management: {
    available: boolean;
    label: string;
  };
}

export interface ManagementRecipient {
  id: number;
  fullName: string;
}

/** حساب مدیریت فعال موجود — بدون ساخت حساب تکراری */
export async function resolveManagementRecipient(): Promise<ManagementRecipient | null> {
  return db.user.findFirst({
    where: { role: "ADMIN", isActive: true },
    orderBy: { id: "asc" },
    select: { id: true, fullName: true },
  });
}

/**
 * فهرست گیرندگان مجاز هنرجو.
 * اگر courseId داده شود، فقط مدرس‌های گروه هنرجو در همان دوره برگردانده می‌شوند.
 * بدون courseId، فهرست دوره‌های فعال هنرجو و گزینه مدیریت برمی‌گردد و هیچ مدرسی افشا نمی‌شود.
 */
export async function loadStudentTicketRecipients(
  studentId: number,
  courseId?: number | null
): Promise<{ enrolled: boolean; data: StudentTicketRecipients }> {
  const enrollments = await db.courseEnrollment.findMany({
    where: {
      studentId,
      course: { isActive: true },
      ...(courseId ? { courseId } : {}),
    },
    select: {
      courseId: true,
      groupId: true,
      course: { select: { id: true, title: true } },
      group: {
        select: {
          id: true,
          teacherCourses: {
            where: { teacher: { isActive: true, role: "TEACHER" } },
            select: {
              courseId: true,
              groupId: true,
              teacher: { select: { id: true, fullName: true } },
            },
          },
        },
      },
    },
  });

  const admin = await resolveManagementRecipient();
  const management = {
    available: Boolean(admin),
    label: MANAGEMENT_RECIPIENT_LABEL,
  };

  if (courseId && enrollments.length === 0) {
    return {
      enrolled: false,
      data: { courses: [], teachers: [], management },
    };
  }

  // دوره‌های هنرجو (بدون تکرار)
  const courseMap = new Map<number, StudentTicketCourse>();
  for (const row of enrollments) {
    if (!courseMap.has(row.courseId)) {
      courseMap.set(row.courseId, { id: row.course.id, title: row.course.title });
    }
  }
  const courses = Array.from(courseMap.values());

  // مدرس‌های گروه هنرجو در دوره انتخاب‌شده (بدون تکرار و فقط تخصیص دقیق دوره + گروه)
  const teacherMap = new Map<number, StudentTicketTeacher>();
  if (courseId) {
    for (const row of enrollments) {
      if (row.courseId !== courseId) continue;
      const group = row.group;
      if (!group || !row.groupId || group.id !== row.groupId) continue;
      for (const assignment of group.teacherCourses) {
        if (assignment.courseId !== row.courseId || assignment.groupId !== group.id) continue;
        teacherMap.set(assignment.teacher.id, {
          id: assignment.teacher.id,
          fullName: assignment.teacher.fullName,
        });
      }
    }
  }
  const teachers = Array.from(teacherMap.values()).sort((a, b) =>
    a.fullName.localeCompare(b.fullName, "fa")
  );

  return {
    enrolled: true,
    data: { courses, teachers, management },
  };
}

/**
 * اعتبارسنجی گیرنده مدرس در ارسال پیام:
 *  - هنرجو در دوره فعال ثبت‌نام باشد و گروه داشته باشد.
 *  - مدرس فعال با نقش TEACHER باشد.
 *  - تخصیص دقیق (teacherId, courseId, groupId هنرجو) در TeacherCourse وجود داشته باشد.
 */
export async function verifyStudentTeacherRecipient(
  studentId: number,
  courseId: number,
  teacherId: number
): Promise<
  | { ok: true; teacher: { id: number; fullName: string }; groupId: number; courseId: number }
  | { ok: false; status: number; error: string }
> {
  const enrollment = await db.courseEnrollment.findFirst({
    where: {
      studentId,
      courseId,
      course: { isActive: true },
    },
    select: { courseId: true, groupId: true },
  });
  if (!enrollment) {
    return {
      ok: false,
      status: 403,
      error: "دوره انتخاب‌شده معتبر نیست یا به شما تخصیص نیافته است.",
    };
  }
  if (!enrollment.groupId) {
    return {
      ok: false,
      status: 403,
      error: "گروهی برای ثبت‌نام شما در این دوره مشخص نشده است.",
    };
  }

  const teacher = await db.user.findFirst({
    where: {
      id: teacherId,
      role: "TEACHER",
      isActive: true,
      teacherCourses: {
        some: { courseId: enrollment.courseId, groupId: enrollment.groupId },
      },
    },
    select: { id: true, fullName: true },
  });
  if (!teacher) {
    return {
      ok: false,
      status: 403,
      error: "مدرس انتخاب‌شده به گروه شما تخصیص نیافته است.",
    };
  }

  return {
    ok: true,
    teacher,
    groupId: enrollment.groupId,
    courseId: enrollment.courseId,
  };
}
