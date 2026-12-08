"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { requireCourseManager } from "@/lib/access";
import { sessionSchema, firstZodError, fdString } from "@/lib/validation";
import { normalizeContentCategory } from "@/lib/content-categories";
import type { ActionState } from "@/actions/students";

/**
 * مدیریت جلسات — ادمین و مدرسِ اختصاص‌یافته به دوره (کنترل سمت سرور در requireCourseManager)
 */
function refreshCourse(courseId: number) {
  revalidatePath(`/admin/courses/${courseId}`);
  revalidatePath(`/admin/courses/${courseId}/sessions`);
  revalidatePath(`/teacher/courses/${courseId}/sessions`);
  revalidatePath("/teacher/sessions");
  revalidatePath("/admin/courses");
  revalidatePath("/admin");
  revalidatePath("/teacher");
  revalidatePath("/dashboard");
}

async function getOwnedSession(sessionId: number) {
  return db.session.findUnique({
    where: { id: sessionId },
    include: { course: { select: { id: true, title: true } } },
  });
}

export async function createSessionAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const courseId = Number(fdString(formData, "courseId"));
  if (!Number.isInteger(courseId) || courseId <= 0) return { error: "شناسه دوره نامعتبر است." };

  // ادمین یا مدرس اختصاص‌یافته به این دوره
  const user = await requireCourseManager(courseId);
  if (!user) return { error: "شما اجازه مدیریت جلسات این دوره را ندارید." };

  const course = await db.course.findUnique({ where: { id: courseId } });
  if (!course) return { error: "دوره موردنظر پیدا نشد." };

  const parsed = sessionSchema.safeParse({
    title: fdString(formData, "title"),
    description: fdString(formData, "description"),
    category: fdString(formData, "category"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const last = await db.session.findFirst({
    where: { courseId },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });

  await db.session.create({
    data: {
      courseId,
      title: parsed.data.title,
      description: parsed.data.description ?? "",
      category: normalizeContentCategory(parsed.data.category),
      sortOrder: (last?.sortOrder ?? -1) + 1,
      createdById: user.id,
    },
  });

  refreshCourse(courseId);
  return { success: `جلسه «${parsed.data.title}» به دوره اضافه شد.` };
}

export async function updateSessionAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه جلسه نامعتبر است." };

  const existing = await getOwnedSession(id);
  if (!existing) return { error: "جلسه موردنظر پیدا نشد." };

  const user = await requireCourseManager(existing.courseId);
  if (!user) return { error: "شما اجازه مدیریت جلسات این دوره را ندارید." };

  const parsed = sessionSchema.safeParse({
    title: fdString(formData, "title"),
    description: fdString(formData, "description"),
    category: fdString(formData, "category"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  await db.session.update({
    where: { id },
    data: {
      title: parsed.data.title,
      description: parsed.data.description ?? "",
      category: normalizeContentCategory(parsed.data.category),
    },
  });

  refreshCourse(existing.courseId);
  revalidatePath(`/admin/courses/${existing.courseId}/sessions/${id}`);
  revalidatePath(`/teacher/courses/${existing.courseId}/sessions/${id}`);
  revalidatePath(`/dashboard/sessions/${id}`);
  return { success: "اطلاعات جلسه به‌روزرسانی شد." };
}

/** جابه‌جایی ترتیب جلسه‌ها (بالا/پایین) */
export async function moveSessionAction(
  id: number,
  direction: "up" | "down"
): Promise<ActionState> {
  const current = await getOwnedSession(id);
  if (!current) return { error: "جلسه موردنظر پیدا نشد." };

  const user = await requireCourseManager(current.courseId);
  if (!user) return { error: "شما اجازه مدیریت جلسات این دوره را ندارید." };

  const ordered = await db.session.findMany({
    where: { courseId: current.courseId },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true },
  });

  const index = ordered.findIndex((s) => s.id === id);
  const swapIndex = direction === "up" ? index - 1 : index + 1;
  if (index === -1 || swapIndex < 0 || swapIndex >= ordered.length) {
    return { error: "امکان جابه‌جایی وجود ندارد." };
  }

  const other = ordered[swapIndex]!;

  await db.$transaction([
    db.session.update({ where: { id }, data: { sortOrder: swapIndex } }),
    db.session.update({ where: { id: other.id }, data: { sortOrder: index } }),
  ]);

  refreshCourse(current.courseId);
  return { success: "ترتیب جلسه‌ها به‌روزرسانی شد." };
}

export async function deleteSessionAction(id: number): Promise<ActionState> {
  const existing = await getOwnedSession(id);
  if (!existing) return { error: "جلسه موردنظر پیدا نشد." };

  const user = await requireCourseManager(existing.courseId);
  if (!user) return { error: "شما اجازه مدیریت جلسات این دوره را ندارید." };

  const materials = await db.material.findMany({
    where: { sessionId: id },
    select: { filePath: true },
  });
  const fileKeys = materials
    .map((m) => m.filePath)
    .filter((k): k is string => Boolean(k));

  await db.$transaction([
    db.material.deleteMany({ where: { sessionId: id } }),
    db.message.updateMany({ where: { sessionId: id }, data: { sessionId: null } }),
    db.session.delete({ where: { id } }),
  ]);

  const storage = getStorage();
  await Promise.allSettled(fileKeys.map((key) => storage.delete(key)));

  refreshCourse(existing.courseId);
  return { success: `جلسه «${existing.title}» به همراه محتوایش حذف شد.` };
}
