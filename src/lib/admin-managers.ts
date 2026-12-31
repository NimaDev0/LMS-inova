/**
 * مدیریت ادمین‌های سامانه — هسته سمت سرور (فقط ADMIN)
 *
 * قاعده‌های امنیتی و کارایی:
 *  - مجوز عامل (actor) در هر عملیات از دیتابیس و داخل تراکنش دوباره بررسی می‌شود؛
 *    هیچ شناسه یا نقشی از ورودی کلاینت پذیرفته نمی‌شود.
 *  - هدف عملیات باید واقعاً نقش ADMIN داشته باشد؛ تلاش برای شناسه کاربران دیگر
 *    (IDOR) با «پیدا نشد» رد می‌شود.
 *  - نقش حساب جدید در Backend ثابت ADMIN است (Mass Assignment ممکن نیست).
 *  - رمز عبور با Argon2id (همان الگوریتم پروژه) هش می‌شود و هرگز در Audit Log نمی‌رود.
 *  - ادمین نمی‌تواند خودش را حذف یا غیرفعال کند.
 *  - حذف/غیرفعال‌سازی آخرین ادمین فعال ممنوع است؛ برای درخواست‌های هم‌زمان،
 *    نوشتن‌ها با صف درون‌پردازشی + قفل نوشتن در تراکنش (AppSetting) سریال می‌شوند
 *    و وضعیت عامل/تعداد ادمین فعال بعد از گرفتن قفل دوباره خوانده می‌شود.
 *  - غیرفعال‌سازی یا حذف، همه نشست‌های فعال آن حساب را در همان تراکنش باطل می‌کند.
 *  - فهرست فقط فیلدهای لازم را select می‌کند (بدون passwordHash) و جست‌وجو/صفحه‌بندی
 *    کاملاً سمت سرور با count + findMany (skip/take) است؛ بدون N+1.
 */
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { adminCreateSchema, adminUpdateSchema } from "@/lib/validation";

/** تعداد رکورد در هر صفحه فهرست ادمین‌ها */
export const ADMIN_MANAGERS_PAGE_SIZE = 10;

/** سقف طول عبارت جست‌وجو */
export const ADMIN_MANAGERS_QUERY_MAX = 100;

/** کلید قفل نوشتن مدیریت ادمین‌ها در AppSetting (بدون Migration جدید) */
const ADMIN_LOCK_KEY = "lock.admin-management";

export interface AdminManagerRow {
  id: number;
  fullName: string;
  username: string;
  isActive: boolean;
  /** تاریخ عضویت به‌صورت ISO — آماده انتقال به کلاینت */
  createdAt: string;
}

export interface AdminManagersPage {
  rows: AdminManagerRow[];
  total: number;
  page: number;
  totalPages: number;
  pageSize: number;
}

export interface AdminActor {
  id: number;
  role: string;
  isActive: boolean;
}

export type AdminOutcomeCode =
  | "FORBIDDEN"
  | "INVALID"
  | "DUPLICATE_USERNAME"
  | "NOT_FOUND"
  | "SELF_DELETE"
  | "SELF_DEACTIVATE"
  | "LAST_ACTIVE_ADMIN"
  | "NO_CHANGE"
  | "ERROR";

export interface AdminMutationOutcome {
  ok: boolean;
  code?: AdminOutcomeCode;
  error?: string;
  success?: string;
  admin?: AdminManagerRow;
}

/** فقط فیلدهای لازم جدول — هرگز passwordHash انتخاب نمی‌شود */
const adminSelect = {
  id: true,
  fullName: true,
  username: true,
  isActive: true,
  createdAt: true,
} as const;

function serializeAdmin(row: {
  id: number;
  fullName: string;
  username: string;
  isActive: boolean;
  createdAt: Date;
}): AdminManagerRow {
  return {
    id: row.id,
    fullName: row.fullName,
    username: row.username,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

/** پاک‌سازی عبارت جست‌وجو (طول محدود) */
export function normalizeAdminSearch(value: string | null | undefined): string {
  return (value ?? "").trim().slice(0, ADMIN_MANAGERS_QUERY_MAX);
}

/** شرط دیتابیس فهرست ادمین‌ها — جست‌وجو روی نام و نام کاربری */
export function buildAdminManagersWhere(q: string): Prisma.UserWhereInput {
  const search = normalizeAdminSearch(q);
  const where: Prisma.UserWhereInput = { role: "ADMIN" };
  if (search) {
    where.OR = [{ fullName: { contains: search } }, { username: { contains: search } }];
  }
  return where;
}

/** تعداد ادمین‌های فعال سامانه (یک count سبک) */
export async function countActiveAdmins(): Promise<number> {
  return db.user.count({ where: { role: "ADMIN", isActive: true } });
}

/** یک صفحه از فهرست ادمین‌ها با جست‌وجو و صفحه‌بندی سمت سرور */
export async function listAdminManagers(
  options: { page?: number; q?: string } = {}
): Promise<AdminManagersPage> {
  const q = normalizeAdminSearch(options.q);
  const where = buildAdminManagersWhere(q);

  const total = await db.user.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / ADMIN_MANAGERS_PAGE_SIZE));
  const requested =
    Number.isInteger(options.page) && (options.page ?? 0) > 0 ? (options.page as number) : 1;
  const page = Math.min(requested, totalPages);

  const rows = await db.user.findMany({
    where,
    // ترتیب پایدار برای صفحه‌بندی skip/take
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * ADMIN_MANAGERS_PAGE_SIZE,
    take: ADMIN_MANAGERS_PAGE_SIZE,
    select: adminSelect,
  });

  return {
    rows: rows.map(serializeAdmin),
    total,
    page,
    totalPages,
    pageSize: ADMIN_MANAGERS_PAGE_SIZE,
  };
}

/**
 * صف نوشتن درون‌پردازشی: درخواست‌های هم‌زمان همین پروسه را یکی‌یکی اجرا می‌کند.
 * قفل تراکنشی AppSetting هم برای تضمین چندپروسه‌ای داخل هر تراکنش نوشته می‌شود.
 */
const globalForAdminLock = globalThis as unknown as {
  inovaAdminWriteQueue?: Promise<void>;
};

function withAdminWriteQueue<T>(task: () => Promise<T>): Promise<T> {
  const previous = globalForAdminLock.inovaAdminWriteQueue ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalForAdminLock.inovaAdminWriteQueue = previous.then(() => current);
  return previous.then(task).finally(release);
}

/** نوشتن اولیه در تراکنش برای گرفتن قفل نوشتن SQLite (سریال‌سازی چندپروسه‌ای) */
async function acquireAdminWriteLock(tx: Prisma.TransactionClient): Promise<void> {
  await tx.appSetting.upsert({
    where: { key: ADMIN_LOCK_KEY },
    create: { key: ADMIN_LOCK_KEY, value: "1" },
    update: { value: String(Date.now()) },
  });
}

/** عامل باید در دیتابیس واقعاً ADMIN و فعال باشد */
async function loadActiveAdminActor(
  tx: Prisma.TransactionClient,
  actorId: number
): Promise<{ id: number; fullName: string } | null> {
  if (!Number.isInteger(actorId) || actorId <= 0) return null;
  return tx.user.findFirst({
    where: { id: actorId, role: "ADMIN", isActive: true },
    select: { id: true, fullName: true },
  });
}

function isActorShapeAllowed(actor: AdminActor | null | undefined): boolean {
  return Boolean(actor && actor.role === "ADMIN" && actor.isActive);
}

const FORBIDDEN: AdminMutationOutcome = { ok: false, code: "FORBIDDEN", error: "دسترسی غیرمجاز است." };

function firstIssue(error: { issues: { message: string }[] }, fallback = "اطلاعات واردشده معتبر نیست"): string {
  return error.issues[0]?.message ?? fallback;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

const DUPLICATE_USERNAME: AdminMutationOutcome = {
  ok: false,
  code: "DUPLICATE_USERNAME",
  error: "این نام کاربری قبلاً ثبت شده است. نام دیگری انتخاب کنید.",
};

// ===============================================================
// ایجاد ادمین جدید
// ===============================================================

export async function createAdminManager(input: {
  actor: AdminActor;
  fullName: string;
  username: string;
  password: string;
  isActive: boolean;
}): Promise<AdminMutationOutcome> {
  if (!isActorShapeAllowed(input.actor)) return FORBIDDEN;

  const parsed = adminCreateSchema.safeParse({
    fullName: input.fullName,
    username: input.username,
    password: input.password,
    isActive: input.isActive,
  });
  if (!parsed.success) {
    return { ok: false, code: "INVALID", error: firstIssue(parsed.error) };
  }
  const { fullName, username, password, isActive } = parsed.data;

  const passwordHash = await hashPassword(password);

  try {
    const outcome = await withAdminWriteQueue(() =>
      db.$transaction(async (tx) => {
        await acquireAdminWriteLock(tx);
        const actor = await loadActiveAdminActor(tx, input.actor.id);
        if (!actor) return { kind: "forbidden" as const };

        const existing = await tx.user.findFirst({
          where: { username },
          select: { id: true },
        });
        if (existing) return { kind: "duplicate" as const };

        // نقش ثابت ADMIN — هیچ فیلد دیگری از ورودی نوشته نمی‌شود
        const user = await tx.user.create({
          data: { fullName, username, passwordHash, role: "ADMIN", isActive },
          select: adminSelect,
        });

        // Audit بدون رمز یا هش رمز
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorName: actor.fullName,
            action: "ADMIN_CREATED",
            entityType: "User",
            entityId: user.id,
            details: JSON.stringify({ role: "ADMIN", fullName, username, isActive }),
          },
        });

        return { kind: "ok" as const, user };
      })
    );

    if (outcome.kind === "forbidden") return FORBIDDEN;
    if (outcome.kind === "duplicate") return DUPLICATE_USERNAME;
    return {
      ok: true,
      success: `ادمین «${outcome.user.fullName}» با موفقیت ساخته شد.`,
      admin: serializeAdmin(outcome.user),
    };
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE_USERNAME;
    console.error("[admin-managers:create]", error instanceof Error ? error.message : error);
    return { ok: false, code: "ERROR", error: "ایجاد ادمین ناموفق بود؛ دوباره تلاش کنید." };
  }
}

// ===============================================================
// ویرایش اطلاعات ادمین (نام، نام کاربری، وضعیت)
// ===============================================================

export async function updateAdminManager(input: {
  actor: AdminActor;
  id: number;
  fullName: string;
  username: string;
  isActive: boolean;
}): Promise<AdminMutationOutcome> {
  if (!isActorShapeAllowed(input.actor)) return FORBIDDEN;
  if (!Number.isInteger(input.id) || input.id <= 0) {
    return { ok: false, code: "INVALID", error: "شناسه ادمین نامعتبر است." };
  }

  const parsed = adminUpdateSchema.safeParse({
    fullName: input.fullName,
    username: input.username,
    isActive: input.isActive,
  });
  if (!parsed.success) {
    return { ok: false, code: "INVALID", error: firstIssue(parsed.error) };
  }
  const { fullName, username, isActive } = parsed.data;
  const id = input.id;

  try {
    const outcome = await withAdminWriteQueue(() =>
      db.$transaction(async (tx) => {
        await acquireAdminWriteLock(tx);
        const actor = await loadActiveAdminActor(tx, input.actor.id);
        if (!actor) return { kind: "forbidden" as const };

        // هدف باید واقعاً ADMIN باشد؛ کاربران دیگر هدف این عملیات نیستند
        const target = await tx.user.findFirst({
          where: { id, role: "ADMIN" },
          select: { id: true, fullName: true, username: true, isActive: true },
        });
        if (!target) return { kind: "not_found" as const };

        if (target.id === actor.id && !isActive) {
          return { kind: "self_deactivate" as const };
        }

        const changedFields: string[] = [];
        const details: Record<string, unknown> = {};

        if (target.fullName !== fullName) {
          changedFields.push("fullName");
          details.fullName = { from: target.fullName, to: fullName };
        }

        if (target.username !== username) {
          changedFields.push("username");
          details.username = { from: target.username, to: username };
          const taken = await tx.user.findFirst({
            where: { username, id: { not: id } },
            select: { id: true },
          });
          if (taken) return { kind: "duplicate" as const };
        }

        if (target.isActive !== isActive) {
          if (!isActive) {
            const activeAdmins = await tx.user.count({
              where: { role: "ADMIN", isActive: true },
            });
            if (activeAdmins <= 1) return { kind: "last_active" as const };
          }
          changedFields.push("isActive");
          details.isActive = { from: target.isActive, to: isActive };
        }

        // درخواست تکراری/بدون تغییر: بدون نوشتن لاگ اضافه
        if (changedFields.length === 0) {
          return { kind: "unchanged" as const };
        }

        const user = await tx.user.update({
          where: { id },
          data: { fullName, username, isActive },
          select: adminSelect,
        });

        // غیرفعال‌سازی: باطل‌کردن فوری همه نشست‌های آن حساب
        if (!isActive) {
          await tx.authSession.deleteMany({ where: { userId: id } });
        }

        const action =
          target.isActive !== isActive
            ? isActive
              ? "ADMIN_ACTIVATED"
              : "ADMIN_DEACTIVATED"
            : "ADMIN_UPDATED";

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorName: actor.fullName,
            action,
            entityType: "User",
            entityId: id,
            details: JSON.stringify({ changedFields, changes: details }),
          },
        });

        return { kind: "ok" as const, user };
      })
    );

    switch (outcome.kind) {
      case "forbidden":
        return FORBIDDEN;
      case "not_found":
        return { ok: false, code: "NOT_FOUND", error: "ادمین موردنظر پیدا نشد." };
      case "duplicate":
        return DUPLICATE_USERNAME;
      case "self_deactivate":
        return {
          ok: false,
          code: "SELF_DEACTIVATE",
          error: "نمی‌توانید حساب خودتان را غیرفعال کنید.",
        };
      case "last_active":
        return {
          ok: false,
          code: "LAST_ACTIVE_ADMIN",
          error: "غیرفعال‌سازی آخرین ادمین فعال سامانه ممنوع است.",
        };
      case "unchanged":
        return {
          ok: true,
          code: "NO_CHANGE",
          success: "تغییری برای ذخیره وجود ندارد.",
        };
      case "ok":
        return {
          ok: true,
          success: "اطلاعات ادمین با موفقیت به‌روزرسانی شد.",
          admin: serializeAdmin(outcome.user),
        };
    }
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE_USERNAME;
    console.error("[admin-managers:update]", error instanceof Error ? error.message : error);
    return { ok: false, code: "ERROR", error: "ذخیره تغییرات ناموفق بود؛ دوباره تلاش کنید." };
  }
}

// ===============================================================
// فعال/غیرفعال‌سازی ادمین (با تشخیص درخواست تکراری)
// ===============================================================

export async function setAdminManagerActive(input: {
  actor: AdminActor;
  id: number;
  isActive: boolean;
  /** وضعیتی که کلاینت دیده بود؛ اگر عوض شده باشد درخواست تکراری/کهنه رد می‌شود */
  expectedIsActive?: boolean;
}): Promise<AdminMutationOutcome> {
  if (!isActorShapeAllowed(input.actor)) return FORBIDDEN;
  if (!Number.isInteger(input.id) || input.id <= 0) {
    return { ok: false, code: "INVALID", error: "شناسه ادمین نامعتبر است." };
  }
  if (typeof input.isActive !== "boolean") {
    return { ok: false, code: "INVALID", error: "وضعیت درخواستی نامعتبر است." };
  }
  const id = input.id;
  const isActive = input.isActive;

  try {
    const outcome = await withAdminWriteQueue(() =>
      db.$transaction(async (tx) => {
        await acquireAdminWriteLock(tx);
        const actor = await loadActiveAdminActor(tx, input.actor.id);
        if (!actor) return { kind: "forbidden" as const };

        const target = await tx.user.findFirst({
          where: { id, role: "ADMIN" },
          select: { id: true, fullName: true, username: true, isActive: true },
        });
        if (!target) return { kind: "not_found" as const };

        if (target.isActive === isActive) {
          return { kind: "unchanged" as const, already: true };
        }

        // درخواست تکراری: کلاینت وضعیت قبلی را دیده بود ولی الان عوض شده است
        if (
          typeof input.expectedIsActive === "boolean" &&
          target.isActive !== input.expectedIsActive
        ) {
          return { kind: "unchanged" as const, already: true };
        }

        if (!isActive) {
          if (target.id === actor.id) return { kind: "self_deactivate" as const };
          const activeAdmins = await tx.user.count({
            where: { role: "ADMIN", isActive: true },
          });
          if (activeAdmins <= 1) return { kind: "last_active" as const };
        }

        const user = await tx.user.update({
          where: { id },
          data: { isActive },
          select: adminSelect,
        });

        // غیرفعال‌سازی: نشست‌های فعال همان کاربر در همان تراکنش باطل می‌شوند
        if (!isActive) {
          await tx.authSession.deleteMany({ where: { userId: id } });
        }

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorName: actor.fullName,
            action: isActive ? "ADMIN_ACTIVATED" : "ADMIN_DEACTIVATED",
            entityType: "User",
            entityId: id,
            details: JSON.stringify({
              isActive: { from: target.isActive, to: isActive },
            }),
          },
        });

        return { kind: "ok" as const, user };
      })
    );

    switch (outcome.kind) {
      case "forbidden":
        return FORBIDDEN;
      case "not_found":
        return { ok: false, code: "NOT_FOUND", error: "ادمین موردنظر پیدا نشد." };
      case "self_deactivate":
        return {
          ok: false,
          code: "SELF_DEACTIVATE",
          error: "نمی‌توانید حساب خودتان را غیرفعال کنید.",
        };
      case "last_active":
        return {
          ok: false,
          code: "LAST_ACTIVE_ADMIN",
          error: "غیرفعال‌سازی آخرین ادمین فعال سامانه ممنوع است.",
        };
      case "unchanged":
        return {
          ok: true,
          code: "NO_CHANGE",
          success: isActive
            ? "این حساب از قبل فعال است."
            : "این حساب از قبل غیرفعال است.",
          admin: undefined,
        };
      case "ok":
        return {
          ok: true,
          success: isActive
            ? `حساب «${outcome.user.fullName}» فعال شد.`
            : `حساب «${outcome.user.fullName}» غیرفعال شد و نشست‌های فعال آن باطل گردید.`,
          admin: serializeAdmin(outcome.user),
        };
    }
  } catch (error) {
    console.error("[admin-managers:set-active]", error instanceof Error ? error.message : error);
    return { ok: false, code: "ERROR", error: "تغییر وضعیت ادمین ناموفق بود؛ دوباره تلاش کنید." };
  }
}

// ===============================================================
// حذف ادمین
// ===============================================================

export async function deleteAdminManager(input: {
  actor: AdminActor;
  id: number;
}): Promise<AdminMutationOutcome> {
  if (!isActorShapeAllowed(input.actor)) return FORBIDDEN;
  if (!Number.isInteger(input.id) || input.id <= 0) {
    return { ok: false, code: "INVALID", error: "شناسه ادمین نامعتبر است." };
  }
  const id = input.id;

  try {
    const outcome = await withAdminWriteQueue(() =>
      db.$transaction(async (tx) => {
        await acquireAdminWriteLock(tx);
        const actor = await loadActiveAdminActor(tx, input.actor.id);
        if (!actor) return { kind: "forbidden" as const };

        const target = await tx.user.findFirst({
          where: { id, role: "ADMIN" },
          select: { id: true, fullName: true, username: true, isActive: true },
        });
        if (!target) return { kind: "not_found" as const };

        if (target.id === actor.id) return { kind: "self_delete" as const };

        if (target.isActive) {
          const activeAdmins = await tx.user.count({
            where: { role: "ADMIN", isActive: true },
          });
          if (activeAdmins <= 1) return { kind: "last_active" as const };
        }

        // باطل‌کردن نشست‌ها و حذف حساب در یک تراکنش
        await tx.authSession.deleteMany({ where: { userId: id } });
        await tx.user.delete({ where: { id } });

        // Audit پس از حذف — بدون داده محرمانه
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorName: actor.fullName,
            action: "ADMIN_DELETED",
            entityType: "User",
            entityId: id,
            details: JSON.stringify({
              role: "ADMIN",
              fullName: target.fullName,
              username: target.username,
              wasActive: target.isActive,
            }),
          },
        });

        return { kind: "ok" as const, fullName: target.fullName };
      })
    );

    switch (outcome.kind) {
      case "forbidden":
        return FORBIDDEN;
      case "not_found":
        return { ok: false, code: "NOT_FOUND", error: "ادمین موردنظر پیدا نشد یا قبلاً حذف شده است." };
      case "self_delete":
        return {
          ok: false,
          code: "SELF_DELETE",
          error: "نمی‌توانید حساب خودتان را حذف کنید.",
        };
      case "last_active":
        return {
          ok: false,
          code: "LAST_ACTIVE_ADMIN",
          error: "حذف آخرین ادمین فعال سامانه ممنوع است.",
        };
      case "ok":
        return {
          ok: true,
          success: `ادمین «${outcome.fullName}» حذف شد و نشست‌های فعال او باطل گردید.`,
        };
    }
  } catch (error) {
    console.error("[admin-managers:delete]", error instanceof Error ? error.message : error);
    return { ok: false, code: "ERROR", error: "حذف ادمین ناموفق بود؛ دوباره تلاش کنید." };
  }
}
