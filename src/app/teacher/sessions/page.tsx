import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Layers } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { loadGroupSessionsInitial } from "@/lib/group-sessions";
import { loadGroupHandoutsInitial } from "@/lib/group-handouts";
import { loadTeacherContentGroups } from "@/lib/teacher-content-groups";
import { parsePositiveInt } from "@/lib/group-sessions-types";
import { getMaxUploadBytes } from "@/lib/validation";
import { TeacherContentWorkspace } from "@/components/course-management/teacher-content-workspace";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "جلسات و جزوه‌ها" };

/**
 * جلسات و جزوه‌های مدرس — گروه‌محور
 *
 * - ابتدا فقط گروه‌های تخصیص‌یافته به همین مدرس، دسته‌بندی‌شده بر اساس دوره
 *   نمایش داده می‌شوند؛ نام دوره، کد گروه، تعداد جلسات و تعداد جزوه‌ها.
 * - انتخاب گروه در آدرس (`?group=`) می‌ماند؛ Refresh همان گروه را حفظ می‌کند.
 * - گروه غیرمجاز یا متعلق به مدرس دیگر با URL مستقیم → 404.
 * - جلسات و جزوه‌ها فقط پس از انتخاب گروه و حداکثر ۶ مورد در بار اول خوانده
 *   می‌شوند؛ ادامه با Cursor و «بارگذاری بیشتر» می‌آید.
 */
export default async function TeacherAllSessionsPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string | string[]; tab?: string }>;
}) {
  const teacher = await requireTeacher();
  const query = await searchParams;
  const rawGroup = Array.isArray(query.group) ? query.group[0] : query.group;
  const requestedGroupId = rawGroup ? parsePositiveInt(rawGroup) : null;
  // مقدار نامعتبر گروه در آدرس پذیرفته نیست.
  if (rawGroup && requestedGroupId === null) notFound();

  const sections = await loadTeacherContentGroups(teacher.id);
  const allGroups = sections.flatMap((section) => section.groups);
  const selectedGroup = requestedGroupId
    ? allGroups.find((group) => group.id === requestedGroupId) ?? null
    : null;
  // گروه دوره دیگر یا گروه تخصیص‌یافته به مدرس دیگر → 404.
  if (requestedGroupId && !selectedGroup) notFound();

  const selectedCourseId = selectedGroup?.courseId ?? null;
  const handouts = query.tab === "handouts";
  const scope = selectedGroup && selectedCourseId
    ? { courseId: selectedCourseId, groupId: selectedGroup.id }
    : null;
  const sessionsInitial = scope && selectedGroup && !handouts
    ? await loadGroupSessionsInitial({ ...scope, knownTotal: selectedGroup.sessionCount })
    : null;
  const handoutsInitial = scope && selectedGroup && handouts
    ? await loadGroupHandoutsInitial({ ...scope, knownTotal: selectedGroup.materialCount ?? 0 })
    : null;

  const totalSessions = allGroups.reduce(
    (sum, group) => sum + group.sessionCount,
    0
  );
  const totalHandouts = allGroups.reduce(
    (sum, group) => sum + (group.materialCount ?? 0),
    0
  );
  const maxMb = Math.floor(getMaxUploadBytes() / (1024 * 1024));

  return (
    <div className="teacher-page teacher-workspace">
      <header className="teacher-heading teacher-row">
        <div className="min-w-0 space-y-1">
          <h1>
            جلسات و جزوه‌ها
          </h1>
          <p className="text-sm text-muted-foreground">
            {selectedGroup ? sections.find(section => section.courseId === selectedCourseId)?.courseTitle
              : "برای هر گروه، جلسات یا جزوه‌ها را مستقیم باز کنید."}
          </p>
        </div>
        {!selectedGroup && <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-full bg-accent px-3 py-1 text-primary">
            {faNumber(allGroups.length)} گروه
          </span>
          <span className="rounded-full bg-surface-inset px-3 py-1 text-secondary-foreground">
            {faNumber(totalSessions)} جلسه
          </span>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-blue-700">
            {faNumber(totalHandouts)} جزوه
          </span>
        </div>}
      </header>

      {allGroups.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="هنوز گروهی به شما تخصیص داده نشده است"
          description="برای مشاهده جلسات و جزوه‌ها، مدیر باید دست‌کم یک گروه از دوره را به شما تخصیص دهد."
          action={
            <Button asChild variant="gradient" size="sm">
              <Link href="/teacher/courses">دوره‌های من</Link>
            </Button>
          }
        />
      ) : (
        <TeacherContentWorkspace
          sections={sections}
          selectedGroup={selectedGroup}
          sessionsInitial={sessionsInitial}
          handoutsInitial={handoutsInitial}
          maxMb={maxMb}
        />
      )}
    </div>
  );
}
