"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { requireCourseManager } from "@/lib/access";
import { materialMetaSchema, videoLinkSchema, firstZodError, fdString } from "@/lib/validation";
import { normalizeContentCategory } from "@/lib/content-categories";
import type { ActionState } from "@/actions/students";

/**
 * مدیریت محتوای آموزشی — ادمین و مدرسِ اختصاص‌یافته به دوره (کنترل سمت سرور)
 */
function refreshMaterialPages(sessionId: number, courseId: number) {
  revalidatePath(`/admin/courses/${courseId}/sessions/${sessionId}`);
  revalidatePath(`/admin/courses/${courseId}/sessions`);
  revalidatePath(`/admin/courses/${courseId}`);
  revalidatePath(`/teacher/courses/${courseId}/sessions/${sessionId}`);
  revalidatePath(`/teacher/courses/${courseId}/sessions`);
  revalidatePath(`/teacher/courses/${courseId}`);
  revalidatePath(`/teacher/sessions`);
  revalidatePath(`/teacher`);
  revalidatePath(`/dashboard/sessions/${sessionId}`);
  revalidatePath(`/dashboard/courses/${courseId}`);
}

/** افزودن لینک ویدیوی آموزشی به جلسه */
export async function addVideoLinkAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const sessionId = Number(fdString(formData, "sessionId"));
  if (!Number.isInteger(sessionId) || sessionId <= 0) return { error: "شناسه جلسه نامعتبر است." };

  const session = await db.session.findUnique({
    where: { id: sessionId },
    select: { id: true, courseId: true, groupId: true },
  });
  if (!session) return { error: "جلسه موردنظر پیدا نشد." };

  const user = await requireCourseManager(session.courseId, session.groupId);
  if (!user) return { error: "شما اجازه مدیریت محتوای این دوره را ندارید." };

  const parsed = videoLinkSchema.safeParse({
    title: fdString(formData, "title"),
    description: fdString(formData, "description"),
    url: fdString(formData, "url"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  await db.material.create({
    data: {
      sessionId,
      title: parsed.data.title,
      description: parsed.data.description ?? "",
      category: normalizeContentCategory(fdString(formData, "category")),
      type: "VIDEO_LINK",
      externalUrl: parsed.data.url,
      createdById: user.id,
    },
  });

  refreshMaterialPages(session.id, session.courseId);
  return { success: "لینک ویدیو ثبت شد." };
}

/** ویرایش عنوان و توضیحات محتوا */
export async function updateMaterialAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه محتوا نامعتبر است." };

  const material = await db.material.findUnique({
    where: { id },
    include: { session: { select: { id: true, courseId: true, groupId: true } } },
  });
  if (!material) return { error: "محتوای موردنظر پیدا نشد." };

  const user = await requireCourseManager(material.session.courseId, material.session.groupId);
  if (!user) return { error: "شما اجازه مدیریت محتوای این دوره را ندارید." };

  const parsed = materialMetaSchema.safeParse({
    title: fdString(formData, "title"),
    description: fdString(formData, "description"),
    category: fdString(formData, "category"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const data: {
    title: string;
    description: string;
    category: string | null;
    externalUrl?: string;
  } = {
    title: parsed.data.title,
    description: parsed.data.description ?? "",
    category: normalizeContentCategory(parsed.data.category),
  };

  // برای لینک ویدیو، امکان اصلاح نشانی هم هست
  if (material.type === "VIDEO_LINK") {
    const url = fdString(formData, "url");
    if (url) {
      const urlParsed = videoLinkSchema.shape.url.safeParse(url);
      if (!urlParsed.success) return { error: urlParsed.error.issues[0]?.message ?? "نشانی لینک معتبر نیست" };
      data.externalUrl = urlParsed.data;
    }
  }

  await db.material.update({ where: { id }, data });

  refreshMaterialPages(material.session.id, material.session.courseId);
  return { success: "اطلاعات محتوا به‌روزرسانی شد." };
}

/** حذف محتوا — ردیف دیتابیس و فایل ذخیره‌شده هماهنگ حذف می‌شوند */
export async function deleteMaterialAction(id: number): Promise<ActionState> {
  const material = await db.material.findUnique({
    where: { id },
    include: { session: { select: { id: true, courseId: true, groupId: true } } },
  });
  if (!material) return { error: "محتوای موردنظر پیدا نشد." };

  const user = await requireCourseManager(material.session.courseId, material.session.groupId);
  if (!user) return { error: "شما اجازه مدیریت محتوای این دوره را ندارید." };

  await db.material.delete({ where: { id } });
  if (material.filePath) {
    await getStorage().delete(material.filePath);
  }

  refreshMaterialPages(material.session.id, material.session.courseId);
  return { success: "محتوا حذف شد." };
}
