/**
 * مدیریت نشست احراز هویت مبتنی بر Cookie امن + جدول AuthSession
 * توکن خام فقط در Cookieی HttpOnly نگه داشته می‌شود؛ در دیتابیس تنها هش SHA-256 آن ذخیره می‌شود.
 */
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { createHash, randomBytes } from "crypto";
import { db } from "@/lib/db";
import type { Role } from "@/lib/validation";

export const SESSION_COOKIE = "inova_session";

export interface CurrentUser {
  id: number;
  fullName: string;
  username: string;
  role: Role;
  isActive: boolean;
  /** کلید تصویر پروفایل در فضای ذخیره‌سازی امن (در صورت وجود) */
  avatarKey?: string | null;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function getSessionTtlMs(): number {
  const hours = Number(process.env.SESSION_TTL_HOURS ?? 168);
  return (Number.isFinite(hours) && hours > 0 ? hours : 168) * 3600 * 1000;
}

/** ساخت نشست جدید و قرار دادن توکن در Cookie امن (Session Fixation: هر ورود توکن تازه) */
export async function createUserSession(userId: number): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + getSessionTtlMs());

  await db.authSession.create({
    data: { userId, tokenHash: sha256(token), expiresAt },
  });

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

/** خروج: حذف نشست از دیتابیس و پاک‌کردن Cookie */
export async function destroyCurrentSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.authSession
      .deleteMany({ where: { tokenHash: sha256(token) } })
      .catch(() => undefined);
  }
  jar.delete(SESSION_COOKIE);
}

/** پاک‌سازی نشست‌های منقضی‌شده (فرصت‌طلبانه هنگام ورود) */
export async function purgeExpiredSessions(): Promise<void> {
  await db.authSession.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => undefined);
}

/** کاربر جاری از روی Cookie — کش‌شده در طول هر درخواست */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const row = await db.authSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });

  if (!row) return null;

  if (row.expiresAt.getTime() <= Date.now()) {
    await db.authSession.delete({ where: { id: row.id } }).catch(() => undefined);
    return null;
  }

  // حساب غیرفعال‌شده هنگام ورود: نشست فوراً بی‌اعتبار می‌شود
  if (!row.user.isActive) return null;

  return {
    id: row.user.id,
    fullName: row.user.fullName,
    username: row.user.username,
    role: row.user.role as Role,
    isActive: row.user.isActive,
    avatarKey: row.user.avatarKey,
  };
});

/**
 * آپدیت ۱۰ — نشست موقت صفحه اطلاعیه غیرفعال‌سازی
 *
 * این نشست فقط پس از تأیید صحیح نام کاربری و رمز عبور یک هنرجوی غیرفعال ساخته می‌شود
 * و تنها به صفحه اطلاعیه دسترسی می‌دهد. از کوکی جداگانه استفاده می‌کند تا هرگز
 * به‌عنوان نشست ورود عادی (داشبورد، APIها، فایل‌ها) شناخته نشود.
 * ردیف آن در همان جدول AuthSession ذخیره می‌شود؛ بنابراین فعال‌سازی مجدد حساب
 * (که همه نشست‌های کاربر را حذف می‌کند) این نشست را هم بی‌اعتبار می‌کند.
 */
export const DEACTIVATION_COOKIE = "inova_deactivation";

const DEACTIVATION_TTL_MS = 2 * 3600 * 1000; // حداکثر ۲ ساعت

export async function createDeactivationSession(userId: number): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + Math.min(getSessionTtlMs(), DEACTIVATION_TTL_MS));

  await db.authSession.create({
    data: { userId, tokenHash: sha256(token), expiresAt },
  });

  const jar = await cookies();
  jar.set(DEACTIVATION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroyDeactivationSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(DEACTIVATION_COOKIE)?.value;
  if (token) {
    await db.authSession
      .deleteMany({ where: { tokenHash: sha256(token) } })
      .catch(() => undefined);
  }
  jar.delete(DEACTIVATION_COOKIE);
}

export interface DeactivationUser {
  id: number;
  fullName: string;
  username: string;
}

/**
 * کاربر صفحه اطلاعیه — فقط هنرجوی غیرفعال با نشست موقت معتبر.
 * برای مدرس/ادمین یا حساب فعال همیشه null است (صفحه به ورود هدایت می‌شود).
 */
export const getDeactivationUser = cache(async (): Promise<DeactivationUser | null> => {
  const jar = await cookies();
  const token = jar.get(DEACTIVATION_COOKIE)?.value;
  if (!token) return null;

  const row = await db.authSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!row) return null;

  if (row.expiresAt.getTime() <= Date.now()) {
    await db.authSession.delete({ where: { id: row.id } }).catch(() => undefined);
    return null;
  }

  if (row.user.role !== "STUDENT" || row.user.isActive) return null;

  return { id: row.user.id, fullName: row.user.fullName, username: row.user.username };
});

/** IP تقریبی درخواست (برای محدودیت تلاش ورود) */
export async function getRequestIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return h.get("x-real-ip") ?? "local";
}
