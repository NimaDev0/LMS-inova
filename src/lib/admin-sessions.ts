/**
 * مدیریت نشست‌های فعال خودِ ادمین
 *
 * همه توابع این فایل شناسه ادمین احراز هویت‌شده را از لایه Server Action
 * می‌گیرند و همیشه شرط userId را در کوئری دارند؛ بنابراین نشست سایر
 * ادمین‌ها، مدرس‌ها و هنرجویان هرگز دیده یا حذف نمی‌شود.
 * نشست فعلی هم هرگز قابل حذف نیست.
 */
import { db } from "@/lib/db";

export interface AdminActiveSessionRow {
  id: number;
  createdAt: Date;
  expiresAt: Date;
  isCurrent: boolean;
}

export type RevokeSessionResult =
  | { ok: true; deleted: number }
  | { ok: false; reason: "NO_CURRENT_SESSION" | "CURRENT_SESSION" | "NOT_FOUND" };

/** فهرست نشست‌های فعال (منقضی‌نشده) فقط برای همان ادمین */
export async function listActiveAdminSessions(
  adminId: number,
  currentSessionId: number | null
): Promise<AdminActiveSessionRow[]> {
  const rows = await db.authSession.findMany({
    where: { userId: adminId, expiresAt: { gt: new Date() } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, createdAt: true, expiresAt: true },
  });
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    isCurrent: row.id === currentSessionId,
  }));
}

/**
 * لغو یک نشست دیگر از نشست‌های خود ادمین.
 * نشست فعلی، نشست کاربران دیگر و شناسه ناموجود رد می‌شوند.
 */
export async function revokeAdminSession(
  adminId: number,
  currentSessionId: number | null,
  sessionId: number
): Promise<RevokeSessionResult> {
  if (currentSessionId === null) return { ok: false, reason: "NO_CURRENT_SESSION" };
  if (sessionId === currentSessionId) return { ok: false, reason: "CURRENT_SESSION" };

  const result = await db.authSession.deleteMany({
    where: {
      id: sessionId,
      userId: adminId,
      NOT: { id: currentSessionId },
    },
  });
  if (result.count === 0) return { ok: false, reason: "NOT_FOUND" };
  return { ok: true, deleted: result.count };
}

/**
 * خروج از همه دستگاه‌های دیگر همین ادمین با حفظ نشست فعلی.
 * نشست کاربران دیگر هرگز لمس نمی‌شود.
 */
export async function revokeOtherAdminSessions(
  adminId: number,
  currentSessionId: number | null
): Promise<RevokeSessionResult> {
  if (currentSessionId === null) return { ok: false, reason: "NO_CURRENT_SESSION" };

  const result = await db.authSession.deleteMany({
    where: {
      userId: adminId,
      NOT: { id: currentSessionId },
    },
  });
  return { ok: true, deleted: result.count };
}
