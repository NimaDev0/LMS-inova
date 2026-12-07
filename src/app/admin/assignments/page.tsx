import type { Metadata } from "next";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  RotateCcw,
  Search,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/guards";
import {
  buildManagedAssignmentWhere,
  getAssignmentSummary,
  listManagedAssignments,
  parseAssignmentPage,
} from "@/lib/assignment-admin";
import {
  ASSIGNMENT_PAGE_SIZE,
  parseManagedAssignmentStatus,
} from "@/lib/assignment-admin-shared";
import { AssignmentManager } from "@/components/assignments/assignment-manager";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/inputs";
import { faNumber, formatJalaliDateTime, excerpt } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تکالیف و ارزیابی" };

export default async function AdminAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; courseId?: string; status?: string; page?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams;

  const courses = await db.course.findMany({
    orderBy: { title: "asc" },
    select: { id: true, title: true },
  });

  const q = (params.q ?? "").trim();
  const courseIdRaw = Number(params.courseId);
  const courseId =
    Number.isInteger(courseIdRaw) && courses.some((course) => course.id === courseIdRaw)
      ? courseIdRaw
      : null;
  const status = parseManagedAssignmentStatus(params.status);

  // صفحه‌بندی و آمار کاملاً در دیتابیس؛ هیچ فهرست کاملی بارگذاری نمی‌شود.
  const where = buildManagedAssignmentWhere({
    courseIds: courses.map((course) => course.id),
    q,
    courseId,
    status,
  });

  const [list, summary, average] = await Promise.all([
    listManagedAssignments({ where: where.list, page: parseAssignmentPage(params.page) }),
    getAssignmentSummary({ base: where.base }),
    db.studentScore.aggregate({
      where: { isActive: true },
      _avg: { score: true },
    }),
  ]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <ClipboardList className="size-6 text-violet-500" />
            تکالیف و ارزیابی
          </h1>
          <p className="text-sm text-slate-500">
            نظارت کامل بر تمام تکالیف، پاسخ‌ها، امتیازها و گزارش عملکرد سامانه
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button asChild variant="gradient" className="flex-1 sm:flex-none">
            <Link href="/admin/assignments/new">
              <ClipboardList />
              تکلیف جدید
            </Link>
          </Button>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard icon={ClipboardList} value={faNumber(summary.activeCount)} label="تکلیف فعال" tone="violet" />
        <StatCard icon={Clock} value={faNumber(summary.pending)} label="در انتظار ارزیابی" tone="amber" />
        <StatCard icon={RotateCcw} value={faNumber(summary.revision)} label="نیازمند اصلاح" tone="blue" />
        <StatCard icon={CheckCircle2} value={faNumber(summary.evaluated)} label="ارزیابی‌شده" tone="emerald" />
        <StatCard
          icon={Users}
          value={faNumber(Math.round(average._avg.score ?? 0))}
          label="میانگین امتیاز"
          tone="blue"
        />
      </section>

      <Card className="p-4">
        <form className="grid gap-3 sm:grid-cols-[1fr_200px_170px_auto]" action="/admin/assignments">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input name="q" defaultValue={q} placeholder="جست‌وجو…" className="ps-9" />
          </div>
          <NativeSelect name="courseId" defaultValue={courseId ? String(courseId) : ""}>
            <option value="">همه دوره‌ها</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="status" defaultValue={status}>
            <option value="all">همه وضعیت‌ها</option>
            <option value="open">فعال</option>
            <option value="upcoming">در انتظار انتشار</option>
            <option value="closed">پایان مهلت</option>
            <option value="archived">آرشیوشده</option>
          </NativeSelect>
          <Button type="submit" variant="outline">
            اعمال فیلتر
          </Button>
        </form>
      </Card>

      {list.total === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="تکلیفی مطابق فیلتر پیدا نشد"
          description="پس از ایجاد تکلیف توسط مدرس‌ها، فهرست کامل این‌جا نمایش داده می‌شود."
        />
      ) : (
        <AssignmentManager
          variant="admin"
          items={list.items.map((row) => ({
            id: row.id,
            title: row.title,
            description: row.description ? excerpt(row.description, 100) : "",
            courseTitle: row.courseTitle,
            creatorName: row.creatorName,
            state: row.state,
            isActive: row.isActive,
            isArchived: row.isArchived,
            dueAtLabel: formatJalaliDateTime(row.dueAt),
            maxScoreLabel: faNumber(row.maxScore),
            submissionsLabel: faNumber(row.submissionsCount),
            pendingLabel: faNumber(row.pendingCount),
            revisionLabel: faNumber(row.revisionCount),
            hasLate: row.hasLate,
          }))}
          page={list.page}
          totalPages={list.totalPages}
          total={list.total}
          pageSize={ASSIGNMENT_PAGE_SIZE}
          basePath="/admin/assignments"
          filters={{ q, courseId: courseId ? String(courseId) : "", status }}
        />
      )}
    </div>
  );
}
