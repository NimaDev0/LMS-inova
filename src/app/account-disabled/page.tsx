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
    <main className="access-page">
      <div className="access-theme">
        <ThemeToggle />
      </div>

      <section className="rise w-full max-w-xl overflow-hidden rounded-3xl border bg-card shadow-soft-lg [overflow-wrap:anywhere]">
        <div className="access-banner">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <InovaLogo light markClassName="size-10" />
            <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-bold">
              وضعیت حساب: غیرفعال
            </span>
          </div>
          <div className="mt-6 flex flex-col items-start gap-3 sm:flex-row">
            <span className="icon-tile size-11 shrink-0 rounded-2xl bg-white/15 text-white">
              <LockKeyhole className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl font-extrabold leading-snug sm:text-2xl">
                حساب کاربری شما غیرفعال شده است
              </h1>
              <p className="mt-2 text-sm leading-7 text-white/90">
                {firstName ? `${firstName} عزیز، ` : ""}
                دسترسی به دوره‌ها، جلسات و پشتیبانی تا فعال‌سازی مجدد حساب امکان‌پذیر نیست.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-5 p-4 sm:p-7">
          <div className="rounded-xl border border-warning/20 bg-warning/5 p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-warning">
              <MailQuestion className="size-4" aria-hidden="true" />
              علت غیرفعال‌سازی
            </p>
            <p className="mt-2 text-sm font-semibold leading-7 text-foreground">
              {reason || DEFAULT_DEACTIVATION_MESSAGE}
            </p>
          </div>

          {amount !== null ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-surface-inset px-4 py-3">
              <span className="flex items-center gap-2 text-xs font-bold text-foreground/80">
                <Wallet className="size-4 text-primary" aria-hidden="true" />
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

          <p className="text-xs leading-6 text-muted-foreground">
            پس از فعال‌سازی مجدد حساب توسط مدیریت مرکز، می‌توانید دوباره وارد سامانه شوید و از
            بخش «پیام و پشتیبانی» پیام بفرستید.
            {payUrl ? " کلیک روی دکمه پرداخت به معنی تأیید پرداخت نیست و حساب را به‌صورت خودکار فعال نمی‌کند." : ""}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-xs font-medium text-muted-foreground">
              حساب: <span dir="ltr" className="font-mono">{student.username || viewer.username}</span>
            </p>
            <Link
              href="/login"
              className="inline-flex min-h-9 items-center gap-1 text-xs font-bold text-primary hover:underline"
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
