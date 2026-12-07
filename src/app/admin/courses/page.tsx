import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Layers, Users, Pencil, Trash2, ChevronLeft } from "lucide-react";
import { db } from "@/lib/db";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ActiveBadge } from "@/components/shared/status-badges";
import { ActiveToggle } from "@/components/shared/active-toggle";
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import { toggleCourseActiveAction, deleteCourseAction } from "@/actions/courses";
import { CreateCourseDialog, EditCourseDialog } from "./course-dialogs";
import { faNumber, excerpt } from "@/lib/utils";

export const metadata: Metadata = { title: "مدیریت دوره‌ها" };
export const dynamic = "force-dynamic";

export default async function AdminCoursesPage() {
  const courses = await db.course.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { sessions: true, enrollments: true } },
    },
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-slate-900">مدیریت دوره‌ها</h1>
          <p className="text-sm text-slate-500">
            ساخت دوره‌ها، تنظیم جلسات و اختصاص آن‌ها به هنرجویان
          </p>
        </div>
        <CreateCourseDialog />
      </header>

      {courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="هنوز دوره‌ای ساخته نشده است"
          description="نخستین دوره آموزشی مرکز را بسازید تا جلسات و جزوه‌ها را به آن اضافه کنید."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {courses.map((course) => (
            <Card
              key={course.id}
              className="group flex flex-col overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-soft-lg"
            >
              {/* هدر کارت */}
              <div className="relative flex h-28 items-center justify-center overflow-hidden bg-brand-gradient">
                <div className="absolute inset-0 bg-dots" aria-hidden="true" />
                <BookOpen className="size-9 text-white/80" />
                {!course.isActive ? (
                  <span className="absolute start-3 top-3 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur">
                    غیرفعال
                  </span>
                ) : null}
              </div>

              <div className="flex flex-1 flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-bold leading-snug text-slate-900">
                    {course.title}
                  </h2>
                  <ActiveBadge isActive={course.isActive} />
                </div>

                {course.description ? (
                  <p className="text-sm leading-relaxed text-slate-500">
                    {excerpt(course.description, 110)}
                </p>
                ) : null}

                <div className="mt-auto flex items-center gap-4 text-xs font-semibold text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <Layers className="size-4 text-violet-500" />
                    {faNumber(course._count.sessions)} جلسه
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="size-4 text-blue-500" />
                    {faNumber(course._count.enrollments)} هنرجو
                  </span>
                </div>

                <div className="flex items-center justify-between gap-1 border-t border-border pt-3">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/admin/courses/${course.id}`}>
                      مدیریت دوره
                      <ChevronLeft />
                    </Link>
                  </Button>
                  <div className="flex items-center gap-1">
                    <ActiveToggle
                      checked={course.isActive}
                      action={toggleCourseActiveAction.bind(null, course.id)}
                    />
                    <EditCourseDialog
                      course={{
                        id: course.id,
                        title: course.title,
                        description: course.description,
                        isActive: course.isActive,
                      }}
                      trigger={
                        <Button variant="ghost" size="iconSm" title="ویرایش دوره">
                          <Pencil />
                        </Button>
                      }
                    />
                    <ConfirmActionButton
                      action={deleteCourseAction.bind(null, course.id)}
                      title="حذف دوره"
                      description={
                        <>
                          دوره «<b>{course.title}</b>» با {faNumber(course._count.sessions)} جلسه،
                          تمام فایل‌هایش و ثبت‌نام هنرجویان حذف می‌شود. این عمل
                          بازگشت‌پذیر نیست.
                        </>
                      }
                    >
                      <Button
                        variant="ghost"
                        size="iconSm"
                        title="حذف دوره"
                        className="text-red-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 />
                      </Button>
                    </ConfirmActionButton>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
