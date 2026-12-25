"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { requireAdminApi, requireTeacherApi } from "@/lib/guards";
import {
  adminNotificationDeleteSchema,
  firstZodError,
  globalNotificationDeleteSchema,
  globalNotificationMarkReadSchema,
  teacherGroupBroadcastDeleteSchema,
} from "@/lib/validation";
import {
  deleteGroupBroadcastsForAdmin,
  deleteGroupBroadcastsForTeacher,
} from "@/lib/group-notifications";
import { faNumber } from "@/lib/utils";
import {
  deleteAdminNotifications,
  deleteGlobalNotifications,
  markGlobalNotificationsRead,
} from "@/lib/notification-inbox";
import type { ActionState } from "@/actions/students";

/** علامت‌گذاری یک اعلان به‌عنوان خوانده‌شده — فقط اعلان خود کاربر */
export async function markNotificationReadAction(id: number): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user || !user.isActive) return { error: "دسترسی غیرمجاز است." };

  const notification = await db.notification.findFirst({
    where: { id, userId: user.id },
    select: { id: true, isRead: true },
  });
  if (!notification) return { error: "اعلان موردنظر پیدا نشد." };
  if (!notification.isRead) {
    await db.notification.update({
      where: { id: notification.id },
      data: { isRead: true, readAt: new Date() },
    });
  }
  return { success: "اعلان خوانده شد." };
}

/** علامت‌گذاری همه اعلان‌های کاربر به‌عنوان خوانده‌شده */
export async function markAllNotificationsReadAction(): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user || !user.isActive) return { error: "دسترسی غیرمجاز است." };

  await db.notification.updateMany({
    where: { userId: user.id, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  return { success: "همه اعلان‌ها خوانده شدند." };
}

/** علامت‌گذاری همه اعلان‌ها — برای استفاده در فرم‌های سرور */
export async function markAllReadFormAction(): Promise<void> {
  await markAllNotificationsReadAction();
}

// ===============================================================
// آپدیت ۰۴ — مدیریت اعلان‌ها برای هر سه نقش (حذف فقط از صندوق شخصی)
// حذف اعلان هیچ اثری بر سوابق حضور و غیاب، Audit Log یا داده‌های اصلی ندارد.
// ===============================================================

/** حذف یک اعلان شخصی — فقط اعلان خود کاربر */
export async function deleteNotificationAction(id: number): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user || !user.isActive) return { error: "دسترسی غیرمجاز است." };

  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return { error: "شناسه اعلان نامعتبر است." };
  }

  const deleted = await db.notification.deleteMany({
    where: { id: numericId, userId: user.id },
  });
  if (deleted.count === 0) return { error: "اعلان موردنظر پیدا نشد." };

  revalidateNotificationPages();
  return { success: "اعلان حذف شد." };
}

/** حذف تمام اعلان‌های شخصی کاربر */
export async function deleteAllNotificationsAction(): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user || !user.isActive) return { error: "دسترسی غیرمجاز است." };

  await db.notification.deleteMany({ where: { userId: user.id } });
  revalidateNotificationPages();
  return { success: "همه اعلان‌های شما حذف شدند." };
}

/** نسخه فرمی (بدون خروجی) برای دکمه‌های ساده در Server Component */
export async function markNotificationReadFormAction(id: number): Promise<void> {
  await markNotificationReadAction(id);
  revalidateNotificationPages();
}

export async function deleteNotificationFormAction(id: number): Promise<void> {
  await deleteNotificationAction(id);
}

export async function deleteAllNotificationsFormAction(): Promise<void> {
  await deleteAllNotificationsAction();
}

// ===============================================================
// آپدیت ۰۷ — حذف اعلان‌های صندوق شخصی ادمین (تکی، گروهی، همه)
// فقط ADMIN و فقط روی اعلان‌های خودش؛ بدون اثر بر اعلان دیگران
// ===============================================================

export async function deleteAdminNotificationsAction(input: {
  scope: "selected" | "all" | "read" | "unread";
  ids?: number[];
}): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsed = adminNotificationDeleteSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const result = await deleteAdminNotifications(
    admin.id,
    parsed.data.scope,
    parsed.data.ids
  );
  if (result.error) return { error: result.error };

  revalidateNotificationPages();

  const label =
    parsed.data.scope === "selected"
      ? "اعلان‌های انتخاب‌شده"
      : parsed.data.scope === "read"
        ? "اعلان‌های خوانده‌شده"
        : parsed.data.scope === "unread"
          ? "اعلان‌های خوانده‌نشده"
          : "همه اعلان‌ها";
  return { success: `${label} (${result.count} مورد) حذف شد.` };
}

// ===============================================================
// آپدیت ۰۸ — مدیریت سراسری اعلان‌های تمام کاربران (فقط ADMIN)
// هر عملیات از سمت سرور مجوزسنجی می‌شود و نقش دوباره در لایه داده بررسی می‌گردد.
// ===============================================================

export async function deleteGlobalNotificationsAction(input: {
  scope: "selected" | "all" | "read" | "unread";
  ids?: number[];
}): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsed = globalNotificationDeleteSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const result = await deleteGlobalNotifications(admin.id, parsed.data);
  if (result.error) return { error: result.error };

  revalidateNotificationPages();

  const label =
    parsed.data.scope === "selected"
      ? "اعلان‌های انتخاب‌شده"
      : parsed.data.scope === "read"
        ? "اعلان‌های خوانده‌شده"
        : parsed.data.scope === "unread"
          ? "اعلان‌های خوانده‌نشده"
          : "همه اعلان‌ها";
  return { success: `${label} (${result.count} مورد) حذف شد.` };
}

export async function markGlobalNotificationsReadAction(ids: number[]): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsed = globalNotificationMarkReadSchema.safeParse({ ids });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const result = await markGlobalNotificationsRead(admin.id, parsed.data.ids);
  if (result.error) return { error: result.error };

  revalidateNotificationPages();
  return { success: `${result.count} اعلان خوانده‌شده علامت‌گذاری شد.` };
}

// ===============================================================
// اعلان‌های گروهی ارسال‌شده مدرس — حذف تکی و دسته‌جمعی
// فقط مدرس فعال و فقط رکوردهای متعلق به خودش؛ بررسی مجوز سمت سرور
// ===============================================================

export async function deleteTeacherGroupBroadcastsAction(input: {
  ids: number[];
}): Promise<{
  success?: string;
  error?: string;
  deleted?: number;
  total?: number;
  totalPages?: number;
}> {
  const teacher = await requireTeacherApi();
  if (!teacher) return { error: "دسترسی غیرمجاز است." };

  const parsed = teacherGroupBroadcastDeleteSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const result = await deleteGroupBroadcastsForTeacher(teacher.id, parsed.data.ids);
  if (!result.ok) return { error: result.error };

  revalidatePath("/teacher/notifications");
  revalidatePath("/admin/notifications");

  return {
    success:
      result.count === 1
        ? "اعلان گروهی حذف شد."
        : `${faNumber(result.count)} اعلان گروهی حذف شد.`,
    deleted: result.count,
    total: result.total,
    totalPages: result.totalPages,
  };
}

// ===============================================================
// اعلان‌های گروهی ارسال‌شده — حذف تکی و دسته‌جمعی توسط ادمین
// فقط ادمین فعال؛ بررسی مجوز سمت سرور
// ===============================================================

export async function deleteAdminGroupBroadcastsAction(input: {
  ids: number[];
}): Promise<{
  success?: string;
  error?: string;
  deleted?: number;
  total?: number;
  totalPages?: number;
}> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsed = teacherGroupBroadcastDeleteSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const result = await deleteGroupBroadcastsForAdmin(admin.id, parsed.data.ids);
  if (!result.ok) return { error: result.error };

  revalidatePath("/admin/notifications");
  revalidatePath("/teacher/notifications");

  return {
    success:
      result.count === 1
        ? "اعلان گروهی حذف شد."
        : `${faNumber(result.count)} اعلان گروهی حذف شد.`,
    deleted: result.count,
    total: result.total,
    totalPages: result.totalPages,
  };
}

function revalidateNotificationPages(): void {
  revalidatePath("/dashboard/notifications");
  revalidatePath("/teacher/notifications");
  revalidatePath("/admin/notifications");
}
