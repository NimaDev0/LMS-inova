"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Layers } from "lucide-react";
import { SessionGroupCards } from "@/components/course-management/session-group-cards";
import { GroupSessionsPanel } from "@/components/course-management/group-sessions-ui";
import { SessionListSkeleton } from "@/components/course-management/session-skeleton";
import type {
  GroupSessionInitial,
  SessionGroupRow,
} from "@/lib/group-sessions-types";

/**
 * فضای کاری جلسات گروه‌محور (مشترک مدرس و ادمین)
 *
 * - انتخاب گروه با `router.push` و Transition انجام می‌شود؛ در حین بارگذاری،
 *   اطلاعات گروه قبلی پاک و اسکلت نمایش داده می‌شود.
 * - گروه انتخاب‌شده در آدرس (`?group=`) می‌ماند؛ Refresh همان گروه را حفظ می‌کند.
 */
export function GroupSessionsWorkspace({
  courseId,
  basePath,
  groups,
  selectedGroup,
  initial,
  groupsTitle,
}: {
  courseId: number;
  basePath: string;
  groups: SessionGroupRow[];
  selectedGroup: SessionGroupRow | null;
  initial: GroupSessionInitial | null;
  groupsTitle: string;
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
    if (groupId === selectedGroup?.id && !isPending) return;
    setPendingGroupId(groupId);
    startTransition(() => {
      router.push(`${basePath}?group=${groupId}`, { scroll: false });
    });
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3" aria-labelledby="session-groups-title">
        <h2
          id="session-groups-title"
          className="flex flex-wrap items-center gap-2 text-base font-bold text-foreground"
        >
          <Layers className="size-4 text-primary" aria-hidden="true" />
          {groupsTitle}
          {!selectedGroup && !isPending && (
            <span className="text-xs font-medium text-muted-foreground">برای شروع یک گروه انتخاب کنید</span>
          )}
        </h2>
        <SessionGroupCards
          compact
          basePath={basePath}
          groups={groups}
          selectedGroupId={selectedGroup?.id ?? null}
          pendingGroupId={pendingGroupId}
          onSelect={selectGroup}
        />
      </section>

      {pendingGroupId !== null ? (
        <section
          className="space-y-4"
          aria-busy="true"
          aria-label="در حال بارگذاری جلسات گروه"
        >
          <p role="status" className="text-sm text-muted-foreground">در حال دریافت جلسات…</p>
          <SessionListSkeleton rows={3} />
        </section>
      ) : selectedGroup && initial ? (
        <GroupSessionsPanel
          key={selectedGroup.id}
          courseId={courseId}
          group={selectedGroup}
          basePath={basePath}
          initial={initial}
        />
      ) : null}
    </div>
  );
}
