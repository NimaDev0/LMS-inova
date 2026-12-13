"use client";

import * as React from "react";
import { Search, Users, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/inputs";
import { EmptyState } from "@/components/shared/empty-state";
import { ActiveBadge } from "@/components/shared/status-badges";
import { LoadMoreButton } from "@/components/shared/load-more-button";
import { loadCourseStudentsAction } from "@/actions/course-listing";
import type { CourseStudentListRow, CourseStudentChunk } from "@/lib/course-listing-types";
import { faNumber } from "@/lib/utils";

interface GroupOption {
  id: number;
  code: string;
}

export function CourseStudentsView({
  courseId,
  groups,
}: {
  courseId: number;
  groups: GroupOption[];
}) {
  const [query, setQuery] = React.useState("");
  const [appliedQuery, setAppliedQuery] = React.useState("");
  const [groupId, setGroupId] = React.useState<number | null>(null);
  const [rows, setRows] = React.useState<CourseStudentListRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [nextOffset, setNextOffset] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [searching, setSearching] = React.useState(false);
  const requestRef = React.useRef(0);
  const prevGroupId = React.useRef<number | null>(null);
  const mounted = React.useRef(false);

  const fetchChunk = React.useCallback(
    async (opts: { q: string; groupId: number | null; offset: number; replace: boolean }) => {
      const requestId = ++requestRef.current;
      if (opts.replace) {
        setSearching(true);
        setRows([]);
        setTotal(0);
        setNextOffset(null);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const chunk: CourseStudentChunk = await loadCourseStudentsAction({
          courseId,
          groupId: opts.groupId,
          q: opts.q,
          offset: opts.offset,
        });
        if (requestRef.current !== requestId) return;
        if (chunk.error) {
          setError(chunk.error);
          return;
        }
        setRows((prev) =>
          opts.replace
            ? chunk.rows
            : [...prev, ...chunk.rows.filter((r) => !prev.some((p) => p.id === r.id))]
        );
        setTotal(chunk.total);
        setNextOffset(chunk.nextOffset);
      } catch {
        if (requestRef.current === requestId) setError("دریافت هنرجویان ناموفق بود.");
      } finally {
        if (requestRef.current === requestId) {
          setSearching(false);
          setLoading(false);
        }
      }
    },
    [courseId]
  );

  React.useEffect(() => {
    mounted.current = true;
    prevGroupId.current = null;
    void fetchChunk({ q: "", groupId: null, offset: 0, replace: true });
  }, [fetchChunk]);

  React.useEffect(() => {
    if (!mounted.current) return;
    const nextQuery = query.trim();
    if (nextQuery === appliedQuery && groupId === prevGroupId.current) return;
    const timer = setTimeout(() => {
      prevGroupId.current = groupId;
      setAppliedQuery(nextQuery);
      void fetchChunk({ q: nextQuery, groupId, offset: 0, replace: true });
    }, 350);
    return () => clearTimeout(timer);
  }, [query, groupId, appliedQuery, fetchChunk]);

  function loadMore() {
    if (nextOffset === null || loading || searching) return;
    void fetchChunk({ q: appliedQuery, groupId, offset: nextOffset, replace: false });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جست‌وجوی هنرجو…"
            className="ps-9"
            aria-label="جست‌وجوی هنرجو"
          />
          {searching ? (
            <Loader2 className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-slate-400" />
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={groupId === null ? "gradient" : "outline"}
            onClick={() => setGroupId(null)}
          >
            همه گروه‌ها
          </Button>
          {groups.map((g) => (
            <Button
              key={g.id}
              type="button"
              size="sm"
              variant={groupId === g.id ? "gradient" : "outline"}
              onClick={() => setGroupId(g.id)}
            >
              گروه {g.code}
            </Button>
          ))}
        </div>
      </div>

      <p className="text-xs font-semibold text-slate-500" role="status">
        {searching
          ? "در حال جست‌وجو…"
          : total === 0
            ? "هنرجویی برای نمایش نیست."
            : `نمایش ${faNumber(rows.length)} از ${faNumber(total)} هنرجو`}
      </p>

      {rows.length === 0 ? (
        searching ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/60 p-8 text-xs font-semibold text-slate-500">
            <Loader2 className="size-4 animate-spin" />
            در حال جست‌وجو…
          </div>
        ) : (
          <EmptyState
            icon={Users}
            title="هنرجویی یافت نشد"
            description="برای این فیلتر هنرجویی ثبت‌نام نشده است."
          />
        )
      ) : (
        <ul className="space-y-2">
          {rows.map((student) => (
            <li
              key={student.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-foreground">{student.fullName}</p>
                <p dir="ltr" className="truncate text-start text-[11px] text-muted-foreground">
                  {student.username}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {student.groupCode ? (
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                    گروه {student.groupCode}
                  </span>
                ) : null}
                <ActiveBadge isActive={student.isActive} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {nextOffset !== null ? (
        <LoadMoreButton
          loaded={rows.length}
          total={total}
          loading={loading}
          onClick={loadMore}
          error={error}
          label="بارگذاری هنرجویان بیشتر"
        />
      ) : null}

      {error && nextOffset === null ? (
        <p className="text-center text-[11px] font-semibold text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
