"use server";

/**
 * Server Actionهای «مدیریت ادمین‌ها» — فقط ADMIN
 *
 * - کنترل دسترسی هم در اکشن (requireAdminApi) و هم در هسته (بازخوانی از دیتابیس
 *   داخل تراکنش) انجام می‌شود.
 * - محافظت CSRF: کوکی SameSite + بررسی هدر Origin همین درخواست.
 * - هیچ فیلدی جز نام، نام کاربری، رمز (فقط ایجاد) و وضعیت از فرم خوانده نمی‌شود؛
 *   نقش در Backend ثابت ADMIN است (ضد Mass Assignment).
 * - شناسه‌ها اعتبارسنجی می‌شوند و هسته نقش واقعی هدف را بررسی می‌کند (ضد IDOR).
 */
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireAdminApi } from "@/lib/guards";
import { isSameOriginHeaders } from "@/lib/http";
import {
  createAdminManager,
  updateAdminManager,
  setAdminManagerActive,
  deleteAdminManager,
  type AdminMutationOutcome,
} from "@/lib/admin-managers";
import {
  adminCreateSchema,
  adminUpdateSchema,
  adminIdSchema,
  firstZodError,
  fdString,
  fdBool,
} from "@/lib/validation";

export interface AdminActionState {
  error?: string;
  success?: string;
  fieldErrors?: { fullName?: string; username?: string; password?: string };
}

/** بررسی هم‌مبدا بودن درخواست Server Action (ضد CSRF) */
async function isTrustedRequest(): Promise<boolean> {
  try {
    const h = await headers();
    return isSameOriginHeaders(h.get("origin"), h.get("host"));
  } catch {
    return false;
  }
}

function refreshAdminViews() {
  revalidatePath("/admin/admins");
  revalidatePath("/admin");
  revalidatePath("/admin/sessions");
}

function toState(outcome: AdminMutationOutcome): AdminActionState {
  if (outcome.ok) return { success: outcome.success ?? "عملیات با موفقیت انجام شد." };
  return { error: outcome.error ?? "عملیات ناموفق بود؛ دوباره تلاش کنید." };
}

function fieldErrorsFrom(
  issues: { path: (string | number)[]; message: string }[]
): AdminActionState["fieldErrors"] {
  const fieldErrors: NonNullable<AdminActionState["fieldErrors"]> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (key === "fullName" && !fieldErrors.fullName) fieldErrors.fullName = issue.message;
    if (key === "username" && !fieldErrors.username) fieldErrors.username = issue.message;
    if (key === "password" && !fieldErrors.password) fieldErrors.password = issue.message;
  }
  return fieldErrors;
}

// ---------- ایجاد ادمین جدید ----------

export async function createAdminAction(
  _prev: AdminActionState | null,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await isTrustedRequest())) return { error: "درخواست غیرمجاز است." };

  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  // فقط همین فیلدها خوانده می‌شوند؛ role/passwordHash از فرم نادیده گرفته می‌شوند
  const parsed = adminCreateSchema.safeParse({
    fullName: fdString(formData, "fullName"),
    username: fdString(formData, "username"),
    password: formData.get("password") ?? "",
    isActive: fdBool(formData, "isActive"),
  });
  if (!parsed.success) {
    return {
      error: firstZodError(parsed.error),
      fieldErrors: fieldErrorsFrom(parsed.error.issues),
    };
  }

  const outcome = await createAdminManager({
    actor: admin,
    fullName: parsed.data.fullName,
    username: parsed.data.username,
    password: parsed.data.password,
    isActive: parsed.data.isActive,
  });

  if (!outcome.ok) return toState(outcome);

  refreshAdminViews();
  return { success: outcome.success };
}

// ---------- ویرایش اطلاعات ادمین ----------

export async function updateAdminAction(
  _prev: AdminActionState | null,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await isTrustedRequest())) return { error: "درخواست غیرمجاز است." };

  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const rawId = fdString(formData, "id");
  const parsedId = adminIdSchema.safeParse(Number(rawId));
  if (!rawId || !parsedId.success) return { error: "شناسه ادمین نامعتبر است." };

  const parsed = adminUpdateSchema.safeParse({
    fullName: fdString(formData, "fullName"),
    username: fdString(formData, "username"),
    isActive: fdBool(formData, "isActive"),
  });
  if (!parsed.success) {
    return {
      error: firstZodError(parsed.error),
      fieldErrors: fieldErrorsFrom(parsed.error.issues),
    };
  }

  const outcome = await updateAdminManager({
    actor: admin,
    id: parsedId.data,
    fullName: parsed.data.fullName,
    username: parsed.data.username,
    isActive: parsed.data.isActive,
  });

  if (!outcome.ok) return toState(outcome);

  refreshAdminViews();
  return { success: outcome.success };
}

// ---------- فعال/غیرفعال‌سازی ادمین ----------

export async function setAdminActiveAction(
  idInput: unknown,
  isActiveInput: unknown,
  expectedIsActiveInput?: unknown
): Promise<AdminActionState> {
  if (!(await isTrustedRequest())) return { error: "درخواست غیرمجاز است." };

  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsedId = adminIdSchema.safeParse(idInput);
  if (!parsedId.success) return { error: "شناسه ادمین نامعتبر است." };
  if (typeof isActiveInput !== "boolean") {
    return { error: "وضعیت درخواستی نامعتبر است." };
  }
  const expected =
    typeof expectedIsActiveInput === "boolean" ? expectedIsActiveInput : undefined;

  const outcome = await setAdminManagerActive({
    actor: admin,
    id: parsedId.data,
    isActive: isActiveInput,
    expectedIsActive: expected,
  });

  if (!outcome.ok) return toState(outcome);
  if (outcome.code !== "NO_CHANGE") refreshAdminViews();
  return { success: outcome.success };
}

// ---------- حذف ادمین ----------

export async function deleteAdminAction(idInput: unknown): Promise<AdminActionState> {
  if (!(await isTrustedRequest())) return { error: "درخواست غیرمجاز است." };

  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsedId = adminIdSchema.safeParse(idInput);
  if (!parsedId.success) return { error: "شناسه ادمین نامعتبر است." };

  const outcome = await deleteAdminManager({ actor: admin, id: parsedId.data });
  if (!outcome.ok) return toState(outcome);

  refreshAdminViews();
  return { success: outcome.success };
}
