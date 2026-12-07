"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { verifyPassword, hashPassword } from "@/lib/password";
import {
  createUserSession,
  destroyCurrentSession,
  purgeExpiredSessions,
  getRequestIp,
  createDeactivationSession,
  destroyDeactivationSession,
} from "@/lib/session";
import { loginSchema, firstZodError, fdString } from "@/lib/validation";
import {
  checkLock,
  recordFailure,
  resetAttempts,
  cleanupAttempts,
} from "@/lib/rate-limit";

export interface LoginState {
  error?: string;
}

// هش الکی واقعی — یک‌بار محاسبه می‌شود تا در نبود کاربر هم زمان مشابهی صرف شود
// و وجود نام کاربری از طریق زمان پاسخ لو نرود
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword("inova-timing-equalizer-placeholder");
  }
  return dummyHashPromise;
}

export async function loginAction(
  _prev: LoginState | null,
  formData: FormData
): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    username: fdString(formData, "username"),
    password: formData.get("password") ?? "",
  });
  if (!parsed.success) {
    return { error: firstZodError(parsed.error) };
  }

  const { username, password } = parsed.data;
  const ip = await getRequestIp();
  const limiterKey = `${username.toLowerCase()}|${ip}`;

  const lockSeconds = checkLock(limiterKey);
  if (lockSeconds > 0) {
    const minutes = Math.max(1, Math.ceil(lockSeconds / 60));
    return {
      error: `به دلیل تلاش‌های ورود ناموفق، این حساب موقتاً قفل شده است. لطفاً حدود ${minutes} دقیقه دیگر دوباره تلاش کنید.`,
    };
  }

  const user = await db.user.findUnique({ where: { username } });

  // در نبود کاربر هم یک هش الکی بررسی می‌شود تا از راه‌یابی زمانی، وجود نام کاربری لو نرود
  if (!user) {
    const dummy = await getDummyHash();
    await verifyPassword(dummy, password).catch(() => false);
    recordFailure(limiterKey);
    return { error: "نام کاربری یا رمز عبور اشتباه است." };
  }

  const passwordOk = await verifyPassword(user.passwordHash, password);
  if (!passwordOk) {
    recordFailure(limiterKey);
    return { error: "نام کاربری یا رمز عبور اشتباه است." };
  }

  // نام کاربری و رمز عبور درست است؛ فقط حالا وضعیت غیرفعال بودن بررسی می‌شود
  // (تا پیش از احراز هویت صحیح هیچ اطلاعاتی از وضعیت حساب یا بدهی افشا نشود).
  if (!user.isActive) {
    if (user.role === "STUDENT") {
      resetAttempts(limiterKey);
      cleanupAttempts();
      purgeExpiredSessions().catch(() => undefined);
      // نشست موقت فقط برای صفحه اطلاعیه؛ داشبورد و APIها همچنان مسدود می‌مانند
      await createDeactivationSession(user.id);
      redirect("/account-disabled");
    }
    return {
      error: "حساب کاربری شما غیرفعال شده است. لطفاً با مدیریت مرکز تماس بگیرید.",
    };
  }

  resetAttempts(limiterKey);
  cleanupAttempts();
  purgeExpiredSessions().catch(() => undefined);
  await createUserSession(user.id);

  // هدایت بر اساس نقش: ادمین ← /admin ، مدرس ← /teacher ، هنرجو ← /dashboard
  redirect(
    user.role === "ADMIN" ? "/admin" : user.role === "TEACHER" ? "/teacher" : "/dashboard"
  );
}

export async function logoutAction(): Promise<void> {
  await destroyCurrentSession();
  redirect("/login");
}

/** خروج از صفحه اطلاعیه غیرفعال‌سازی — نشست موقت هم پاک می‌شود */
export async function deactivationLogoutAction(): Promise<void> {
  await destroyDeactivationSession();
  await destroyCurrentSession();
  redirect("/login");
}
