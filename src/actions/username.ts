"use server";

/**
 * آپدیت ۱۰ — تولید نام کاربری هوشمند (فقط ادمین)
 *
 * این اکشن فقط پیشنهاد می‌سازد و هیچ حسابی ایجاد یا ذخیره نمی‌کند.
 * یکتایی پیشنهاد با کوئری واقعی دیتابیس بررسی می‌شود و در زمان ذخیره حساب،
 * Unique Constraint و بررسی دوباره اکشن ایجاد، تضمین نهایی را انجام می‌دهند.
 */
import { z } from "zod";
import { requireAdminApi } from "@/lib/guards";
import { generateUniqueUsername } from "@/lib/username";

const inputSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "نام را وارد کنید")
    .max(100, "نام حداکثر ۱۰۰ کاراکتر است"),
  role: z.enum(["STUDENT", "TEACHER"], {
    errorMap: () => ({ message: "نقش کاربر نامعتبر است" }),
  }),
});

export interface UsernameSuggestionState {
  error?: string;
  username?: string;
}

export async function generateUsernameAction(input: {
  fullName: string;
  role: "STUDENT" | "TEACHER" | string;
}): Promise<UsernameSuggestionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsed = inputSchema.safeParse({ fullName: input.fullName, role: input.role });
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        "برای تولید نام کاربری، ابتدا نام و نام خانوادگی را وارد کنید.",
    };
  }

  try {
    const username = await generateUniqueUsername({
      fullName: parsed.data.fullName,
      role: parsed.data.role,
    });
    return { username };
  } catch (error) {
    console.error(
      "[username:generate]",
      error instanceof Error ? error.message : error
    );
    return { error: "تولید نام کاربری ناموفق بود؛ دوباره تلاش کنید." };
  }
}
