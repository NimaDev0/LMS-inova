import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { competitionFormCourses } from "@/lib/competitions";
import { defaultCompetitionWindow } from "@/lib/competition-time";
import { CompetitionForm } from "@/components/competitions/competition-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ایجاد مسابقه" };

export default async function AdminNewCompetitionPage() {
  const admin = await requireAdmin();
  const courses = await competitionFormCourses(admin);
  // پیش‌فرض در آینده (ساعت کامل بعدی تهران + ۲ ساعت) تا مسابقه بلافاصله پایان‌یافته نشود
  const window = defaultCompetitionWindow();

  return (
    <div className="space-y-5">
      <Link
        href="/admin/competitions"
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
      >
        <ArrowRight className="size-3.5" />
        بازگشت به مسابقات
      </Link>

      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <Trophy className="size-6 text-primary" aria-hidden="true" />
          ایجاد مسابقه جدید
        </h1>
        <p className="text-sm text-muted-foreground">
          مسابقه می‌تواند اختصاصی یک دوره، برای هنرجویان انتخابی یا سراسری باشد. زمان‌بندی بر اساس
          ساعت سرور فعال و قفل می‌شود.
        </p>
      </header>

      <CompetitionForm
        mode="create"
        submitUrl="/api/competitions"
        successRedirect="/admin/competitions/{id}"
        courses={courses.map((course) => ({
          id: course.id,
          title: course.title,
          students: course.enrollments.map((enrollment) => enrollment.student),
          groups: course.groups.map((group) => ({
            id: group.id,
            code: group.code,
            students: group.enrollments.map((enrollment) => enrollment.student),
          })),
        }))}
        initial={{
          startsAt: window.startsAt.toISOString(),
          endsAt: window.endsAt.toISOString(),
        }}
      />
    </div>
  );
}
