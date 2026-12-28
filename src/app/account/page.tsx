import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, IdCard, ImagePlus, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { requireAuth, roleHome } from "@/lib/guards";
import { avatarSrc } from "@/lib/avatar";
import { ROLE_LABELS } from "@/lib/validation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ActiveBadge } from "@/components/shared/status-badges";
import { ProfileImageUploader } from "@/components/account/profile-image-uploader";
import { formatJalaliDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "اطلاعات شخصی" };

/** صفحه اطلاعات شخصی مشترک برای هر سه نقش — تصویر پروفایل و مشخصات حساب */
export default async function AccountPage() {
  const current = await requireAuth();

  // فقط داده‌های خودِ کاربر؛ هیچ شناسه‌ای از ورودی پذیرفته نمی‌شود
  const user = await db.user.findUnique({
    where: { id: current.id },
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      isActive: true,
      createdAt: true,
      avatarKey: true,
      _count: { select: { enrollments: true, teacherCourses: true } },
    },
  });
  if (!user) return null;

  const url = avatarSrc(user.id, user.avatarKey);
  const coursesCount = user.role === "TEACHER" ? user._count.teacherCourses : user._count.enrollments;

  return (
    <main className="access-profile rise" data-panel={user.role}>
      <header className="access-banner col-span-full">
        <h1 className="flex items-center gap-3 text-xl font-black sm:text-2xl">
          <IdCard className="size-7 shrink-0" aria-hidden="true" />
          اطلاعات شخصی
        </h1>
        <p className="mt-2 text-sm leading-7 text-white/90">
          تصویر پروفایل و مشخصات حساب کاربری خود را در این‌جا می‌بینید.
        </p>
      </header>

      <Card className="access-photo">
        <CardHeader className="flex-row items-start gap-3">
          <span className="icon-tile size-10 shrink-0 bg-accent text-primary">
            <ImagePlus className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <CardTitle>تصویر پروفایل</CardTitle>
            <CardDescription>
              تصویر دلخواه خود را بارگذاری کنید؛ در هدر داشبورد و منوی پروفایل نمایش داده می‌شود.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ProfileImageUploader userId={user.id} fullName={user.fullName} avatarUrl={url} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>مشخصات حساب</CardTitle>
          <CardDescription>
            نام کاربری و نقش حساب فقط توسط مدیریت سامانه قابل تغییر است.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="access-details">
            <div>
              <dt>نام و نام خانوادگی</dt>
              <dd>{user.fullName}</dd>
            </div>
            <div>
              <dt>نام کاربری</dt>
              <dd dir="ltr" className="text-right font-mono">
                {user.username}
              </dd>
            </div>
            <div>
              <dt>نقش</dt>
              <dd>
                <Badge>{ROLE_LABELS[user.role] ?? user.role}</Badge>
              </dd>
            </div>
            <div>
              <dt>وضعیت حساب</dt>
              <dd>
                <ActiveBadge isActive={user.isActive} />
              </dd>
            </div>
            <div>
              <dt>تاریخ عضویت</dt>
              <dd>
                {formatJalaliDate(user.createdAt)}
              </dd>
            </div>
            <div>
              <dt>
                {user.role === "TEACHER" ? "دوره‌های تخصیص‌یافته" : "دوره‌های من"}
              </dt>
              <dd>{coursesCount}</dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4">
            <Button asChild variant="outline" size="sm">
              <Link href={roleHome(user.role)}>
                <ArrowLeft />
                بازگشت به داشبورد
              </Link>
            </Button>
            {user.role === "TEACHER" ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/teacher/account">
                  <ShieldCheck />
                  تغییر رمز عبور
                </Link>
              </Button>
            ) : null}
            {user.role === "ADMIN" ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/account">
                  <ShieldCheck />
                  ویرایش نام، نام کاربری و رمز عبور
                </Link>
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
