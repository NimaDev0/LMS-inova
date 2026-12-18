import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, IdCard, KeyRound, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/guards";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ProfileImageUploader } from "@/components/account/profile-image-uploader";
import { ChangePasswordForm } from "@/components/account/change-password-form";
import { avatarSrc } from "@/lib/avatar";
import { AdminProfileForm } from "./profile-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "حساب کاربری" };

/** صفحه حساب کاربری مدیر — ویرایش نام، نام کاربری و رمز عبور خودِ ادمین */
export default async function AdminAccountPage() {
  const current = await requireAdmin();

  const admin = await db.user.findUnique({
    where: { id: current.id },
    select: { id: true, fullName: true, username: true, avatarKey: true },
  });
  if (!admin) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <IdCard className="size-6 text-primary" aria-hidden="true" />
          حساب کاربری
        </h1>
        <p className="text-sm text-muted-foreground">
          نام، نام کاربری و رمز عبور حساب خود را در این‌جا تغییر دهید.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">مشخصات حساب</CardTitle>
          <CardDescription>
            این اطلاعات فقط روی حساب خود شما اعمال می‌شود؛ نقش حساب تغییر نمی‌کند.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AdminProfileForm fullName={admin.fullName} username={admin.username} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">تصویر پروفایل</CardTitle>
          <CardDescription>
            تصویر دلخواه خود را بارگذاری کنید؛ در هدر پنل و منوی پروفایل نمایش داده می‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileImageUploader
            userId={admin.id}
            fullName={admin.fullName}
            avatarUrl={avatarSrc(admin.id, admin.avatarKey)}
          />
        </CardContent>
      </Card>

      <Card className="border-primary/25">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            تغییر رمز عبور
          </CardTitle>
          <CardDescription>
            پس از تغییر رمز، در همه دستگاه‌ها از حساب خارج می‌شوید و باید با رمز جدید وارد شوید.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>

      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin">
            <ArrowLeft />
            بازگشت به داشبورد
          </Link>
        </Button>
      </div>
    </div>
  );
}
