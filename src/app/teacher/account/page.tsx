import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActiveBadge } from "@/components/shared/status-badges";
import { formatJalaliDate } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/validation";
import { avatarSrc } from "@/lib/avatar";
import { ProfileImageUploader } from "@/components/account/profile-image-uploader";
import { ChangePasswordForm } from "@/components/account/change-password-form";
import { uniqueAssignedCoursesByCourseId } from "@/lib/teacher-assigned-courses";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "حساب کاربری" };

export default async function TeacherAccountPage() {
  const current = await requireTeacher();

  // فقط داده‌های خودِ کاربر — بدون امکان تغییر نقش یا نام کاربری
  const teacher = await db.user.findUnique({
    where: { id: current.id },
    select: {
      fullName: true,
      username: true,
      role: true,
      isActive: true,
      createdAt: true,
      avatarKey: true,
      teacherCourses: {
        select: { course: { select: { id: true, title: true, isActive: true } } },
      },
    },
  });
  if (!teacher || teacher.role !== "TEACHER") {
    return null; // غیرقابل وقوع — گارد لایه قبلی تضمین کرده است
  }

  // یک دوره ممکن است به چند گروه تخصیص یافته باشد؛ هر دوره فقط یک‌بار بر اساس courseId نمایش داده می‌شود
  const assignedCourses = uniqueAssignedCoursesByCourseId(teacher.teacherCourses);

  return (
    <div className="teacher-page teacher-account mx-auto max-w-3xl">
      <header className="teacher-heading space-y-2">
        <h1>حساب کاربری</h1>
        <p className="text-sm text-muted-foreground">مشاهده اطلاعات حساب و تغییر رمز عبور</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>تصویر پروفایل</CardTitle>
          <CardDescription>
            تصویر خود را بارگذاری یا تغییر دهید؛ در هدر داشبورد و منوی پروفایل نمایش داده می‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileImageUploader
            userId={current.id}
            fullName={teacher.fullName}
            avatarUrl={avatarSrc(current.id, teacher.avatarKey)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>اطلاعات حساب</CardTitle>
          <CardDescription>
            نام کاربری، نقش و تخصیص دوره‌ها را فقط مدیریت سامانه می‌تواند تغییر دهد.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="teacher-account-info">
            <div className="space-y-1">
              <p className="text-xs font-bold text-muted-foreground">نام و نام خانوادگی</p>
              <p className="font-bold text-foreground">{teacher.fullName}</p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-muted-foreground">نام کاربری</p>
              <p dir="ltr" className="text-start font-mono text-sm text-secondary-foreground">
                {teacher.username}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-muted-foreground">نقش</p>
              <p>
                <Badge>{ROLE_LABELS[teacher.role]}</Badge>
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-muted-foreground">وضعیت حساب</p>
              <p>
                <ActiveBadge isActive={teacher.isActive} />
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-muted-foreground">تاریخ عضویت</p>
              <p className="text-sm font-semibold text-secondary-foreground">
                {formatJalaliDate(teacher.createdAt)}
              </p>
            </div>
          </div>

          <div className="space-y-1 border-t border-border pt-4">
            <p className="text-xs font-bold text-muted-foreground">دوره‌های تخصیص‌یافته</p>
            {assignedCourses.length === 0 ? (
              <p className="text-sm text-muted-foreground">هنوز دوره‌ای به شما تخصیص نیافته است.</p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {assignedCourses.map((course) => (
                  <span
                    key={course.id}
                    className={
                      course.isActive
                        ? "rounded-full bg-accent px-3 py-1 text-xs font-semibold text-primary"
                        : "rounded-full bg-surface-inset px-3 py-1 text-xs font-semibold text-muted-foreground"
                    }
                  >
                    {course.title}
                  </span>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="border-primary/20 bg-accent/70">
        <CardHeader>
          <CardTitle className="text-primary">تغییر رمز عبور</CardTitle>
          <CardDescription>
            پس از تغییر رمز، در همه دستگاه‌ها از حساب خارج می‌شوید و باید با رمز جدید وارد شوید.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>
    </div>
  );
}
