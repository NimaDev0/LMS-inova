"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { requireCourseManager, requireGroupManager } from "@/lib/access";
import { requireUserApi } from "@/lib/guards";
import { deleteSessionWithChoice, type SessionDeleteChoice } from "@/lib/session-delete";
import { sessionSchema, firstZodError, fdString } from "@/lib/validation";
import { normalizeContentCategory } from "@/lib/content-categories";
import { findCourseGroup } from "@/lib/course-groups";
import type { GroupSessionRow } from "@/lib/group-sessions-types";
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
): Promise<ActionState & { created?: GroupSessionRow }> {
  const courseId = Number(fdString(formData, "courseId"));
  if (!Number.isInteger(courseId) || courseId <= 0) return { error: "شناسه دوره نامعتبر است." };

  const course = await db.course.findUnique({ where: { id: courseId } });
  if (!course) return { error: "دوره موردنظر پیدا نشد." };

  // جلسه باید به یک گروه معتبر از همین دوره تعلق داشته باشد
  const groupId = Number(fdString(formData, "groupId"));
  const group = await findCourseGroup(courseId, groupId);
  if (!group) return { error: "گروه انتخاب‌شده برای این دوره معتبر نیست." };

  // ادمین یا مدرس همان گروه (نه کل دوره)
  const user = await requireGroupManager(courseId, group.id);
  if (!user) return { error: "شما اجازه مدیریت جلسات این گروه را ندارید." };

  const parsed = sessionSchema.safeParse({
    title: fdString(formData, "title"),
    description: fdString(formData, "description"),
    category: fdString(formData, "category"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const last = await db.session.findFirst({
    where: { courseId, groupId },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });

  const session = await db.session.create({
    select: { id: true, title: true, description: true, category: true, sortOrder: true, groupId: true, createdAt: true },
    data: {
      courseId,
      groupId,
      title: parsed.data.title,
      description: parsed.data.description ?? "",
      category: normalizeContentCategory(parsed.data.category),
      sortOrder: (last?.sortOrder ?? -1) + 1,
      createdById: user.id,
    },
  });

  refreshCourse(courseId);
  return {
    success: `جلسه «${parsed.data.title}» به دوره اضافه شد.`,
    created: { ...session, createdAt: session.createdAt.toISOString(), materialsCount: 0, positiveCount: 0 },
  };
}

export async function updateSessionAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه جلسه نامعتبر است." };

  const existing = await getOwnedSession(id);
  if (!existing) return { error: "جلسه موردنظر پیدا نشد." };

  if (!(await requireGroupManager(existing.courseId, existing.groupId))) {
    return { error: "شما اجازه مدیریت جلسات این گروه را ندارید." };
  }

  const parsed = sessionSchema.safeParse({
    title: fdString(formData, "title"),
    description: fdString(formData, "description"),
    category: fdString(formData, "category"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  // جلسه بین گروه‌ها جابه‌جا نمی‌شود؛ گروه جلسه ثابت می‌ماند.
  const rawGroupId = fdString(formData, "groupId");
  if (rawGroupId) {
    const requestedGroupId = Number(rawGroupId);
    if (!Number.isInteger(requestedGroupId) || requestedGroupId !== existing.groupId) {
      return { error: "جابه‌جایی جلسه بین گروه‌ها مجاز نیست." };
    }
  }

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

  const user = await requireGroupManager(current.courseId, current.groupId);
  if (!user) return { error: "شما اجازه مدیریت جلسات این گروه را ندارید." };

  const ordered = await db.session.findMany({
    where: { courseId: current.courseId, groupId: current.groupId ?? null },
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

export async function deleteSessionAction(
  id: number,
  choice?: SessionDeleteChoice
): Promise<ActionState> {
  const user = await requireUserApi();
  if (!user) return { error: "ابتدا وارد حساب کاربری شوید." };

  const result = await deleteSessionWithChoice(user, id, choice);
  if (!result.outcome) return { error: result.error ?? "حذف جلسه ناموفق بود." };
  const outcome = result.outcome;

  const storage = getStorage();
  await Promise.allSettled(outcome.fileKeys.map((key) => storage.delete(key)));

  refreshCourse(outcome.courseId);
  if (outcome.deletedPositives > 0) {
    return {
      success: `جلسه «${outcome.title}» به همراه ${outcome.deletedPositives} مثبت و امتیاز آن حذف شد.`,
    };
  }
  if (outcome.keptPositives > 0) {
    return {
      success: `جلسه «${outcome.title}» حذف شد و ${outcome.keptPositives} مثبت و امتیاز آن حفظ شد.`,
    };
  }
  return { success: `جلسه «${outcome.title}» به همراه محتوایش حذف شد.` };
}
