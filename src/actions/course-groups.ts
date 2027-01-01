"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/guards";
import { writeAudit } from "@/lib/audit";
import { buildGroupCode, courseGroupHasData, parseTermInput } from "@/lib/course-groups";
import { courseGroupSchema, firstZodError, fdString, GROUP_LETTERS } from "@/lib/validation";
import type { ActionState } from "@/actions/students";

function refreshCourse(courseId: number) {
  revalidatePath(`/admin/courses/${courseId}`);
  revalidatePath("/admin/courses");
  revalidatePath(`/teacher/courses/${courseId}`);
  revalidatePath("/teacher/courses");
  revalidatePath("/dashboard/courses");
  revalidatePath("/dashboard");
  revalidatePath("/admin");
}

async function parseGroupForm(formData: FormData) {
  return courseGroupSchema.safeParse({
    sessionMinutes: fdString(formData, "sessionMinutes"),
    totalSessions: formData.get("totalSessions"),
    letter: fdString(formData, "letter"),
    term: parseTermInput(formData.get("term")),
  });
}

/** ساخت گروه جدید برای یک دوره — کد در همان دوره یکتا است */
export async function createCourseGroupAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const courseId = Number(fdString(formData, "courseId"));
  if (!Number.isInteger(courseId) || courseId <= 0) return { error: "شناسه دوره نامعتبر است." };

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, title: true },
  });
  if (!course) return { error: "دوره موردنظر پیدا نشد." };

  const parsed = await parseGroupForm(formData);
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const code = buildGroupCode(parsed.data.letter, parsed.data.term);
  if (!code) return { error: "کد گروه معتبر نیست." };

  const duplicate = await db.courseGroup.findFirst({
    where: { courseId, code },
    select: { id: true },
  });
  if (duplicate) return { error: `گروه «${code}» قبلاً برای این دوره ساخته شده است.` };

  const group = await db.courseGroup.create({
    data: {
      courseId,
      ...parsed.data,
      code,
    },
  });

  await writeAudit({
    actor: admin,
    action: "COURSE_GROUP_CREATED",
    entityType: "CourseGroup",
    entityId: group.id,
    details: { course: course.title, code },
  });

  refreshCourse(courseId);
  return { success: `گروه «${code}» برای دوره «${course.title}» ساخته شد.` };
}

/** تغییر حرف/ترم گروه — کد جدید هم باید در همان دوره یکتا باشد */
export async function updateCourseGroupAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه گروه نامعتبر است." };

  const existing = await db.courseGroup.findUnique({
    where: { id },
    select: { id: true, courseId: true, code: true, course: { select: { title: true } } },
  });
  if (!existing) return { error: "گروه موردنظر پیدا نشد." };

  const parsed = await parseGroupForm(formData);
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const code = buildGroupCode(parsed.data.letter, parsed.data.term);
  if (!code) return { error: "کد گروه معتبر نیست." };

  const duplicate = await db.courseGroup.findFirst({
    where: { courseId: existing.courseId, code, id: { not: id } },
    select: { id: true },
  });
  if (duplicate) return { error: `گروه «${code}» قبلاً برای این دوره ساخته شده است.` };

  await db.courseGroup.update({
    where: { id },
    data: { ...parsed.data, code },
  });

  await writeAudit({
    actor: admin,
    action: "COURSE_GROUP_UPDATED",
    entityType: "CourseGroup",
    entityId: id,
    details: { course: existing.course.title, from: existing.code, to: code },
  });

  refreshCourse(existing.courseId);
  return { success: `گروه «${code}» به‌روزرسانی شد.` };
}

/** فعال/غیرفعال کردن گروه — داده‌های گروه دست‌نخورده می‌ماند */
export async function setCourseGroupActiveAction(
  id: number,
  isActive: boolean
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه گروه نامعتبر است." };

  const group = await db.courseGroup.findUnique({
    where: { id },
    select: { id: true, courseId: true, code: true },
  });
  if (!group) return { error: "گروه موردنظر پیدا نشد." };

  await db.courseGroup.update({ where: { id }, data: { isActive } });

  await writeAudit({
    actor: admin,
    action: isActive ? "COURSE_GROUP_ACTIVATED" : "COURSE_GROUP_DEACTIVATED",
    entityType: "CourseGroup",
    entityId: id,
    details: { code: group.code },
  });

  refreshCourse(group.courseId);
  return { success: isActive ? `گروه «${group.code}» فعال شد.` : `گروه «${group.code}» غیرفعال شد.` };
}

/**
 * حذف گروه فقط وقتی هیچ داده‌ای ندارد؛ در غیر این صورت فقط غیرفعال می‌شود.
 * این کار تضمین می‌کند حذف یک گروه به گروه‌های دیگر یا سوابق آسیب نزند.
 */
export async function deleteCourseGroupAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه گروه نامعتبر است." };

  const group = await db.courseGroup.findUnique({
    where: { id },
    select: {
      id: true,
      courseId: true,
      code: true,
      _count: {
        select: {
          enrollments: true,
          sessions: true,
          assignments: true,
          attendanceSessions: true,
          scheduleSlots: true,
          competitions: true,
          teacherCourses: true,
        },
      },
    },
  });
  if (!group) return { error: "گروه موردنظر پیدا نشد." };

  const hasData = courseGroupHasData(group._count);

  if (hasData) {
    await db.courseGroup.update({ where: { id }, data: { isActive: false } });
    refreshCourse(group.courseId);
    return {
      success: `گروه «${group.code}» داده دارد؛ حذف نشد و فقط غیرفعال شد.`,
    };
  }

  await db.courseGroup.delete({ where: { id } });
  await writeAudit({
    actor: admin,
    action: "COURSE_GROUP_DELETED",
    entityType: "CourseGroup",
    entityId: id,
    details: { code: group.code },
  });

  refreshCourse(group.courseId);
  return { success: `گروه «${group.code}» حذف شد.` };
}

/** تخصیص یا حذف یک مدرس برای یک گروه — مدرس فقط به همین گروه دسترسی می‌گیرد */
export async function setCourseGroupTeacherAction(
  groupId: number,
  teacherId: number | null
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const group = await findCourseGroupById(groupId);
  if (!group) return { error: "گروه موردنظر پیدا نشد." };

  await db.teacherCourse.deleteMany({ where: { groupId } });

  if (teacherId !== null) {
    if (!Number.isInteger(teacherId) || teacherId <= 0) {
      return { error: "شناسه مدرس نامعتبر است." };
    }
    const teacher = await db.user.findFirst({
      where: { id: teacherId, role: "TEACHER", isActive: true },
      select: { id: true, fullName: true },
    });
    if (!teacher) return { error: "مدرس انتخاب‌شده معتبر نیست." };

    await db.teacherCourse.create({
      data: { teacherId, courseId: group.courseId, groupId },
    });
  }

  refreshCourse(group.courseId);
  return { success: teacherId === null ? "مدرس گروه برداشته شد." : "مدرس گروه ذخیره شد." };
}

async function findCourseGroupById(id: number) {
  if (!Number.isInteger(id) || id <= 0) return null;
  return db.courseGroup.findUnique({
    where: { id },
    select: { id: true, courseId: true, code: true },
  });
}

/** فهرست حروف مجاز برای فرم ساخت گروه */
export async function listGroupLettersAction(): Promise<string[]> {
  return GROUP_LETTERS;
}
