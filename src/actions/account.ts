"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getCurrentUser } from "@/lib/session";
import { passwordResetSchema } from "@/lib/validation";
import type { ActionState } from "@/actions/students";

export interface AccountState extends ActionState {
  fieldErrors?: { currentPassword?: string; password?: string };
}

/**
 * تغییر رمز عبور توسط کاربرِ واردشده (هنرجو/مدرس/ادمین)
 * نیازمند رمز فعلی؛ نام کاربری و نقش قابل تغییر نیستند.
 */
export async function changeOwnPasswordAction(
  _prev: AccountState | null,
  formData: FormData
): Promise<AccountState> {
  const user = await getCurrentUser();
  if (!user || !user.isActive) return { error: "دسترسی غیرمجاز است." };

  const currentPassword = String(formData.get("currentPassword") ?? "");
  const parsed = passwordResetSchema.safeParse({
    password: formData.get("password") ?? "",
  });
  if (!parsed.success) {
    return {
      fieldErrors: { password: parsed.error.issues[0]?.message ?? "رمز جدید معتبر نیست" },
    };
  }

  const row = await db.user.findUnique({ where: { id: user.id } });
  if (!row) return { error: "حساب کاربری پیدا نشد." };

  const ok = await verifyPassword(row.passwordHash, currentPassword);
  if (!ok) {
    return {
      fieldErrors: { currentPassword: "رمز عبور فعلی اشتباه است." },
    };
  }

  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.data.password) },
  });

  // همه نشست‌های قبلی کاربر باطل می‌شود (او باید با رمز جدید دوباره وارد شود)
  await db.authSession.deleteMany({ where: { userId: user.id } });

  revalidatePath("/teacher/account");
  revalidatePath("/admin/account");
  return { success: "رمز عبور با موفقیت تغییر کرد. لطفاً با رمز جدید دوباره وارد شوید." };
}
