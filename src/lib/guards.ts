/**
 * کنترل دسترسی سمت سرور — برای صفحات و Server Actionها (سه نقش: ادمین، مدرس، هنرجو)
 */
import { redirect } from "next/navigation";
import { getCurrentUser, type CurrentUser } from "@/lib/session";

/** مسیر داشبورد هر نقش */
export function roleHome(role: string): string {
  if (role === "ADMIN") return "/admin";
  if (role === "TEACHER") return "/teacher";
  return "/dashboard";
}

/** نیاز به ورود — در غیر این صورت هدایت به صفحه ورود */
export async function requireAuth(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** فقط مدیر — سایر نقش‌ها به داشبورد خودشان هدایت می‌شوند */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireAuth();
  if (user.role !== "ADMIN") redirect(roleHome(user.role));
  return user;
}

/** فقط مدرس — سایر نقش‌ها به داشبورد خودشان هدایت می‌شوند */
export async function requireTeacher(): Promise<CurrentUser> {
  const user = await requireAuth();
  if (user.role !== "TEACHER") redirect(roleHome(user.role));
  return user;
}

/** فقط هنرجو — سایر نقش‌ها به داشبورد خودشان هدایت می‌شوند */
export async function requireStudent(): Promise<CurrentUser> {
  const user = await requireAuth();
  if (user.role !== "STUDENT") redirect(roleHome(user.role));
  return user;
}

/**
 * فقط برای Server Actionها: در صورت نبود دسترسی، خطا برمی‌گرداند (بدون redirect)
 * تا فرم بتواند پیام مناسب نمایش دهد.
 */
export async function requireAdminApi(): Promise<CurrentUser | null> {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN" || !user.isActive) return null;
  return user;
}

/** مدرس (برای Server Actionها) */
export async function requireTeacherApi(): Promise<CurrentUser | null> {
  const user = await getCurrentUser();
  if (!user || user.role !== "TEACHER" || !user.isActive) return null;
  return user;
}

/** هر کاربر فعال واردشده (ادمین/مدرس/هنرجو) */
export async function requireUserApi(): Promise<CurrentUser | null> {
  const user = await getCurrentUser();
  if (!user || !user.isActive) return null;
  return user;
}
