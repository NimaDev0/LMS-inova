import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeft,
  CreditCard,
  LifeBuoy,
  LockKeyhole,
  LogOut,
  MailQuestion,
  Wallet,
} from "lucide-react";
import { db } from "@/lib/db";
import { getDeactivationUser } from "@/lib/session";
import { deactivationLogoutAction } from "@/actions/auth";
import { InovaLogo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_DEACTIVATION_MESSAGE,
  formatToman,
  isSafeHttpsUrl,
} from "@/lib/validation";

export const metadata: Metadata = { title: "حساب کاربری غیرفعال" };
export const dynamic = "force-dynamic";

/**
 * آپدیت ۱۰ — صفحه اختصاصی هنرجوی غیرفعال
 *
 * دسترسی فقط با نشست موقت ساخته‌شده پس از تأیید صحیح نام کاربری و رمز عبور.
 * اطلاعیه فقط از روی شناسه همین نشست خوانده می‌شود؛ امکان مشاهده اطلاعیه
 * هنرجوی دیگر (تغییر ID) وجود ندارد.
 */
export default async function AccountDisabledPage() {
  const viewer = await getDeactivationUser();
  if (!viewer) redirect("/login");

  const student = await db.user.findUnique({
    where: { id: viewer.id },
    select: {
      id: true,
      fullName: true,
      username: true,
      isActive: true,
      deactivationReason: true,
      deactivationAmount: true,
      deactivationPayUrl: true,
      deactivationPayTitle: true,
      deactivatedAt: true,
    },
  });

  // اگر حساب بین دو درخواست فعال شده باشد، صفحه اطلاعیه دیگر معنا ندارد
  if (!student || student.isActive) redirect("/login");

  const reason = student.deactivationReason?.trim() || "";
  const rawAmount = student.deactivationAmount;
  const amount =
    typeof rawAmount === "number" && Number.isInteger(rawAmount) && rawAmount >= 0
      ? rawAmount
      : null;
  const payUrl =
    student.deactivationPayUrl && isSafeHttpsUrl(student.deactivationPayUrl)
      ? student.deactivationPayUrl
      : null;
  const payTitle = student.deactivationPayTitle?.trim() || "پرداخت شهریه";
  const firstName = student.fullName.trim().split(/\s+/)[0] || "";

  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-background p-4 pb-10 sm:p-8">
      <div
        className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-64 max-w-3xl rounded-full bg-brand-gradient-soft blur-3xl"
        aria-hidden="true"
      />
      <div className="absolute end-4 top-4 z-20 sm:end-6 sm:top-6">
        <ThemeToggle />
      </div>

      <section className="pop neu-raised-lg relative w-full max-w-xl overflow-hidden rounded-3xl bg-card">
        <div className="bg-brand-gradient px-5 pb-10 pt-6 text-white sm:px-8 sm:pt-8">
          <div className="flex items-center justify-between gap-3">
            <InovaLogo light markClassName="size-10 rounded-xl" />
            <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold">
              وضعیت حساب: غیرفعال
            </span>
          </div>
          <div className="mt-6 flex items-start gap-3">
            <span className="icon-tile size-11 shrink-0 rounded-2xl bg-white/15 text-white">
              <LockKeyhole className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl font-extrabold leading-snug sm:text-2xl">
                حساب کاربری شما غیرفعال شده است
              </h1>
              <p className="mt-1.5 text-[13px] leading-6 text-violet-100/90">
                {firstName ? `${firstName} عزیز، ` : ""}
                دسترسی به دوره‌ها، جلسات و پشتیبانی تا فعال‌سازی مجدد حساب امکان‌پذیر نیست.
              </p>
            </div>
          </div>
        </div>

        <div className="-mt-6 space-y-5 rounded-t-3xl bg-card px-5 pb-6 pt-6 sm:px-8">
          <div className="neu-inset rounded-2xl px-4 py-4">
            <p className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
              <MailQuestion className="size-4" aria-hidden="true" />
              علت غیرفعال‌سازی
            </p>
            <p className="mt-2 text-sm font-semibold leading-7 text-foreground">
              {reason || DEFAULT_DEACTIVATION_MESSAGE}
            </p>
          </div>

          {amount !== null ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-achievement/30 bg-achievement/10 px-4 py-3.5">
              <span className="flex items-center gap-2 text-xs font-bold text-foreground/80">
                <Wallet className="size-4 text-achievement" aria-hidden="true" />
                مانده شهریه
              </span>
              <span className="text-base font-extrabold tabular-nums text-foreground">
                {formatToman(amount as number)}
              </span>
            </div>
          ) : null}

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            {payUrl ? (
              <Button asChild variant="gradient" className="w-full sm:w-auto">
                <a href={payUrl} target="_blank" rel="noopener noreferrer">
                  <CreditCard />
                  {payTitle}
                </a>
              </Button>
            ) : null}

            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link href="/dashboard/tickets">
                <LifeBuoy />
                ارتباط با پشتیبانی
              </Link>
            </Button>

            <form action={deactivationLogoutAction} className="w-full sm:w-auto sm:ms-auto">
              <Button type="submit" variant="ghost" className="w-full sm:w-auto">
                <LogOut />
                خروج از حساب
              </Button>
            </form>
          </div>

          <p className="text-[11px] leading-6 text-muted-foreground">
            پس از فعال‌سازی مجدد حساب توسط مدیریت مرکز، می‌توانید دوباره وارد سامانه شوید و از
            بخش «پیام و پشتیبانی» پیام بفرستید.
            {payUrl ? " کلیک روی دکمه پرداخت به معنی تأیید پرداخت نیست و حساب را به‌صورت خودکار فعال نمی‌کند." : ""}
          </p>

          <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-4">
                        <p className="text-[11px] font-medium text-muted-foreground">
              حساب: <span dir="ltr" className="font-mono">{student.username || viewer.username}</span>
            </p>
            <Link
              href="/login"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
            >
              صفحه ورود
              <ArrowLeft className="size-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
