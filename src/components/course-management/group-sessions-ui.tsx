"use client";

import * as React from "react";
import { CalendarPlus, ListOrdered } from "lucide-react";
import { CreateSessionDialog, SessionRow } from "@/components/course-management/sessions-ui";
import { SessionListSkeleton } from "@/components/course-management/session-skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadMoreButton } from "@/components/shared/load-more-button";
import { loadMoreGroupSessionsAction } from "@/actions/group-sessions";
import type {
  GroupSessionInitial,
  GroupSessionRow,
  SessionGroupRow,
} from "@/lib/group-sessions-types";
import { faNumber } from "@/lib/utils";

/**
 * مدیریت جلسات یک گروه انتخاب‌شده
 *
 * - بازه نخست از سرور می‌آید؛ هر کلیک «بارگذاری بیشتر» فقط ۶ جلسه بعدی را
 *   با Cursor می‌گیرد و ردیف‌های قبلی را دوباره نمی‌خواند.
 * - هنگام تغییر گروه، صفحه سرور با `key` تازه می‌شود و وضعیت گروه قبلی پاک می‌شود.
 * - درخواست هم‌زمان با `loadingRef` و دکمه غیرفعال جلوگیری می‌شود.
 */
export function GroupSessionsPanel({
  courseId,
  group,
  basePath,
  initial,
}: {
  courseId: number;
  group: SessionGroupRow;
  basePath: string;
  initial: GroupSessionInitial;
}) {
  // A new session sorts last and may be beyond the first cursor page.
  const [created, setCreated] = React.useState<GroupSessionRow | null>(null);
  const [snapshot, setSnapshot] = React.useState(initial.sessions);
  if (snapshot !== initial.sessions) {
    setSnapshot(initial.sessions);
    setCreated(null);
  }
  const [rows, setRows] = React.useState<GroupSessionRow[]>(initial.sessions);
  const [total, setTotal] = React.useState(initial.total);
  const [nextCursor, setNextCursor] = React.useState<string | null>(initial.nextCursor);
  const [error, setError] = React.useState<string | null>(null);
  const [loadingMore, startLoadMore] = React.useTransition();
  const loadingRef = React.useRef(false);

  React.useEffect(() => {
    setRows(initial.sessions);
    setTotal(initial.total);
    setNextCursor(initial.nextCursor);
    setError(null);
    loadingRef.current = false;
  }, [initial.sessions, initial.total, initial.nextCursor]);

  const tail = created?.groupId === group.id && nextCursor && !rows.some(row => row.id === created.id)
    ? created
    : null;
  const visibleRows = tail ? [...rows, tail] : rows;
  const hasMore = nextCursor !== null && visibleRows.length < total;

  function loadMore() {
    if (!nextCursor || loadingRef.current) return;
    loadingRef.current = true;
    setError(null);

    startLoadMore(async () => {
      try {
        const chunk = await loadMoreGroupSessionsAction({
          courseId,
          groupId: group.id,
          cursor: nextCursor,
        });
        if (chunk.error) {
          setError(chunk.error);
          return;
        }
        setRows((prev) => {
          const seen = new Set(prev.map((row) => row.id));
          const additions = chunk.sessions.filter((row) => !seen.has(row.id));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
        setNextCursor(chunk.nextCursor);
      } catch {
        setError("دریافت جلسات ناموفق بود. دوباره تلاش کنید.");
      } finally {
        loadingRef.current = false;
      }
    });
  }

  return (
    <section className="space-y-4" aria-labelledby="selected-group-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2
            id="selected-group-title"
            className="flex items-center gap-2 text-lg font-bold text-foreground"
          >
            <ListOrdered className="size-4 text-primary" aria-hidden="true" />
            جلسات گروه {group.code}
          </h2>
          <p className="text-sm text-muted-foreground">
            فقط جلسات همین گروه نمایش داده می‌شوند
            {total > 0 ? ` (${faNumber(total)} جلسه)` : ""}.
          </p>
        </div>
        <CreateSessionDialog
          onCreated={setCreated}
          courseId={courseId}
          groups={[{ id: group.id, code: group.code, isActive: group.isActive }]}
          lockedGroupId={group.id}
          categories={initial.categories}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={CalendarPlus}
          title="این گروه هنوز جلسه‌ای ندارد"
          description="نخستین جلسه را با دکمه «جلسه جدید» بسازید تا بتوانید جزوه‌ها و ویدیوهای آن را بارگذاری کنید."
        />
      ) : (
        <div className="space-y-3">
          {visibleRows.map((session, index) => (
            <SessionRow
              key={session.id}
              courseId={courseId}
              basePath={basePath}
              index={session === tail ? total - 1 : index}
              total={total}
              hasMore={session !== tail && nextCursor !== null}
              session={{
                id: session.id,
                title: session.title,
                description: session.description,
                category: session.category,
                groupId: session.groupId,
                groupCode: group.code,
                materialsCount: session.materialsCount,
                createdAt: session.createdAt,
              }}
              categories={initial.categories}
            />
          ))}
          {loadingMore ? <SessionListSkeleton rows={2} /> : null}
        </div>
      )}

      {hasMore ? (
        <LoadMoreButton
          loaded={visibleRows.length}
          total={total}
          loading={loadingMore}
          onClick={loadMore}
          error={error}
          label="بارگذاری جلسات بیشتر"
        />
      ) : null}

      {error && nextCursor === null ? (
        <p className="text-center text-[11px] font-semibold text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
