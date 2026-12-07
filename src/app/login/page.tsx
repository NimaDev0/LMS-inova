import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { InovaLogo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "ورود به سامانه" };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(user.role === "ADMIN" ? "/admin" : "/dashboard");

  return (
    <main className="relative flex min-h-dvh items-center justify-center p-4 sm:p-8">
      <div className="absolute end-4 top-4 z-10 sm:end-6 sm:top-6">
        <ThemeToggle />
      </div>
      <div className="pop neu-raised-lg grid w-full max-w-4xl overflow-hidden rounded-3xl md:grid-cols-2">
        {/* پنل برند */}
        <section className="relative hidden flex-col justify-between overflow-hidden bg-brand-gradient p-10 text-white md:flex">
          <div className="absolute inset-0 bg-dots" aria-hidden="true" />
          <div
            className="absolute -bottom-24 -start-24 size-72 rounded-full bg-white/10 blur-2xl"
            aria-hidden="true"
          />
          <div
            className="absolute -top-20 -end-16 size-64 rounded-full bg-blue-400/20 blur-2xl"
            aria-hidden="true"
          />

          <div className="relative">
            <InovaLogo light markClassName="size-12 rounded-2xl" />
          </div>

          <div className="relative space-y-4">
            <h1 className="text-3xl font-extrabold leading-snug">
              سامانه آموزشی
              <br />
              مرکز هوش مصنوعی اینوا
            </h1>
            <p className="max-w-xs text-sm leading-7 text-violet-100/90">
              دسترسی اختصاصی هنرجویان دوره‌های حضوری به جلسات، جزوه‌ها، ویدیوها و
              پشتیبانی آموزشی — همه در یک‌جا.
            </p>
          </div>

          <div className="relative flex items-center gap-2 text-xs font-medium text-violet-100/80">
            <span className="inline-block size-1.5 animate-pulse rounded-full bg-emerald-300" />
            نسخه ۱٫۰ — اجرای محلی
          </div>
        </section>

        {/* فرم ورود */}
        <section className="flex flex-col justify-center p-8 sm:p-12">
          <div className="mb-8 md:hidden">
            <InovaLogo markClassName="size-11" />
          </div>
          <h2 className="text-2xl font-extrabold text-foreground">ورود به سامانه</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            نام کاربری و رمز عبوری را که مدیریت مرکز برایتان ساخته است وارد کنید.
          </p>
          <LoginForm />
        </section>
      </div>
    </main>
  );
}
