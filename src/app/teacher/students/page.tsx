import type { Metadata } from "next";
import Link from "next/link";
import { GraduationCap, Users } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { EmptyState } from "@/components/shared/empty-state";
import { Card } from "@/components/ui/card";
import { ActiveBadge } from "@/components/shared/status-badges";
import { ServerPagination } from "@/components/shared/server-pagination";
import { faNumber } from "@/lib/utils";
import { parseServerPage } from "@/lib/pagination";
import { TEACHER_CONTENT_PAGE_SIZE, loadTeacherStudentsPage } from "@/lib/teacher-content";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "هنرجویان من" };

/**
 * آپدیت ۱۹ — صفحه‌بندی سمت سرور هنرجویان مدرس
 *
 * دامنه دسترسی در خود کوئری اعمال می‌شود (فقط هنرجویان دوره‌های همین مدرس) و
 * عنوان دوره‌های هر صفحه در یک کوئری گروهی خوانده می‌شود تا N+1 رخ ندهد.
 */
export default async function TeacherStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const teacher = await requireTeacher();
  const params = await searchParams;
  const result = await loadTeacherStudentsPage({
    teacherId: teacher.id,
    page: parseServerPage(params.page),
  });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-slate-900">هنرجویان من</h1>
        <p className="text-sm text-slate-500">
          هنرجویان ثبت‌نام‌شده در دوره‌های تخصیص‌یافته به شما ({faNumber(result.total)} نفر)
        </p>
      </header>

      {result.total === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="هنوز هنرجویی در دوره‌های شما ثبت‌نام نشده است"
          description="وقتی مدیریت، هنرجویی را به دوره‌های شما اضافه کند، این‌جا فهرست می‌شود."
        />
      ) : (
        <div className="space-y-3">
          <div className="grid gap-4 md:grid-cols-2">
            {result.items.map((student) => (
              <Card key={student.id} className="flex items-center gap-4 p-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-base font-bold text-white">
                  {student.fullName.trim().charAt(0) || "؟"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-bold text-slate-800">{student.fullName}</p>
                    <ActiveBadge isActive={student.isActive} />
                  </div>
                  <p
                    dir="ltr"
                    className="mt-0.5 truncate text-start font-mono text-[11px] text-slate-400"
                  >
                    {student.username}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {student.courses.map((title) => (
                      <span
                        key={title}
                        className="truncate rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700"
                      >
                        {title}
                      </span>
                    ))}
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {result.totalPages > 1 ? (
            <div className="rounded-xl border border-border bg-card">
              <ServerPagination
                basePath="/teacher/students"
                params={{}}
                page={result.page}
                totalPages={result.totalPages}
                total={result.total}
                pageSize={TEACHER_CONTENT_PAGE_SIZE}
                itemLabel="هنرجو"
                ariaLabel="صفحه‌بندی هنرجویان من"
              />
            </div>
          ) : null}
        </div>
      )}

      <p className="flex items-center gap-2 text-xs leading-relaxed text-slate-400">
        <Users className="size-3.5" />
        برای مشاهده جلسات هر دوره به{" "}
        <Link href="/teacher/sessions" className="font-bold text-violet-500 hover:text-violet-700">
          جلسات و جزوه‌ها
        </Link>{" "}
        مراجعه کنید.
      </p>
    </div>
  );
}
