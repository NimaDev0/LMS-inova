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

/**
 * آپدیت ۲۱ — پاک‌سازی نشست‌های منقضی‌شده
 *
 * روش: «فرصت‌طلبانه و محدودشده». زمان‌بند بیرونی لازم نیست؛ پاک‌سازی هنگام
 * ورود کاربر یا هنگام برخورد با یک نشست منقضی اجرا می‌شود، اما حداکثر یک بار
 * در هر بازه (پیش‌فرض ۶ ساعت، قابل تغییر با SESSION_PURGE_INTERVAL_MS).
 * ستون expiresAt نمایه دارد، پس حذف یک دستور ایندکس‌محور است و حتی با جدول
 * خالی هزینه ناچیزی دارد. خطا هرگز ورود کاربر را نمی‌شکند.
 */
const PURGE_INTERVAL_MS = (() => {
  const value = Number(process.env.SESSION_PURGE_INTERVAL_MS ?? 6 * 3600 * 1000);
  return Number.isFinite(value) && value >= 0 ? value : 6 * 3600 * 1000;
})();

/** زمان آخرین پاک‌سازی در همین پروسه (هر پروسه مستقل) */
let lastPurgeAt = 0;

export async function purgeExpiredSessions(
  options: { force?: boolean } = {}
): Promise<number> {
  const now = Date.now();
  if (!options.force && now - lastPurgeAt < PURGE_INTERVAL_MS) return 0;
  lastPurgeAt = now;
  const result = await db.authSession
    .deleteMany({ where: { expiresAt: { lt: new Date(now) } } })
    .catch(() => null);
  return result?.count ?? 0;
}

/**
 * شناسه ردیف نشست فعلی (مبنای تشخیص «نشست فعلی» در مدیریت نشست‌های خود کاربر)
 * فقط شناسه برمی‌گردد؛ توکن خام یا هش آن هرگز به بیرون داده نمی‌شود.
 */
export async function getCurrentSessionId(): Promise<number | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = await db.authSession.findUnique({
    where: { tokenHash: sha256(token) },
    select: { id: true },
  });
  return row?.id ?? null;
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
    // آپدیت ۲۱: برخورد با نشست منقضی، فرصتی برای پاک‌سازی دوره‌ای است (بدون انتظار و محدودشده)
    void purgeExpiredSessions();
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
    // آپدیت ۲۱: برخورد با نشست منقضی، فرصتی برای پاک‌سازی دوره‌ای است (بدون انتظار و محدودشده)
    void purgeExpiredSessions();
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
