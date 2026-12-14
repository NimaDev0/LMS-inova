import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { competitionFormCourses } from "@/lib/competitions";
import { defaultCompetitionWindow } from "@/lib/competition-time";
import { CompetitionForm } from "@/components/competitions/competition-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ایجاد مسابقه" };

export default async function TeacherNewCompetitionPage() {
  const teacher = await requireTeacher();
  const courses = await competitionFormCourses(teacher);
  // پیش‌فرض در آینده (ساعت کامل بعدی تهران + ۲ ساعت)
  const window = defaultCompetitionWindow();

  return (
    <div className="space-y-5">
      <Link
        href="/teacher/competitions"
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
      >
        <ArrowRight className="size-3.5" />
        بازگشت به مسابقات من
      </Link>

      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <Trophy className="size-6 text-primary" aria-hidden="true" />
          ایجاد مسابقه جدید
        </h1>
        <p className="text-sm text-muted-foreground">
          مسابقه دوره‌ای فقط برای دوره‌های تخصیص‌یافته شما، مسابقه انتخابی فقط برای هنرجویان همین
          دوره‌ها، و مسابقه سراسری برای همه هنرجویان سامانه قابل ساخت است.
        </p>
      </header>

      {courses.length === 0 ? (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-800">
          هنوز دوره‌ای به شما تخصیص نیافته است. برای مسابقه دوره‌ای یا انتخابی، ابتدا از مدیر سامانه
          بخواهید دوره‌ای به شما اختصاص دهد. مسابقه سراسری بدون نیاز به دوره قابل ساخت است.
        </div>
      ) : null}

      <CompetitionForm
        mode="create"
        submitUrl="/api/competitions"
        successRedirect="/teacher/competitions/{id}"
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
