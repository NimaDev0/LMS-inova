"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, History, Loader2, ShieldAlert, Trash2 } from "lucide-react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { deleteAttendanceAuditLogsAction } from "@/actions/attendance-audit-log";
import {
  attendanceAuditTotalPages,
  type AttendanceAuditFilters,
} from "@/lib/attendance-audit-shared";
import { cn, faNumber } from "@/lib/utils";

/**
 * آپدیت ۱۷.۱ — فهرست Audit Log حضور و غیاب با صفحه‌بندی سمت سرور
 *
 * - هر صفحه ۱۰ رکورد از سرور می‌آید؛ هیچ فهرست کاملی در کلاینت بارگذاری نمی‌شود.
 * - انتخاب همه فقط رکوردهای همین صفحه را انتخاب می‌کند.
 * - فیلترها و جست‌وجو در همه لینک‌های صفحه‌بندی حفظ می‌شوند.
 * - حذف تکی/گروهی فقط سابقه را پاک می‌کند؛ وضعیت حضور هنرجو و جلسات دست‌نخورده می‌ماند.
 */
export interface AttendanceAuditItemView {
  id: number;
  actionLabel: string;
  actorName: string;
  actorRole: string;
  studentName: string | null;
  statusChangeLabel: string;
  details: string;
  createdAtLabel: string;
}

function pageHref(basePath: string, filters: AttendanceAuditFilters, page: number) {
  const search = new URLSearchParams();
  const aq = filters.aq?.trim();
  if (aq) search.set("aq", aq);
  if (filters.courseId) search.set("courseId", filters.courseId);
  if (filters.sessionId) search.set("sessionId", filters.sessionId);
  if (filters.status) search.set("status", filters.status);
  if (page > 1) search.set("auditPage", String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function AttendanceAuditLogPanel({
  items,
  page,
  totalPages,
  total,
  pageSize,
  basePath,
  filters,
}: {
  items: AttendanceAuditItemView[];
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  basePath: string;
  filters: AttendanceAuditFilters;
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<number[]>([]);
  const [singleTarget, setSingleTarget] = React.useState<AttendanceAuditItemView | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    setSelected((prev) => prev.filter((id) => items.some((item) => item.id === id)));
  }, [items]);

  const allSelected = items.length > 0 && selected.length === items.length;
  const someSelected = selected.length > 0 && !allSelected;

  function toggle(id: number) {
    setNotice(null);
    setSelected((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));
  }

  function toggleAll() {
    setNotice(null);
    setSelected(allSelected ? [] : items.map((item) => item.id));
  }

  function openSingle(item: AttendanceAuditItemView) {
    setError(null);
    setNotice(null);
    setSingleTarget(item);
  }

  async function submit(ids: number[], operation: "single" | "bulk") {
    if (pending || ids.length === 0) return;
    setPending(true);
    setError(null);
    try {
      const result = await deleteAttendanceAuditLogsAction({ ids, operation });
      if (result.error) {
        setError(result.error);
        return;
      }

      const deleted = result.deleted ?? 0;
      const remainingOnPage = items.length - ids.length;
      setSelected([]);
      setSingleTarget(null);
      setBulkOpen(false);
      setNotice(result.success ?? null);

      const newTotal = Math.max(0, total - deleted);
      const newTotalPages = attendanceAuditTotalPages(newTotal);
      if (page > newTotalPages) {
        router.push(pageHref(basePath, filters, newTotalPages));
      } else if (remainingOnPage <= 0 && page > 1) {
        router.push(pageHref(basePath, filters, page - 1));
      } else {
        router.refresh();
      }
    } catch {
      setError("حذف سابقه ناموفق بود. لطفاً دوباره تلاش کنید.");
    } finally {
      setPending(false);
    }
  }

  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  const visiblePages = new Set<number>([1, totalPages, page - 1, page, page + 1]);
  const pageItems: (number | "gap")[] = [];
  for (let index = 1; index <= totalPages; index++) {
    if (visiblePages.has(index)) pageItems.push(index);
    else if (pageItems[pageItems.length - 1] !== "gap") pageItems.push("gap");
  }

  const stepClass =
    "flex size-9 items-center justify-center rounded-lg border px-2 text-xs font-bold transition-colors";

  return (
    <div className="min-w-0 space-y-3">
      <p className="px-4 pt-3 text-[11px] font-semibold text-slate-500" role="status">
        {total === 0
          ? "سابقه‌ای برای نمایش نیست."
          : `نمایش ${faNumber(from)} تا ${faNumber(to)} از ${faNumber(total)} سابقه تغییر`}
      </p>

      {items.length > 0 ? (
        <div className="mx-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-slate-50/70 px-3 py-2.5">
          <label className="flex cursor-pointer select-none items-center gap-2 text-[11px] font-bold text-slate-600">
            <Checkbox
              checked={allSelected ? true : someSelected ? "indeterminate" : false}
              onCheckedChange={toggleAll}
              disabled={pending}
              aria-label="انتخاب همه رکوردهای این صفحه"
            />
            انتخاب همه رکوردهای این صفحه
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500">
              {selected.length > 0
                ? `${faNumber(selected.length)} رکورد انتخاب شده`
                : `${faNumber(items.length)} رکورد در این صفحه`}
            </span>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={selected.length === 0 || pending}
              onClick={() => {
                setError(null);
                setNotice(null);
                setBulkOpen(true);
              }}
            >
              {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
              حذف گروهی
            </Button>
          </div>
        </div>
      ) : null}

      {notice ? (
        <p className="mx-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700" role="status">
          {notice}
        </p>
      ) : null}
      {error && !singleTarget && !bulkOpen ? (
        <p className="mx-4 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <div className="mx-4 mb-4 rounded-xl border border-dashed border-border bg-card/60 p-6 text-center">
          <History className="mx-auto size-6 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-slate-500">
            {total > 0 ? "در این صفحه سابقه‌ای نیست." : "هنوز تغییری در سیستم حضور و غیاب ثبت نشده است."}
          </p>
        </div>
      ) : (
        <>
          {/* دسکتاپ: جدول با انتخاب چندگانه */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allSelected ? true : someSelected ? "indeterminate" : false}
                      onCheckedChange={toggleAll}
                      disabled={pending}
                      aria-label="انتخاب همه رکوردهای این صفحه"
                    />
                  </TableHead>
                  <TableHead>زمان</TableHead>
                  <TableHead>کاربر</TableHead>
                  <TableHead>عملیات</TableHead>
                  <TableHead>هنرجو</TableHead>
                  <TableHead>تغییر وضعیت</TableHead>
                  <TableHead>توضیح</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">حذف</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => {
                  const checked = selected.includes(item.id);
                  return (
                    <TableRow key={item.id} className={checked ? "bg-violet-50/60" : undefined}>
                      <TableCell>
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggle(item.id)}
                          disabled={pending}
                          aria-label={`انتخاب سابقه «${item.actionLabel}»`}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-slate-500">
                        {item.createdAtLabel}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {item.actorName}
                        <span className="ms-1 text-[10px] text-slate-400">({item.actorRole})</span>
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-slate-700">
                        {item.actionLabel}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {item.studentName ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs text-slate-500">{item.statusChangeLabel}</TableCell>
                      <TableCell className="max-w-56 text-[11px] text-slate-400">
                        {item.details || "—"}
                      </TableCell>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => openSingle(item)}
                          disabled={pending}
                          className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                          aria-label={`حذف سابقه «${item.actionLabel}»`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* موبایل: چیدمان کارتی */}
          <ul className="divide-y divide-border/70 md:hidden">
            {items.map((item) => {
              const checked = selected.includes(item.id);
              return (
                <li
                  key={item.id}
                  className={cn("flex min-w-0 items-start gap-2 px-4 py-3", checked && "bg-violet-50/60")}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggle(item.id)}
                    disabled={pending}
                    className="mt-0.5"
                    aria-label={`انتخاب سابقه «${item.actionLabel}»`}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="break-words text-xs font-bold text-slate-700">
                      {item.actionLabel}
                      {item.studentName ? ` — ${item.studentName}` : ""}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                      <span className="break-words">
                        {item.actorName} ({item.actorRole})
                      </span>
                      <span>{item.createdAtLabel}</span>
                    </p>
                    {item.statusChangeLabel !== "—" ? (
                      <p className="text-[11px] text-slate-500">{item.statusChangeLabel}</p>
                    ) : null}
                    {item.details ? (
                      <p className="break-words text-[11px] leading-relaxed text-slate-400">
                        {item.details}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => openSingle(item)}
                    disabled={pending}
                    className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                    aria-label={`حذف سابقه «${item.actionLabel}»`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {totalPages > 1 ? (
        <nav
          className="mx-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 py-3"
          aria-label="صفحه‌بندی سابقه تغییرات حضور و غیاب"
        >
          <p className="text-[11px] font-semibold text-slate-500">
            صفحه {faNumber(page)} از {faNumber(totalPages)}
          </p>
          <div className="flex flex-wrap items-center gap-1">
            {page > 1 ? (
              <Link
                href={pageHref(basePath, filters, page - 1)}
                className={cn(stepClass, "border-border bg-card text-slate-700 hover:border-violet-300 hover:text-violet-600")}
                aria-label="صفحه قبل"
                rel="prev"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            ) : (
              <span className={cn(stepClass, "border-border/60 bg-slate-50 text-slate-300")} aria-disabled="true">
                <ChevronRight className="size-4" aria-hidden="true" />
              </span>
            )}

            {pageItems.map((item, index) =>
              item === "gap" ? (
                <span key={`gap-${index}`} className="px-1 text-xs text-slate-400" aria-hidden="true">
                  …
                </span>
              ) : (
                <Link
                  key={item}
                  href={pageHref(basePath, filters, item)}
                  aria-current={item === page ? "page" : undefined}
                  aria-label={`صفحه ${faNumber(item)}`}
                  className={cn(
                    stepClass,
                    item === page
                      ? "border-transparent bg-violet-600 text-white shadow-sm"
                      : "border-border bg-card text-slate-700 hover:border-violet-300 hover:text-violet-600"
                  )}
                >
                  {faNumber(item)}
                </Link>
              )
            )}

            {page < totalPages ? (
              <Link
                href={pageHref(basePath, filters, page + 1)}
                className={cn(stepClass, "border-border bg-card text-slate-700 hover:border-violet-300 hover:text-violet-600")}
                aria-label="صفحه بعد"
                rel="next"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Link>
            ) : (
              <span className={cn(stepClass, "border-border/60 bg-slate-50 text-slate-300")} aria-disabled="true">
                <ChevronLeft className="size-4" aria-hidden="true" />
              </span>
            )}
          </div>
        </nav>
      ) : null}

      {/* تأیید حذف تکی */}
      <AlertDialog
        open={Boolean(singleTarget)}
        onOpenChange={(value) => {
          if (!value) {
            setSingleTarget(null);
            setError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-destructive" aria-hidden="true" />
              حذف دائمی سابقه تغییر
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm leading-relaxed">
                <p>این سابقه برای همیشه حذف می‌شود و قابل بازگشت نیست:</p>
                {singleTarget ? (
                  <dl className="space-y-1 rounded-xl bg-slate-50 px-3 py-2.5 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-slate-500">نوع تغییر</dt>
                      <dd className="min-w-0 break-words font-bold text-slate-800">
                        {singleTarget.actionLabel}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-slate-500">ثبت‌کننده</dt>
                      <dd className="min-w-0 break-words text-slate-700">{singleTarget.actorName}</dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-slate-500">زمان ثبت</dt>
                      <dd className="text-slate-700">{singleTarget.createdAtLabel}</dd>
                    </div>
                  </dl>
                ) : null}
                <p className="text-[12px]">
                  وضعیت حضور و غیاب هنرجویان، جلسات و سوابق اصلی حذف یا تغییر نمی‌کنند و عملیات در
                  سابقه مستقل ثبت می‌شود.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700" role="alert">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                if (singleTarget) void submit([singleTarget.id], "single");
              }}
            >
              {pending ? "در حال حذف…" : "بله، این سابقه حذف شود"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* تأیید حذف گروهی */}
      <AlertDialog
        open={bulkOpen}
        onOpenChange={(value) => {
          setBulkOpen(value);
          if (!value) setError(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-destructive" aria-hidden="true" />
              حذف گروهی سابقه تغییرات
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm leading-relaxed">
                <p>
                  {faNumber(selected.length)} رکورد انتخاب‌شده به‌صورت <b>دائمی</b> حذف می‌شود؛ این
                  عملیات قابل بازگشت نیست.
                </p>
                <ul className="max-h-44 space-y-1 overflow-y-auto rounded-xl bg-slate-50 px-3 py-2.5 text-[11.5px]">
                  {items
                    .filter((item) => selected.includes(item.id))
                    .slice(0, 8)
                    .map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 break-words font-semibold text-slate-700">
                          {item.actionLabel}
                        </span>
                        <span className="text-slate-500">{item.createdAtLabel}</span>
                      </li>
                    ))}
                  {selected.length > 8 ? (
                    <li className="text-slate-500">و {faNumber(selected.length - 8)} رکورد دیگر…</li>
                  ) : null}
                </ul>
                <p className="text-[12px]">
                  فقط همین رکوردهای سابقه حذف می‌شوند؛ وضعیت حضور هنرجویان، جلسات و خروجی‌های اصلی
                  تغییری نمی‌کنند.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700" role="alert">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending || selected.length === 0}
              onClick={(event) => {
                event.preventDefault();
                void submit(selected, "bulk");
              }}
            >
              {pending ? "در حال حذف…" : `بله، ${faNumber(selected.length)} رکورد حذف شود`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
