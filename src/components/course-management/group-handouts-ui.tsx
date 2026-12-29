"use client";

import * as React from "react";
import { FileText, FolderOpen, UploadCloud, Video } from "lucide-react";
import {
  MaterialCard,
  MaterialUploadForm,
  VideoLinkForm,
} from "@/components/course-management/materials-ui";
import { SessionListSkeleton } from "@/components/course-management/session-skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadMoreButton } from "@/components/shared/load-more-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label, NativeSelect } from "@/components/ui/inputs";
import { loadMoreGroupHandoutsAction } from "@/actions/group-handouts";
import type {
  GroupHandoutInitial,
  GroupHandoutRow,
  GroupHandoutSessionOption,
} from "@/lib/group-handouts-types";
import type { SessionGroupRow } from "@/lib/group-sessions-types";
import { faNumber } from "@/lib/utils";

/**
 * مدیریت جزوه‌های یک گروه انتخاب‌شده
 *
 * - بازه نخست (حداکثر ۶ مورد) از سرور می‌آید؛ «بارگذاری بیشتر» فقط ۶ مورد
 *   بعدی را با Cursor پایدار می‌گیرد.
 * - فهرست بر اساس جلسه مرتب است و هر کارت عنوان جلسه صاحب جزوه را نشان می‌دهد.
 * - افزودن، ویرایش و حذف از همان اکشن‌ها و کنترل دسترسی سمت سرور انجام می‌شود.
 * - درخواست هم‌زمان تکراری با `loadingRef` و غیرفعال‌شدن دکمه کنترل می‌شود.
 */
export function GroupHandoutsPanel({
  courseId,
  group,
  initial,
  maxMb,
}: {
  courseId: number;
  group: SessionGroupRow;
  initial: GroupHandoutInitial;
  maxMb: number;
}) {
  const [rows, setRows] = React.useState<GroupHandoutRow[]>(initial.handouts);
  const [total, setTotal] = React.useState(initial.total);
  const [nextCursor, setNextCursor] = React.useState<string | null>(initial.nextCursor);
  const [error, setError] = React.useState<string | null>(null);
  const [loadingMore, startLoadMore] = React.useTransition();
  const loadingRef = React.useRef(false);

  React.useEffect(() => {
    setRows(initial.handouts);
    setTotal(initial.total);
    setNextCursor(initial.nextCursor);
    setError(null);
    loadingRef.current = false;
  }, [initial.handouts, initial.total, initial.nextCursor]);

  function loadMore() {
    if (!nextCursor || loadingRef.current) return;
    loadingRef.current = true;
    setError(null);

    startLoadMore(async () => {
      try {
        const chunk = await loadMoreGroupHandoutsAction({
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
          const additions = chunk.handouts.filter((row) => !seen.has(row.id));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
        setNextCursor(chunk.nextCursor);
      } catch {
        setError("دریافت جزوه‌ها ناموفق بود. دوباره تلاش کنید.");
      } finally {
        loadingRef.current = false;
      }
    });
  }

  return (
    <section className="space-y-4" aria-labelledby="selected-group-handouts-title">
      <div className="teacher-row">
        <div className="min-w-0 space-y-1">
          <h2
            id="selected-group-handouts-title"
            className="flex items-center gap-2 text-lg font-bold text-foreground"
          >
            <FileText className="size-4 text-primary" aria-hidden="true" />
            جزوه‌های گروه {group.code}
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <AddHandoutDialog
            kind="file"
            group={group}
            sessionOptions={initial.sessions}
            maxMb={maxMb}
          />
          <AddHandoutDialog
            kind="video"
            group={group}
            sessionOptions={initial.sessions}
            maxMb={maxMb}
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="این گروه هنوز جزوه‌ای ندارد"
          description={initial.sessions.length ? "یک فایل یا لینک ویدیو به جلسه اضافه کنید." : "ابتدا در بخش جلسات، یک جلسه بسازید."}
        />
      ) : (
        <div className="space-y-3">
          {rows.map((item, index) => (
            <React.Fragment key={item.id}>
              {rows[index - 1]?.sessionId !== item.sessionId && (
                <h3 className="flex min-w-0 items-center gap-2 pt-2 text-sm font-bold text-foreground">
                  <FolderOpen aria-hidden="true" className="size-4 shrink-0 text-primary" />
                  <span className="wrap-anywhere">{item.sessionTitle}</span>
                </h3>
              )}
              <MaterialCard material={item} />
            </React.Fragment>
          ))}
          {loadingMore ? <SessionListSkeleton rows={2} /> : null}
        </div>
      )}

      {nextCursor !== null ? (
        <LoadMoreButton
          loaded={rows.length}
          total={total}
          loading={loadingMore}
          onClick={loadMore}
          error={error}
          label={error ? "تلاش دوباره" : "بارگذاری جزوه‌های بیشتر"}
        />
      ) : null}

      {error && nextCursor === null ? (
        <p className="text-center text-xs font-semibold text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function AddHandoutDialog({
  kind,
  group,
  sessionOptions,
  maxMb,
}: {
  kind: "file" | "video";
  group: SessionGroupRow;
  sessionOptions: GroupHandoutSessionOption[];
  maxMb: number;
}) {
  const [open, setOpen] = React.useState(false);
  const [sessionId, setSessionId] = React.useState(sessionOptions[0]?.id ?? 0);

  React.useEffect(() => {
    if (!sessionOptions.some((option) => option.id === sessionId)) {
      setSessionId(sessionOptions[0]?.id ?? 0);
    }
  }, [sessionOptions, sessionId]);

  const isFile = kind === "file";
  const disabled = sessionOptions.length === 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={isFile ? "gradient" : "outline"}
          size="sm"
          disabled={disabled}
          title={disabled ? "ابتدا یک جلسه در این گروه بسازید" : undefined}
        >
          {isFile ? <UploadCloud /> : <Video />}
          {isFile ? "بارگذاری فایل" : "لینک ویدیو"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isFile ? "بارگذاری فایل آموزشی" : "افزودن لینک ویدیو"}
          </DialogTitle>
          <DialogDescription>
            {isFile
              ? "فایل به جلسه انتخاب‌شده در همین گروه اضافه می‌شود."
              : "لینک ویدیو به جلسه انتخاب‌شده در همین گروه اضافه می‌شود."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`handout-session-${kind}-${group.id}`}>جلسه مقصد</Label>
            <NativeSelect
              id={`handout-session-${kind}-${group.id}`}
              value={sessionId}
              onChange={(event) => setSessionId(Number(event.target.value))}
            >
              {sessionOptions.map((option, index) => (
                <option key={option.id} value={option.id}>
                  {faNumber(index + 1)}. {option.title}
                </option>
              ))}
            </NativeSelect>
          </div>
          {sessionId > 0 ? (
            isFile ? (
              <MaterialUploadForm
                key={`file-${sessionId}`}
                sessionId={sessionId}
                maxMb={maxMb}
                onUploaded={() => setOpen(false)}
              />
            ) : (
              <VideoLinkForm
                key={`video-${sessionId}`}
                sessionId={sessionId}
                onSuccess={() => setOpen(false)}
              />
            )
          ) : (
            <p className="ui-feedback text-warning">
              برای افزودن جزوه، ابتدا از تب «جلسات» یک جلسه بسازید.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
