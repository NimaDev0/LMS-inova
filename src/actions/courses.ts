"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { deleteCoverFiles } from "@/lib/cover-image";
import { requireAdminApi } from "@/lib/guards";
import { courseSchema, firstZodError, fdString, fdBool } from "@/lib/validation";
import type { ActionState } from "@/actions/students";

function refreshCourses() {
  revalidatePath("/admin/courses");
  revalidatePath("/admin");
  revalidatePath("/teacher");
  revalidatePath("/teacher/courses");
}

export async function createCourseAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsed = courseSchema.safeParse({
    title: fdString(formData, "title"),
    description: fdString(formData, "description"),
    isActive: fdBool(formData, "isActive"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  // هر دوره از ابتدا یک گروه پیش‌فرض «A» دارد تا همه داده‌ها groupId داشته باشند
  const course = await db.course.create({
    data: {
      ...parsed.data,
      groups: { create: { letter: "A", term: null, code: "A" } },
    },
  });

  refreshCourses();
  revalidatePath(`/admin/courses/${course.id}`);
  return { success: `دوره «${parsed.data.title}» با موفقیت ساخته شد.` };
}

export async function updateCourseAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه دوره نامعتبر است." };

  const parsed = courseSchema.safeParse({
    title: fdString(formData, "title"),
    description: fdString(formData, "description"),
    isActive: fdBool(formData, "isActive"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const course = await db.course.findUnique({ where: { id } });
  if (!course) return { error: "دوره موردنظر پیدا نشد." };

  await db.course.update({ where: { id }, data: parsed.data });

  refreshCourses();
  revalidatePath(`/admin/courses/${id}`);
  return { success: "اطلاعات دوره به‌روزرسانی شد." };
}

export async function toggleCourseActiveAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const course = await db.course.findUnique({ where: { id } });
  if (!course) return { error: "دوره موردنظر پیدا نشد." };

  await db.course.update({ where: { id }, data: { isActive: !course.isActive } });

  refreshCourses();
  revalidatePath(`/admin/courses/${id}`);
  return { success: course.isActive ? "دوره غیرفعال شد." : "دوره فعال شد." };
}

/** حذف کاور دوره از حافظه و دیتابیس */
export async function removeCourseCoverAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const course = await db.course.findUnique({ where: { id } });
  if (!course) return { error: "دوره موردنظر پیدا نشد." };

  if (course.coverImage) {
    await deleteCoverFiles(getStorage(), course.coverImage);
    await db.course.update({ where: { id }, data: { coverImage: null } });
  }

  revalidatePath(`/admin/courses/${id}`);
  revalidatePath("/admin/courses");
  revalidatePath("/teacher");
  revalidatePath("/teacher/courses");
  revalidatePath(`/teacher/courses/${id}`);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/courses");
  return { success: "تصویر کاور حذف شد." };
}

export async function deleteCourseAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const course = await db.course.findUnique({
    where: { id },
    include: { _count: { select: { sessions: true, enrollments: true } } },
  });
  if (!course) return { error: "دوره موردنظر پیدا نشد." };

  // کلید فایل‌های جلسات و کاور را قبل از حذف ردیف‌ها جمع می‌کنیم
  const materials = await db.material.findMany({
    where: { session: { courseId: id } },
    select: { filePath: true },
  });
  const fileKeys = materials
    .map((m) => m.filePath)
    .filter((k): k is string => Boolean(k));
  if (course.coverImage) fileKeys.push(course.coverImage);

  // حذف صریح و هماهنگ (بدون اتکا به Cascade سطح دیتابیس)
  await db.$transaction([
    db.material.deleteMany({ where: { session: { courseId: id } } }),
    db.session.deleteMany({ where: { courseId: id } }),
    db.courseEnrollment.deleteMany({ where: { courseId: id } }),
    db.teacherCourse.deleteMany({ where: { courseId: id } }),
    // گروه‌ها پیش از دوره حذف می‌شوند؛ فرزندان باقی‌مانده با Cascade پاک می‌شوند
    db.courseGroup.deleteMany({ where: { courseId: id } }),
    db.message.updateMany({
      where: { courseId: id },
      data: { courseId: null, sessionId: null },
    }),
    // تیکت‌های دوره حفظ می‌شوند؛ فقط ارجاع دوره تهی می‌شود (سوابق مکاتبه)
    db.ticket.updateMany({
      where: { courseId: id },
      data: { courseId: null },
    }),
    db.course.delete({ where: { id } }),
  ]);

  // پاک‌سازی فایل‌ها از فضای ذخیره‌سازی (best-effort)
  const storage = getStorage();
  await Promise.allSettled(fileKeys.map((key) => storage.delete(key)));
  if (course.coverImage) {
    // نسخه‌های بهینه‌شده کاور هم پاک‌سازی می‌شوند
    await deleteCoverFiles(storage, course.coverImage);
  }

  refreshCourses();
  revalidatePath("/admin/tickets");
  revalidatePath("/admin/messages");
  revalidatePath("/teacher");
  revalidatePath("/dashboard");
  return {
    success: `دوره «${course.title}» به همراه ${course._count.sessions} جلسه و فایل‌هایش حذف شد.`,
  };
}

/** افزودن/حذف هنرجو در دوره (از صفحه دوره) */
export async function setCourseStudentsAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const courseId = Number(fdString(formData, "courseId"));
  if (!Number.isInteger(courseId) || courseId <= 0) return { error: "شناسه دوره نامعتبر است." };

  const course = await db.course.findUnique({ where: { id: courseId } });
  if (!course) return { error: "دوره موردنظر پیدا نشد." };

  const studentIds = formData
    .getAll("studentIds")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);

  // گروه هر هنرجو از فرم؛ گروه باید متعلق به همین دوره و فعال باشد
  const groups = await db.courseGroup.findMany({
    where: { courseId, isActive: true },
    orderBy: [{ letter: "asc" }, { term: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  const allowedGroupIds = new Set(groups.map((group) => group.id));
  const defaultGroupId = groups[0]?.id ?? null;

  const validStudents = await db.user.findMany({
    where: { id: { in: studentIds }, role: "STUDENT" },
    select: { id: true },
  });

  const rows = validStudents.map((student) => {
    const raw = Number(fdString(formData, `group_${student.id}`));
    const groupId = allowedGroupIds.has(raw) ? raw : defaultGroupId;
    return groupId ? { studentId: student.id, courseId, groupId } : null;
  }).filter((row): row is { studentId: number; courseId: number; groupId: number } => row !== null);

  await db.$transaction([
    db.courseEnrollment.deleteMany({ where: { courseId } }),
    ...(rows.length > 0 ? [db.courseEnrollment.createMany({ data: rows })] : []),
  ]);

  revalidatePath(`/admin/courses/${courseId}`);
  revalidatePath("/admin/students");
  revalidatePath(`/teacher/courses/${courseId}`);
  revalidatePath("/teacher/students");
  revalidatePath("/dashboard");
  return {
    success: validStudents.length
      ? `${validStudents.length} هنرجو به این دوره تخصیص یافت.`
      : "هیچ هنرجویی به این دوره تخصیص نیافت.",
  };
}
