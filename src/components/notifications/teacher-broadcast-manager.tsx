"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Inbox, Loader2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/inputs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { deleteTeacherGroupBroadcastsAction } from "@/actions/notifications";
import { serverPageHref } from "@/lib/pagination";
import { cn, faNumber } from "@/lib/utils";

export interface TeacherBroadcastRow {
  id: number;
  actorName: string;
  title: string;
  courseTitle: string;
  groupCodes: string[];
  recipients: number;
  createdAtLabel: string;
}

interface ConfirmState {
  ids: number[];
  bulk: boolean;
}

/**
 * فهرست اعلان‌های گروهی ارسال‌شده مدرس — انتخاب با Checkbox، حذف تکی و
 * حذف دسته‌جمعی با تأییدیه. حذف در سمت سرور فقط روی رکوردهای همان مدرس
 * اعمال می‌شود؛ UI فقط بازخورد و وضعیت Loading را نشان می‌دهد.
 */
export function TeacherBroadcastManager({
  rows,
  page,
  inboxPage,
}: {
  rows: TeacherBroadcastRow[];
  page: number;
  inboxPage: number;
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  const [confirm, setConfirm] = React.useState<ConfirmState | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selectedCount = selected.size;
  const allSelected = rows.length > 0 && rows.every((row) => selected.has(row.id));
  const pendingBulk = pending && confirm?.bulk === true;

  // شناسه‌های حذف‌شده از انتخاب کنار گذاشته می‌شوند تا با رفرش هم‌گام بمانند
  React.useEffect(() => {
    setSelected((current) => {
      const validIds = new Set(rows.map((row) => row.id));
      const next = new Set(Array.from(current).filter((id) => validIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [rows]);

  function toggleOne(id: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(rows.map((row) => row.id)));
  }

  function askDelete(ids: number[], bulk: boolean) {
    if (ids.length === 0 || pending) return;
    setError(null);
    setMessage(null);
    setConfirm({ ids, bulk });
  }

  function handleConfirm(event?: React.MouseEvent) {
    if (event) event.preventDefault();
    if (!confirm || pending) return;
    const ids = confirm.ids;
    setError(null);
    setMessage(null);

    startTransition(async () => {
      const result = await deleteTeacherGroupBroadcastsAction({ ids });
      if (result.error) {
        setError(result.error);
        return;
      }
      setConfirm(null);
      setSelected(new Set());
      setMessage(result.success ?? "اعلان گروهی حذف شد.");

      // اگر صفحه جاری پس از حذف نامعتبر شده باشد، به آخرین صفحه معتبر می‌رویم
      const totalPages = Math.max(1, result.totalPages ?? 1);
      const targetPage = Math.min(page, totalPages);
      if (targetPage !== page) {
        const params: Record<string, string | undefined> = {};
        if (inboxPage > 1) params.page = String(inboxPage);
        router.replace(
          serverPageHref("/teacher/notifications", params, targetPage, "broadcastPage")
        );
      } else {
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1">
          <Checkbox
            checked={allSelected}
            onCheckedChange={toggleAll}
            disabled={rows.length === 0 || pending}
            aria-label="انتخاب همه اعلان‌های این صفحه"
          />
          <span className="text-xs font-bold text-foreground">انتخاب همه</span>
        </label>

        {selectedCount > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/12 px-2.5 py-1 text-[11px] font-bold text-violet-700">
            {faNumber(selectedCount)} انتخاب‌شده
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              disabled={pending}
              className="rounded-full p-0.5 hover:bg-violet-500/15 disabled:opacity-50"
              aria-label="لغو انتخاب‌ها"
              title="لغو انتخاب‌ها"
            >
              <X className="size-3" />
            </button>
          </span>
        ) : null}

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ms-auto text-red-600"
          disabled={selectedCount === 0 || pending}
          onClick={() => askDelete(Array.from(selected), true)}
        >
          {pendingBulk ? <Loader2 className="animate-spin" /> : <Trash2 />}
          {pendingBulk ? "در حال حذف…" : "حذف انتخاب‌شده‌ها"}
        </Button>
      </div>

      {error && !confirm ? (
        <p
          className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      {message && !error ? (
        <p
          className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700"
          role="status"
        >
          {message}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-10 text-center">
          <Inbox className="size-8 text-slate-300" />
          <p className="text-xs font-semibold text-slate-500">
            هنوز اعلان گروهی ارسال نشده است.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border/60">
          {rows.map((row) => {
            const isSelected = selected.has(row.id);
            const rowPending =
              pending &&
              confirm?.bulk === false &&
              confirm.ids.length === 1 &&
              confirm.ids[0] === row.id;
            return (
              <li
                key={row.id}
                className={cn(
                  "flex items-start gap-2.5 rounded-lg px-1 py-3 transition-colors sm:gap-3 sm:px-2",
                  isSelected && "bg-accent/50"
                )}
              >
                <label className="flex cursor-pointer items-center pt-0.5">
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={() => toggleOne(row.id)}
                    disabled={pending}
                    aria-label={`انتخاب اعلان: ${row.title}`}
                  />
                </label>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-800">{row.title}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {row.courseTitle}
                    {row.groupCodes.length > 0
                      ? ` — گروه ${row.groupCodes.join("، ")}`
                      : ""}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    <span className="font-semibold text-slate-700">
                      {faNumber(row.recipients)} گیرنده
                    </span>
                    {" · "}
                    {row.actorName} · {row.createdAtLabel}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="iconSm"
                  className="shrink-0 text-red-500 hover:bg-red-50 hover:text-red-600"
                  title="حذف اعلان"
                  aria-label={`حذف اعلان گروهی: ${row.title}`}
                  disabled={pending}
                  onClick={() => askDelete([row.id], false)}
                >
                  {rowPending ? <Loader2 className="animate-spin" /> : <Trash2 />}
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <AlertDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => {
          if (!open && !pending) {
            setConfirm(null);
            setError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.bulk
                ? `حذف ${faNumber(confirm.ids.length)} اعلان گروهی انتخاب‌شده`
                : "حذف اعلان گروهی"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.bulk
                ? "اعلان‌های انتخاب‌شده از فهرست اعلان‌های گروهی ارسال‌شده شما حذف می‌شوند. این عمل قابل بازگشت نیست و اعلان‌های صندوق هنرجویان دست‌نخورده می‌ماند."
                : "این اعلان از فهرست اعلان‌های گروهی ارسال‌شده شما حذف می‌شود. این عمل قابل بازگشت نیست و اعلان صندوق هنرجویان دست‌نخورده می‌ماند."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p
              className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>انصراف</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm} disabled={pending}>
              {pending
                ? "در حال حذف…"
                : confirm?.bulk
                  ? "بله، حذف شوند"
                  : "بله، حذف شود"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
