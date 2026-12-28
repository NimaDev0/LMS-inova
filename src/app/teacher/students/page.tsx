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
    <div className="teacher-page teacher-roster">
      <header className="teacher-heading space-y-2">
        <h1>هنرجویان من</h1>
        <p className="text-sm text-muted-foreground">
          هنرجویان عضو گروه‌های تخصیص‌یافته به شما ({faNumber(result.total)} نفر)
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
          <div className="teacher-learners">
            {result.items.map((student) => (
              <Card key={student.id} className="teacher-learner">
                <span className="teacher-avatar">
                  {student.fullName.trim().charAt(0) || "؟"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-bold text-foreground">{student.fullName}</p>
                    <ActiveBadge isActive={student.isActive} />
                  </div>
                  <p
                    dir="ltr"
                    className="mt-0.5 truncate text-start font-mono text-[11px] text-muted-foreground"
                  >
                    {student.username}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {student.courses.map((title) => (
                      <span
                        key={title}
                        className="teacher-chip truncate"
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

      <p className="teacher-note">
        <Users className="size-3.5" />
        برای مشاهده جلسات هر دوره به{" "}
        <Link href="/teacher/sessions" className="font-bold text-primary hover:underline">
          جلسات و جزوه‌ها
        </Link>{" "}
        مراجعه کنید.
      </p>
    </div>
  );
}
