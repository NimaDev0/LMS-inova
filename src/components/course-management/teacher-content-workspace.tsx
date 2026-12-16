"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  FileText,
  Layers,
  ListOrdered,
} from "lucide-react";
import { SessionGroupCards } from "@/components/course-management/session-group-cards";
import { GroupSessionsPanel } from "@/components/course-management/group-sessions-ui";
import { GroupHandoutsPanel } from "@/components/course-management/group-handouts-ui";
import { SessionListSkeleton } from "@/components/course-management/session-skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import type {
  GroupSessionInitial,
  SessionGroupRow,
} from "@/lib/group-sessions-types";
import type { GroupHandoutInitial } from "@/lib/group-handouts-types";
import type { TeacherContentCourseSection } from "@/lib/teacher-content-groups";
import { cn, faNumber } from "@/lib/utils";

/**
 * فضای کاری گروه‌محور «جلسات و جزوه‌ها» در پنل مدرس
 *
 * - گروه‌ها بر اساس دوره دسته‌بندی می‌شوند و فقط گروه‌های تخصیص‌یافته می‌آیند.
 * - انتخاب گروه با `router.push` و Transition انجام می‌شود؛ در حین بارگذاری
 *   اطلاعات گروه قبلی پاک و اسکلت نمایش داده می‌شود.
 * - گروه انتخاب‌شده در آدرس (`?group=`) می‌ماند؛ Refresh همان گروه را حفظ می‌کند.
 * - فضای گروه انتخاب‌شده دو تب جدا برای «جلسات» و «جزوه‌ها» دارد.
 */
export function TeacherContentWorkspace({
  sections,
  selectedGroup,
  sessionsInitial,
  handoutsInitial,
  maxMb,
}: {
  sections: TeacherContentCourseSection[];
  selectedGroup: SessionGroupRow | null;
  sessionsInitial: GroupSessionInitial | null;
  handoutsInitial: GroupHandoutInitial | null;
  maxMb: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [pendingGroupId, setPendingGroupId] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (!isPending) setPendingGroupId(null);
  }, [isPending]);

  React.useEffect(() => {
    setPendingGroupId(null);
  }, [selectedGroup?.id]);

  function selectGroup(groupId: number) {
    // کلیک تکراری روی همان گروه (در حین بارگذاری یا گروه فعلی) نادیده گرفته می‌شود.
    if (groupId === (pendingGroupId ?? selectedGroup?.id)) return;
    setPendingGroupId(groupId);
    startTransition(() => {
      router.push(`/teacher/sessions?group=${groupId}`, { scroll: false });
    });
  }

  const selectedCourseId = selectedGroup?.courseId ?? null;

  return (
    <div className="space-y-6">
      <section className="space-y-4" aria-labelledby="teacher-groups-title">
        <div className="space-y-1">
          <h2
            id="teacher-groups-title"
            className="flex items-center gap-2 text-lg font-bold text-foreground"
          >
            <Layers className="size-4 text-primary" aria-hidden="true" />
            گروه‌های تخصیص‌یافته
          </h2>
          <p className="text-xs text-muted-foreground">
            گروه‌ها بر اساس دوره دسته‌بندی شده‌اند؛ فقط گروه‌های شما نمایش داده
            می‌شوند.
          </p>
        </div>

        <div className="space-y-5">
          {sections.map((section) => (
            <div key={section.courseId} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  id={`teacher-course-${section.courseId}`}
                  className="flex min-w-0 items-center gap-2 text-base font-bold text-foreground"
                >
                  <BookOpen
                    className="size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="truncate">{section.courseTitle}</span>
                </h3>
                <span className="rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700">
                  {faNumber(section.groups.length)} گروه
                </span>
              </div>
              <SessionGroupCards
                basePath="/teacher/sessions"
                groups={section.groups}
                selectedGroupId={selectedGroup?.id ?? null}
                pendingGroupId={pendingGroupId}
                onSelect={selectGroup}
              />
            </div>
          ))}
        </div>
      </section>

      {pendingGroupId !== null ? (
        <section
          className="space-y-4"
          aria-busy="true"
          aria-label="در حال بارگذاری جلسات و جزوه‌های گروه"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="w-full space-y-2">
              <div className="h-4 w-36 animate-pulse rounded-full bg-muted" />
              <div className="h-5 w-64 max-w-full animate-pulse rounded-full bg-muted" />
              <div className="h-3.5 w-72 max-w-full animate-pulse rounded-full bg-muted/70" />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="h-10 w-28 animate-pulse rounded-xl bg-muted" />
            <div className="h-10 w-28 animate-pulse rounded-xl bg-muted" />
          </div>
          <SessionListSkeleton rows={3} />
        </section>
      ) : selectedGroup && selectedCourseId && sessionsInitial && handoutsInitial ? (
        <SelectedGroupContent
          key={selectedGroup.id}
          courseId={selectedCourseId}
          group={selectedGroup}
          sessionsInitial={sessionsInitial}
          handoutsInitial={handoutsInitial}
          maxMb={maxMb}
        />
      ) : (
        <EmptyState
          icon={ListOrdered}
          title="یک گروه را انتخاب کنید"
          description="با انتخاب هر گروه، فقط جلسات و جزوه‌های همان گروه نمایش داده می‌شود و می‌توانید آن‌ها را مدیریت کنید."
        />
      )}
    </div>
  );
}

function SelectedGroupContent({
  courseId,
  group,
  sessionsInitial,
  handoutsInitial,
  maxMb,
}: {
  courseId: number;
  group: SessionGroupRow;
  sessionsInitial: GroupSessionInitial;
  handoutsInitial: GroupHandoutInitial;
  maxMb: number;
}) {
  const [tab, setTab] = React.useState<"sessions" | "handouts">("sessions");
  const sessionCount = group.sessionCount;
  const handoutCount = handoutsInitial.total;

  const tabClass = (active: boolean) =>
    cn(
      "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-bold transition-colors",
      active
        ? "border-primary/40 bg-accent text-primary"
        : "border-border bg-card text-muted-foreground hover:border-primary/30 hover:text-foreground"
    );

  return (
    <section className="space-y-4" aria-labelledby="selected-group-heading">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-soft">
        <div className="min-w-0 space-y-1.5">
          <Link
            href="/teacher/sessions"
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            <ArrowRight className="size-3.5" aria-hidden="true" />
            بازگشت به فهرست گروه‌ها
          </Link>
          <h2
            id="selected-group-heading"
            className="text-lg font-bold text-foreground"
          >
            دوره {group.courseTitle} — گروه {group.code}
          </h2>
          <p className="text-sm text-muted-foreground">
            جلسات و جزوه‌های همین گروه؛ اطلاعات گروه‌های دیگر در این بخش نمایش
            داده نمی‌شود.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-full bg-violet-50 px-3 py-1 text-violet-700">
            {faNumber(sessionCount)} جلسه
          </span>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-blue-700">
            {faNumber(handoutCount)} جزوه
          </span>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="جلسات و جزوه‌های گروه"
        className="flex flex-wrap gap-2 border-b border-border pb-2"
      >
        <button
          type="button"
          role="tab"
          id="tab-sessions"
          aria-selected={tab === "sessions"}
          aria-controls="panel-sessions"
          onClick={() => setTab("sessions")}
          className={tabClass(tab === "sessions")}
        >
          <ListOrdered className="size-4" aria-hidden="true" />
          جلسات
          <span className="rounded-full bg-card/70 px-2 py-0.5 text-[11px] font-bold">
            {faNumber(sessionCount)}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-handouts"
          aria-selected={tab === "handouts"}
          aria-controls="panel-handouts"
          onClick={() => setTab("handouts")}
          className={tabClass(tab === "handouts")}
        >
          <FileText className="size-4" aria-hidden="true" />
          جزوه‌ها
          <span className="rounded-full bg-card/70 px-2 py-0.5 text-[11px] font-bold">
            {faNumber(handoutCount)}
          </span>
        </button>
      </div>

      <div
        id="panel-sessions"
        role="tabpanel"
        aria-labelledby="tab-sessions"
        hidden={tab !== "sessions"}
      >
        <GroupSessionsPanel
          courseId={courseId}
          group={group}
          basePath={`/teacher/courses/${courseId}/sessions`}
          initial={sessionsInitial}
        />
      </div>

      <div
        id="panel-handouts"
        role="tabpanel"
        aria-labelledby="tab-handouts"
        hidden={tab !== "handouts"}
      >
        <GroupHandoutsPanel
          courseId={courseId}
          group={group}
          initial={handoutsInitial}
          maxMb={maxMb}
        />
      </div>
    </section>
  );
}
