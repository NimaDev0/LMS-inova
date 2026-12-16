import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Layers } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import {
  loadGroupSessionsInitial,
  loadSessionGroupOverview,
} from "@/lib/group-sessions";
import { parsePositiveInt } from "@/lib/group-sessions-types";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { GroupSessionsWorkspace } from "@/components/course-management/group-sessions-workspace";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مدیریت جلسات" };

/**
 * مدیریت جلسات ادمین — گروه‌محور
 *
 * - ابتدا همه گروه‌های همین دوره نمایش داده می‌شوند.
 * - انتخاب گروه در آدرس (`?group=`) می‌ماند؛ Refresh همان گروه را حفظ می‌کند.
 * - جلسات فقط پس از انتخاب گروه و حداکثر ۶ مورد در بار اول خوانده می‌شوند.
 */
export default async function AdminSessionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ group?: string | string[] }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const courseId = Number(id);
  if (!Number.isInteger(courseId) || courseId <= 0) notFound();

  const overview = await loadSessionGroupOverview({ courseId });
  if (!overview) notFound();

  const query = await searchParams;
  const rawGroup = Array.isArray(query.group) ? query.group[0] : query.group;
  const requestedGroupId = rawGroup ? parsePositiveInt(rawGroup) : null;
  if (rawGroup && requestedGroupId === null) notFound();

  const selectedGroup = requestedGroupId
    ? overview.groups.find((group) => group.id === requestedGroupId)
    : null;
  if (requestedGroupId && !selectedGroup) notFound();

  const initial = selectedGroup
    ? await loadGroupSessionsInitial({ courseId, groupId: selectedGroup.id })
    : null;

  const totalSessions = overview.groups.reduce(
    (sum, group) => sum + group.sessionCount,
    0
  );
  const basePath = `/admin/courses/${courseId}/sessions`;

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-400">
        <Link href="/admin/courses" className="transition-colors hover:text-violet-600">
          دوره‌ها
        </Link>
        <ChevronLeft className="size-4" />
        <Link
          href={`/admin/courses/${courseId}`}
          className="transition-colors hover:text-violet-600"
        >
          {overview.course.title}
        </Link>
        <ChevronLeft className="size-4" />
        <span className="text-slate-700">جلسات</span>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-extrabold text-foreground">مدیریت جلسات</h1>
          <p className="text-sm text-muted-foreground">
            دوره {overview.course.title} — ابتدا گروه را انتخاب کنید؛ جلسات هر گروه
            مستقل مدیریت می‌شود.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-full bg-violet-50 px-3 py-1 text-violet-700">
            {faNumber(overview.groups.length)} گروه
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">
            {faNumber(totalSessions)} جلسه
          </span>
        </div>
      </header>

      {overview.groups.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="این دوره هنوز گروهی ندارد"
          description="برای مدیریت جلسات، ابتدا از صفحه دوره یک گروه (ترم) بسازید."
          action={
            <Button asChild variant="gradient" size="sm">
              <Link href={`/admin/courses/${courseId}`}>مدیریت گروه‌ها</Link>
            </Button>
          }
        />
      ) : (
        <GroupSessionsWorkspace
          courseId={courseId}
          basePath={basePath}
          groups={overview.groups}
          selectedGroup={selectedGroup ?? null}
          initial={initial}
          groupsTitle="گروه‌های دوره"
          hintTitle="یک گروه را انتخاب کنید"
          hintDescription="با انتخاب هر گروه، فقط جلسات همان گروه نمایش داده می‌شود و می‌توانید بین گروه‌ها جابه‌جا شوید."
        />
      )}
    </div>
  );
}
