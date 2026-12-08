import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, FileText, FolderOpen, ListOrdered, PlusCircle, Tag, Video } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { ServerPagination } from "@/components/shared/server-pagination";
import { faNumber, cn } from "@/lib/utils";
import { parseServerPage } from "@/lib/pagination";
import { normalizeContentCategory, contentCategoryLabel } from "@/lib/content-categories";
import {
  TEACHER_CONTENT_PAGE_SIZE,
  loadTeacherContentCategories,
  loadTeacherSessionsPage,
} from "@/lib/teacher-content";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "جلسات و جزوه‌ها" };

const chipClass =
  "rounded-full border px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap";

/**
 * آپدیت ۱۹ — نمای یکپارچه جلسات و جزوه‌های مدرس
 *
 * - صفحه‌بندی سمت سرور: تعداد کل با `count` و فقط ۱۰ مورد همان صفحه با
 *   `skip/take`؛ جزوه‌های هر جلسه فقط برای تفکیک نوع شمارش می‌شوند.
 * - دسته‌بندی: هر جلسه/جزوه می‌تواند دسته داشته باشد؛ فیلتر دسته از آدرس
 *   می‌آید و در لینک صفحه‌بندی حفظ می‌شود (بدون فیلتر سمت کلاینت).
 */
export default async function TeacherAllSessionsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; category?: string }>;
}) {
  const teacher = await requireTeacher();
  const params = await searchParams;
  const category = normalizeContentCategory(params.category);

  const [result, categories] = await Promise.all([
    loadTeacherSessionsPage({
      teacherId: teacher.id,
      page: parseServerPage(params.page),
      category,
    }),
    loadTeacherContentCategories({ teacherId: teacher.id }),
  ]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-slate-900">جلسات و جزوه‌ها</h1>
          <p className="text-sm text-slate-500">
            نمای یکپارچه جلسات همه دوره‌های شما و دسترسی سریع به مدیریت محتوای هر جلسه
            {result.total > 0 ? ` (${faNumber(result.total)} جلسه)` : ""}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/teacher/courses">
            <PlusCircle />
            دوره‌های من
          </Link>
        </Button>
      </header>

      {categories.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-xs font-bold text-slate-500">
            <Tag className="size-3.5" />
            دسته‌بندی:
          </span>
          <Link
            href="/teacher/sessions"
            className={cn(
              chipClass,
              category
                ? "border-border bg-card text-slate-600 hover:border-violet-300 hover:text-violet-600"
                : "border-transparent bg-violet-600 text-white"
            )}
          >
            همه
          </Link>
          {categories.map((item) => (
            <Link
              key={item}
              href={`/teacher/sessions?category=${encodeURIComponent(item)}`}
              className={cn(
                chipClass,
                category === item
                  ? "border-transparent bg-violet-600 text-white"
                  : "border-border bg-card text-slate-600 hover:border-violet-300 hover:text-violet-600"
              )}
            >
              {item}
            </Link>
          ))}
        </div>
      ) : null}

      {result.total === 0 ? (
        <EmptyState
          icon={ListOrdered}
          title={
            category
              ? `در دسته‌بندی «${category}» جلسه‌ای نیست`
              : "هنوز جلسه‌ای برای دوره‌های شما ثبت نشده است"
          }
          description={
            category
              ? "دسته دیگری را انتخاب کنید یا برای دیدن همه محتوا فیلتر را بردارید."
              : "از صفحه دوره‌های خود، جلسه جدید بسازید و جزوه‌ها و ویدیوهای آن را بارگذاری کنید."
          }
          action={
            <Button asChild variant="gradient" size="sm">
              <Link href={category ? "/teacher/sessions" : "/teacher/courses"}>
                {category ? "نمایش همه جلسات" : "رفتن به دوره‌های من"}
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="space-y-2.5">
            {result.items.map((session) => (
              <Link
                key={session.id}
                href={`/teacher/courses/${session.courseId}/sessions/${session.id}`}
                className="group flex min-w-0 items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-soft-lg"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-base font-extrabold text-violet-600 transition-colors group-hover:bg-brand-gradient group-hover:text-white">
                  {faNumber(session.sortOrder + 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-bold text-slate-800">{session.title}</h3>
                    <span className="truncate rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      {session.courseTitle}
                    </span>
                    {session.category ? (
                      <span className="truncate rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                        {contentCategoryLabel(session.category)}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                    <span className="flex items-center gap-1">
                      <FolderOpen className="size-3.5" />
                      {faNumber(session.materialCount)} محتوای آموزشی
                    </span>
                    <span className="flex items-center gap-1">
                      <FileText className="size-3.5" />
                      {faNumber(session.fileCount)} جزوه
                    </span>
                    <span className="flex items-center gap-1">
                      <Video className="size-3.5" />
                      {faNumber(session.videoCount)} ویدیو
                    </span>
                  </div>
                </div>
                <ChevronLeft className="size-5 shrink-0 text-slate-300 transition-all group-hover:-translate-x-1 group-hover:text-violet-500" />
              </Link>
            ))}
          </div>

          {result.totalPages > 1 ? (
            <div className="rounded-xl border border-border bg-card">
              <ServerPagination
                basePath="/teacher/sessions"
                params={{ category: category ?? undefined }}
                page={result.page}
                totalPages={result.totalPages}
                total={result.total}
                pageSize={TEACHER_CONTENT_PAGE_SIZE}
                itemLabel="جلسه"
                ariaLabel="صفحه‌بندی جلسات و جزوه‌ها"
              />
            </div>
          ) : null}
        </div>
      )}

      <p className="flex items-center gap-2 text-xs leading-relaxed text-slate-400">
        <Tag className="size-3.5" />
        دسته‌بندی هر جلسه و جزوه را می‌توانید هنگام ایجاد یا ویرایش آن تعیین کنید.
      </p>
    </div>
  );
}
