/**
 * آپدیت ۰۷ — حذف اعلان‌های صندوق شخصی ادمین
 *
 * فقط کاربر با نقش ADMIN می‌تواند اعلان‌های صندوق شخصی خودش را حذف کند.
 * این تابع علاوه بر احراز هویت لایه Action، نقش را دوباره از دیتابیس بررسی می‌کند
 * تا هیچ مسیر دیگری (Server Action یا Route Handler) نتواند از آن سوءاستفاده کند.
 *
 * حذف، ردیف Notification همان کاربر را پاک می‌کند؛ هیچ Cascade روی داده‌های
 * اصلی (دوره، جلسه، حضور، تیکت، تکلیف، امتیاز و اعلان دیگران) ندارد.
 */
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";

export type NotificationDeleteScope = "selected" | "all" | "read" | "unread";

export interface NotificationDeleteResult {
  count: number;
  error?: string;
}

const MAX_SELECTED_IDS = 500;

export async function deleteAdminNotifications(
  actorId: number,
  scope: NotificationDeleteScope,
  ids?: number[]
): Promise<NotificationDeleteResult> {
  if (!Number.isInteger(actorId) || actorId <= 0) {
    return { count: 0, error: "کاربر نامعتبر است." };
  }

  const actor = await db.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true, fullName: true },
  });
  if (!actor || !actor.isActive || actor.role !== "ADMIN") {
    return { count: 0, error: "دسترسی غیرمجاز است." };
  }

  if (!["selected", "all", "read", "unread"].includes(scope)) {
    return { count: 0, error: "نوع عملیات حذف نامعتبر است." };
  }

  let idFilter: number[] | undefined;
  if (scope === "selected") {
    const clean = Array.from(
      new Set(
        (ids ?? []).filter((value) => Number.isInteger(value) && value > 0)
      )
    );
    if (clean.length === 0) {
      return { count: 0, error: "هیچ اعلانی برای حذف انتخاب نشده است." };
    }
    if (clean.length > MAX_SELECTED_IDS) {
      return { count: 0, error: "تعداد اعلان‌های انتخاب‌شده بیش از حد مجاز است." };
    }
    idFilter = clean;
  }

  const where = {
    userId: actor.id,
    ...(idFilter ? { id: { in: idFilter } } : {}),
    ...(scope === "read" ? { isRead: true } : {}),
    ...(scope === "unread" ? { isRead: false } : {}),
  };

  const deleted = await db.notification.deleteMany({ where });
  if (deleted.count === 0) {
    return {
      count: 0,
      error:
        scope === "selected"
          ? "اعلان انتخاب‌شده‌ای در صندوق شما پیدا نشد."
          : "اعلانی برای حذف پیدا نشد.",
    };
  }

  await writeAudit({
    actor: { id: actor.id, fullName: actor.fullName },
    action: "ADMIN_NOTIFICATIONS_DELETED",
    entityType: "Notification",
    entityId: null,
    details: { scope, requestedIds: idFilter?.length ?? 0, deleted: deleted.count },
  });

  return { count: deleted.count };
}

// ===============================================================
// آپدیت ۰۸ — مدیریت سراسری اعلان‌های تمام کاربران (فقط ADMIN)
//
// هر اعلان یک ردیف مستقل برای یک دریافت‌کننده است؛ بنابراین حذف یا
// خوانده‌شدن هر ردیف مستقل است و به اعلان سایر کاربران آسیبی نمی‌زند.
// حذف فقط روی جدول Notification انجام می‌شود و هیچ ردیف دیگری (دوره،
// جلسه، تکلیف، حضور و غیاب، مکاتبات و Audit Log) را حذف نمی‌کند.
// ===============================================================

export type GlobalNotificationScope = "selected" | "all" | "read" | "unread";

export interface GlobalNotificationFilter {
  role?: string;
  state?: "all" | "read" | "unread";
  type?: string;
  q?: string;
  from?: Date | null;
  to?: Date | null;
}

const GLOBAL_ROLES = ["ADMIN", "TEACHER", "STUDENT"] as const;

/** ساخت شرط Prisma برای فیلترهای مدیریت سراسری (مشترک بین صفحه و اکشن‌ها) */
export function buildGlobalNotificationWhere(
  filter: GlobalNotificationFilter
): Prisma.NotificationWhereInput {
  const and: Prisma.NotificationWhereInput[] = [];

  if (filter.role && (GLOBAL_ROLES as readonly string[]).includes(filter.role)) {
    and.push({ user: { role: filter.role } });
  }
  if (filter.state === "read") and.push({ isRead: true });
  if (filter.state === "unread") and.push({ isRead: false });
  if (filter.type) and.push({ type: filter.type });
  if (filter.q) {
    and.push({ OR: [{ title: { contains: filter.q } }, { body: { contains: filter.q } }] });
  }
  if (filter.from) and.push({ createdAt: { gte: filter.from } });
  if (filter.to) and.push({ createdAt: { lt: filter.to } });

  return and.length ? { AND: and } : {};
}

/** بررسی نقش مدیر از دیتابیس — دفاع لایه دوم مستقل از مسیر فراخوانی */
async function resolveAdminActor(actorId: number) {
  if (!Number.isInteger(actorId) || actorId <= 0) return null;
  const actor = await db.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true, fullName: true },
  });
  if (!actor || !actor.isActive || actor.role !== "ADMIN") return null;
  return actor;
}

function cleanIds(ids: number[] | undefined): number[] {
  return Array.from(
    new Set((ids ?? []).filter((value) => Number.isInteger(value) && value > 0))
  );
}

/**
 * حذف اعلان‌های کاربران مختلف توسط ادمین.
 * حذف و ثبت Audit در یک تراکنش انجام می‌شود تا نتیجه قابل اتکا باشد.
 */
export async function deleteGlobalNotifications(
  actorId: number,
  input: { scope: GlobalNotificationScope; ids?: number[] }
): Promise<NotificationDeleteResult> {
  const actor = await resolveAdminActor(actorId);
  if (!actor) return { count: 0, error: "دسترسی غیرمجاز است." };

  const { scope } = input;
  if (!["selected", "all", "read", "unread"].includes(scope)) {
    return { count: 0, error: "نوع عملیات حذف نامعتبر است." };
  }

  let idFilter: number[] | undefined;
  if (scope === "selected") {
    const clean = cleanIds(input.ids);
    if (clean.length === 0) {
      return { count: 0, error: "هیچ اعلانی برای حذف انتخاب نشده است." };
    }
    if (clean.length > MAX_SELECTED_IDS) {
      return { count: 0, error: "تعداد اعلان‌های انتخاب‌شده بیش از حد مجاز است." };
    }
    idFilter = clean;
  }

  const where: Prisma.NotificationWhereInput = idFilter
    ? { id: { in: idFilter } }
    : scope === "read"
      ? { isRead: true }
      : scope === "unread"
        ? { isRead: false }
        : {};

  try {
    const count = await db.$transaction(async (tx) => {
      const deleted = await tx.notification.deleteMany({ where });
      if (deleted.count === 0) return 0;

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorName: actor.fullName,
          action: "GLOBAL_NOTIFICATIONS_DELETED",
          entityType: "Notification",
          entityId: null,
          // فقط شمارش و دامنه؛ متن اعلان‌ها در Audit کپی نمی‌شود
          details: JSON.stringify({
            scope,
            requestedIds: idFilter?.length ?? 0,
            deleted: deleted.count,
            executedAt: new Date().toISOString(),
          }),
        },
      });

      return deleted.count;
    });

    if (count === 0) {
      return {
        count: 0,
        error:
          scope === "selected"
            ? "اعلان انتخاب‌شده‌ای پیدا نشد."
            : "اعلانی برای حذف پیدا نشد.",
      };
    }

    return { count };
  } catch (error) {
    console.error(
      "[deleteGlobalNotifications]",
      error instanceof Error ? error.message : error
    );
    return { count: 0, error: "حذف اعلان‌ها ناموفق بود. دوباره تلاش کنید." };
  }
}

/** علامت‌گذاری اعلان‌های انتخاب‌شده (از هر کاربر) به‌عنوان خوانده‌شده */
export async function markGlobalNotificationsRead(
  actorId: number,
  ids: number[]
): Promise<NotificationDeleteResult> {
  const actor = await resolveAdminActor(actorId);
  if (!actor) return { count: 0, error: "دسترسی غیرمجاز است." };

  const clean = cleanIds(ids);
  if (clean.length === 0) {
    return { count: 0, error: "هیچ اعلانی انتخاب نشده است." };
  }
  if (clean.length > MAX_SELECTED_IDS) {
    return { count: 0, error: "تعداد اعلان‌های انتخاب‌شده بیش از حد مجاز است." };
  }

  const updated = await db.notification.updateMany({
    where: { id: { in: clean }, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });

  if (updated.count === 0) {
    return { count: 0, error: "اعلان خوانده‌نشده‌ای در انتخاب شما پیدا نشد." };
  }

  await writeAudit({
    actor: { id: actor.id, fullName: actor.fullName },
    action: "GLOBAL_NOTIFICATIONS_MARKED_READ",
    entityType: "Notification",
    entityId: null,
    details: { requestedIds: clean.length, updated: updated.count },
  });

  return { count: updated.count };
}
