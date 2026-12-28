import type { Metadata } from "next";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  PlusCircle,
  RotateCcw,
  Search,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { getTeacherGroupIds, getTeacherGroupPairs } from "@/lib/course-groups";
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

export default async function TeacherAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; courseId?: string; groupId?: string; status?: string; page?: string }>;
}) {
  const teacher = await requireTeacher();
  const params = await searchParams;
  const groupIds = await getTeacherGroupIds(teacher.id);
  const groupRows = groupIds.length
    ? await db.courseGroup.findMany({
        where: { id: { in: groupIds } },
        select: { id: true, courseId: true },
      })
    : [];
  const courseIds = [...new Set(groupRows.map((group) => group.courseId))];

  const courses = await db.course.findMany({
    where: { id: { in: courseIds } },
    orderBy: { title: "asc" },
    select: { id: true, title: true },
  });

  const groupPairs = await getTeacherGroupPairs(teacher.id);

  const q = (params.q ?? "").trim();
  const courseIdRaw = Number(params.courseId);
  const courseId =
    Number.isInteger(courseIdRaw) && courseIds.includes(courseIdRaw) ? courseIdRaw : null;
  const groupIdRaw = Number(params.groupId);
  const groupId =
    Number.isInteger(groupIdRaw) && groupIds.includes(groupIdRaw) ? groupIdRaw : null;
  const status = parseManagedAssignmentStatus(params.status);

  // محدوده دوره‌ها در سرور اعمال می‌شود؛ درخواست دستکاری‌شده به دوره دیگر دسترسی ندارد.
  const where = buildManagedAssignmentWhere({ courseIds, groupIds, q, courseId, groupId, status });

  const [list, summary, average] = await Promise.all([
    listManagedAssignments({ where: where.list, page: parseAssignmentPage(params.page) }),
    getAssignmentSummary({ base: where.base }),
    db.studentScore.aggregate({
      where: { courseId: { in: courseIds }, groupId: { in: groupIds }, isActive: true },
      _avg: { score: true },
    }),
  ]);

  const buildQuery = (overrides: Record<string, string>) => {
    const search = new URLSearchParams();
    const merged = {
      q,
      courseId: courseId ? String(courseId) : "",
      groupId: groupId ? String(groupId) : "",
      status: status === "all" ? "" : status,
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) search.set(key, value);
    }
    const query = search.toString();
    return query ? `?${query}` : "";
  };

  return (
    <div className="teacher-page teacher-work">
      <header className="teacher-heading teacher-row">
        <div className="space-y-1">
          <h1>تکالیف و تمرین‌ها</h1>
          <p className="text-sm text-muted-foreground">
            ایجاد و مدیریت تکالیف دوره‌های شما، بررسی پاسخ‌ها و ثبت ارزیابی
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button asChild variant="gradient" className="flex-1 sm:flex-none">
            <Link href="/teacher/assignments/new">
              <PlusCircle />
              تکلیف جدید
            </Link>
          </Button>
        </div>
      </header>

      <section className="teacher-metrics teacher-metrics-five">
        <StatCard icon={ClipboardList} value={faNumber(summary.activeCount)} label="تکلیف فعال" tone="cyan" />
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
        <form className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(0,1fr))_155px_auto]" action="/teacher/assignments">
          <div className="relative sm:col-span-2 xl:col-span-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              name="q"
              defaultValue={q}
              placeholder="جست‌وجوی عنوان تکلیف…"
              className="ps-9"
            />
          </div>
          <NativeSelect name="courseId" defaultValue={courseId ? String(courseId) : ""}>
            <option value="">همه دوره‌ها</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="groupId" defaultValue={groupId ? String(groupId) : ""}>
            <option value="">همه گروه‌ها</option>
            {groupPairs.map((pair) => (
              <option key={pair.groupId} value={pair.groupId}>
                {pair.courseTitle} - {pair.code}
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

      {courses.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="هنوز دوره‌ای به شما تخصیص نیافته است"
          description="پس از تخصیص دوره توسط مدیریت، امکان ساخت تکلیف فراهم می‌شود."
        />
      ) : list.total === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="تکلیفی مطابق فیلتر پیدا نشد"
          description="می‌توانید فیلترها را تغییر دهید یا تکلیف تازه‌ای ایجاد کنید."
          action={
            <Button asChild variant="gradient" size="sm">
              <Link href="/teacher/assignments/new">ایجاد تکلیف</Link>
            </Button>
          }
        />
      ) : (
        <AssignmentManager
          variant="teacher"
          items={list.items.map((row) => ({
            id: row.id,
            title: row.title,
            description: row.description ? excerpt(row.description, 110) : "",
            courseTitle: row.groupCode ? `${row.courseTitle} - ${row.groupCode}` : row.courseTitle,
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
          basePath="/teacher/assignments"
          filters={{ q, courseId: courseId ? String(courseId) : "", status }}
        />
      )}

      <div className="flex flex-wrap gap-2 text-xs">
        <Link
          href={`/teacher/assignments${buildQuery({ status: "open" })}`}
          className="inline-flex min-h-control-sm items-center rounded-full bg-accent px-3 font-semibold text-primary hover:bg-primary/15"
        >
          تکالیف فعال
        </Link>
        <Link
          href={`/teacher/assignments${buildQuery({ status: "archived" })}`}
          className="inline-flex min-h-control-sm items-center rounded-full bg-surface-inset px-3 font-semibold text-secondary-foreground hover:bg-secondary"
        >
          آرشیو
        </Link>
      </div>
    </div>
  );
}
