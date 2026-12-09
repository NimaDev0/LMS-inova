"use server";

/**
 * ویرایش حساب خودِ مدیر (نام و نام کاربری)
 * فقط همین کاربر و فقط فیلدهای نام مجاز است؛ نقش و وضعیت تغییر نمی‌کند.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/guards";
import { writeAudit } from "@/lib/audit";
import { fdString } from "@/lib/validation";

export interface AdminProfileState {
  error?: string;
  success?: string;
  fieldErrors?: { fullName?: string; username?: string };
}

const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "نام و نام خانوادگی حداقل ۲ کاراکتر است")
    .max(100, "نام و نام خانوادگی حداکثر ۱۰۰ کاراکتر است"),
  username: z
    .string()
    .trim()
    .min(3, "نام کاربری حداقل ۳ کاراکتر است")
    .max(50, "نام کاربری حداکثر ۵۰ کاراکتر است")
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      "نام کاربری فقط می‌تواند شامل حروف لاتین، عدد، نقطه، خط تیره و زیرخط باشد"
    ),
});

export async function updateAdminProfileAction(
  _prev: AdminProfileState | null,
  formData: FormData
): Promise<AdminProfileState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsed = profileSchema.safeParse({
    fullName: fdString(formData, "fullName"),
    username: fdString(formData, "username"),
  });
  if (!parsed.success) {
    const fieldErrors: AdminProfileState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === "fullName" && !fieldErrors.fullName) fieldErrors.fullName = issue.message;
      if (key === "username" && !fieldErrors.username) fieldErrors.username = issue.message;
    }
    return { fieldErrors };
  }

  const { fullName, username } = parsed.data;

  const taken = await db.user.findFirst({
    where: { username, id: { not: admin.id } },
    select: { id: true },
  });
  if (taken) {
    return { fieldErrors: { username: "این نام کاربری قبلاً برای حساب دیگری ثبت شده است." } };
  }

  const current = await db.user.findUnique({
    where: { id: admin.id },
    select: { fullName: true, username: true, role: true },
  });
  if (!current || current.role !== "ADMIN") return { error: "حساب کاربری پیدا نشد." };

  if (current.fullName === fullName && current.username === username) {
    return { success: "تغییری برای ذخیره وجود ندارد." };
  }

  try {
    await db.user.update({
      where: { id: admin.id },
      data: { fullName, username },
    });
  } catch (error) {
    console.error("[admin-account:update]", error instanceof Error ? error.message : error);
    return { error: "ذخیره تغییرات ناموفق بود؛ دوباره تلاش کنید." };
  }

  await writeAudit({
    actor: { id: admin.id, fullName },
    action: "ADMIN_PROFILE_UPDATED",
    entityType: "User",
    entityId: admin.id,
    details: {
      oldUsername: current.username,
      newUsername: username,
      oldFullName: current.fullName,
      newFullName: fullName,
    },
  });

  revalidatePath("/admin/account");
  revalidatePath("/admin");
  revalidatePath("/account");
  return { success: "اطلاعات حساب با موفقیت ذخیره شد." };
}
