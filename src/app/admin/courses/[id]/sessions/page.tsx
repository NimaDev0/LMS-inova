import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ListOrdered, CalendarPlus } from "lucide-react";
import { db } from "@/lib/db";
import { EmptyState } from "@/components/shared/empty-state";
import { CreateSessionDialog, SessionRow } from "@/components/course-management/sessions-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مدیریت جلسات" };

export default async function AdminSessionsPage({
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
      groups: {
        orderBy: [{ letter: "asc" }, { term: "asc" }, { id: "asc" }],
        select: { id: true, code: true, isActive: true },
      },
      sessions: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        include: {
          _count: { select: { materials: true } },
          group: { select: { code: true } },
        },
      },
    },
  });
  if (!course) notFound();

  return (
    <div className="space-y-6">
      <nav className="flex items-center gap-1.5 text-sm font-medium text-slate-400">
        <Link href="/admin/courses" className="transition-colors hover:text-violet-600">
          دوره‌ها
        </Link>
        <ChevronLeft className="size-4" />
        <Link
          href={`/admin/courses/${course.id}`}
          className="transition-colors hover:text-violet-600"
        >
          {course.title}
        </Link>
        <ChevronLeft className="size-4" />
        <span className="text-slate-700">جلسات</span>
      </nav>

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-slate-900">جلسات دوره</h1>
          <p className="text-sm text-slate-500">
            ساخت جلسات، چینش ترتیب و مدیریت محتوای آموزشی هر جلسه
          </p>
        </div>
        <CreateSessionDialog courseId={course.id} groups={course.groups} />
      </header>

      {course.sessions.length === 0 ? (
        <EmptyState
          icon={CalendarPlus}
          title="این دوره هنوز جلسه‌ای ندارد"
          description="نخستین جلسه را بسازید تا بتوانید جزوه‌ها و ویدیوهای آن را بارگذاری کنید."
        />
      ) : (
        <div className="space-y-3">
          {course.sessions.map((session, index) => (
            <SessionRow
              key={session.id}
              courseId={course.id}
              basePath={`/admin/courses/${course.id}/sessions`}
              index={index}
              total={course.sessions.length}
              session={{
                id: session.id,
                title: session.title,
                description: session.description,
                category: session.category,
                groupId: session.groupId,
                groupCode: session.group?.code ?? null,
                materialsCount: session._count.materials,
                createdAt: session.createdAt.toISOString(),
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
