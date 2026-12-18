import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronLeft,
  Layers,
  ListOrdered,
  Pencil,
  Users,
  BookOpen,
} from "lucide-react";
import { db } from "@/lib/db";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActiveBadge } from "@/components/shared/status-badges";
import { removeCourseCoverAction } from "@/actions/courses";
import { EditCourseDialog } from "../course-dialogs";
import { CoverManager } from "./cover-manager";
import { CourseStudentsManager } from "./course-students";
import { CourseStudentsView } from "./course-students-view";
import { CourseGroupsManager } from "./group-manager";
import { loadCourseGroups } from "@/lib/course-groups";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "جزئیات دوره" };

export default async function AdminCourseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const courseId = Number(id);
  if (!Number.isInteger(courseId) || courseId <= 0) notFound();

  const course = await db.course.findUnique({
    where: { id: courseId },
    include: {
      _count: { select: { sessions: true } },
      sessions: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        take: 5,
        select: { id: true, title: true },
      },
      enrollments: { select: { studentId: true, groupId: true } },
      teacherCourses: {
        include: { teacher: { select: { id: true, fullName: true, isActive: true } } },
      },
    },
  });
  if (!course) notFound();

  const [students, sessionsCount, groups, teachers] = await Promise.all([
    db.user.findMany({
      where: { role: "STUDENT" },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, username: true, isActive: true },
    }),
    db.session.count({ where: { courseId } }),
    loadCourseGroups(courseId),
    db.user.findMany({
      where: { role: "TEACHER", isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
  ]);

  const enrolledIds = course.enrollments.map((e) => e.studentId);
  const enrollmentGroups = Object.fromEntries(
    course.enrollments.map((row) => [row.studentId, row.groupId])
  );

  return (
    <div className="space-y-6">
      {/* مسیر و عنوان */}
      <nav className="flex items-center gap-1.5 text-sm font-medium text-slate-400">
        <Link href="/admin/courses" className="transition-colors hover:text-violet-600">
          دوره‌ها
        </Link>
        <ChevronLeft className="size-4" />
        <span className="text-slate-700">{course.title}</span>
      </nav>

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="min-w-0 break-words text-2xl font-extrabold text-foreground">
              {course.title}
            </h1>
            <ActiveBadge isActive={course.isActive} />
          </div>
          {course.description ? (
            <p className="max-w-2xl break-words text-sm leading-relaxed text-muted-foreground">
              {course.description}
            </p>
          ) : null}
        </div>
        <div className="flex gap-2">
          <EditCourseDialog
            course={{
              id: course.id,
              title: course.title,
              description: course.description,
              isActive: course.isActive,
            }}
            trigger={
              <Button variant="outline">
                <Pencil />
                ویرایش اطلاعات
              </Button>
            }
          />
          <Button asChild variant="gradient">
            <Link href={`/admin/courses/${course.id}/sessions`}>
              <ListOrdered />
              مدیریت جلسات
            </Link>
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* ستون تنظیمات */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Layers className="size-4 text-violet-500" />
                گروه‌ها و ترم‌ها
              </CardTitle>
              <CardDescription>
                عنوان دوره مشترک است؛ هر گروه داده‌های مستقل خود را دارد
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CourseGroupsManager
                courseId={course.id}
                groups={groups}
                teachers={teachers}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <BookOpen className="size-4 text-violet-500" />
                تصویر کاور
              </CardTitle>
              <CardDescription>
                تصویر مشترک کارت دوره در هر سه پنل ادمین، مدرس و هنرجو
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CoverManager
                courseId={course.id}
                coverImage={course.coverImage}
                onDelete={removeCourseCoverAction.bind(null, course.id)}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Layers className="size-4 text-emerald-500" />
                وضعیت دوره
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">تعداد جلسات</span>
                <span className="font-bold text-slate-800">{faNumber(sessionsCount)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">هنرجویان دوره</span>
                <span className="font-bold text-slate-800">{faNumber(enrolledIds.length)}</span>
              </div>
              {course.sessions.length > 0 ? (
                <div className="border-t border-border pt-3">
                  <p className="mb-2 text-xs font-bold text-slate-400">جلسات نخست:</p>
                  <ul className="space-y-1.5">
                    {course.sessions.map((s, i) => (
                      <li key={s.id} className="flex items-center gap-2 text-sm text-slate-600">
                        <span className="flex size-6 items-center justify-center rounded-md bg-slate-100 text-[11px] font-bold text-slate-500">
                          {faNumber(i + 1)}
                        </span>
                        <span className="truncate">{s.title}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="border-t border-border pt-3">
                <p className="mb-2 text-xs font-bold text-slate-400">مدرس‌های تخصیص‌یافته:</p>
                {(() => {
                  const uniqueTeachers = Array.from(
                    new Map(
                      course.teacherCourses.map((tc) => [tc.teacher.id, tc.teacher])
                    ).values()
                  );
                  return uniqueTeachers.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      هنوز مدرسی تخصیص نیافته — تخصیص از بخش «مدرس‌ها» انجام می‌شود.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {uniqueTeachers.map((teacher) => (
                        <span
                          key={teacher.id}
                          className={
                            teacher.isActive
                              ? "rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700"
                              : "rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-400"
                          }
                        >
                          {teacher.fullName}
                        </span>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ستون هنرجویان */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Users className="size-4 text-blue-500" />
              هنرجویان دوره
            </CardTitle>
            <CardDescription>
              هنرجویان انتخاب‌شده، این دوره را در پنل خود می‌بینند
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CourseStudentsManager
              courseId={course.id}
              students={students}
              enrolledIds={enrolledIds}
              groups={groups.map((group) => ({
                id: group.id,
                code: group.code,
                isActive: group.isActive,
              }))}
              enrollmentGroups={enrollmentGroups}
            />

            <div className="mt-6">
              <CourseStudentsView
                courseId={course.id}
                groups={groups.map((group) => ({ id: group.id, code: group.code }))}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
