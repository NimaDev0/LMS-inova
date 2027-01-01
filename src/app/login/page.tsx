import type { Metadata } from "next";
import { BookOpen, CodeXml, Play } from "lucide-react";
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
    <main className="access-page">
      <div className="access-theme">
        <ThemeToggle />
      </div>
      <div className="access-login rise">
        <section className="access-brand max-md:flex-col max-md:pt-3">
          <InovaLogo light className="relative mx-auto" markClassName="size-10 md:size-12 bg-transparent!" />
          <div className="access-scene" aria-hidden="true">
            <div className="access-orbit" />
            <span className="access-star top-1/3 left-2" />
            <span className="access-star top-[9%] right-[12%] size-3" />
            <span className="access-star bottom-[22%] right-[11%] size-5" />
            <span className="access-tile top-[7%] left-[12%] -rotate-12">
              <BookOpen />
            </span>
            <span className="access-tile right-0 top-[38%] rotate-12">
              <Play />
            </span>
            <span className="access-tile bottom-[16%] left-[4%] rotate-6">
              <CodeXml />
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/hero-inova-mascot.webp"
              width={600}
              height={640}
              alt=""
              draggable={false}
            />
          </div>
          <div className="hidden text-center md:block">
            <h1 className="text-2xl font-black leading-snug lg:text-3xl">
              سامانه آموزش اینوا
            </h1>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-7 text-white/90">
              دسترسی اختصاصی هنرجویان دوره‌های حضوری به جلسات، جزوه‌ها، ویدیوها و
              پشتیبانی آموزشی — همه در یک‌جا.
            </p>
          </div>

          <div className="hidden items-center justify-center gap-2 text-xs font-medium text-white/85 md:flex">
            <span className="size-1.5 rounded-full bg-emerald-400" />
           نسخه ۳٫۰ 
          </div>
        </section>

        <section className="access-form">
          <h2 className="text-2xl font-black text-foreground lg:text-3xl">ورود به سامانه</h2>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">
            نام کاربری و رمز عبوری را که مدیریت مرکز برایتان ساخته است وارد کنید.
          </p>
          <LoginForm />
        </section>
      </div>
    </main>
  );
}
