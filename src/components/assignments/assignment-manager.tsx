"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Loader2,
  ShieldAlert,
  Trash2,
} from "lucide-react";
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
import { AssignmentStateBadge } from "@/components/assignments/status-badges";
import { deleteAssignmentsAction } from "@/actions/assignment-management";
import {
  assignmentTotalPages,
  type ManagedAssignmentFilters,
} from "@/lib/assignment-admin-shared";
import { cn, faNumber } from "@/lib/utils";

/**
 * آپدیت ۱۷.۱ — فهرست مدیریت تکالیف با صفحه‌بندی سمت سرور و حذف تکی/گروهی
 *
 * - هر صفحه ۱۰ تکلیف از سرور می‌آید؛ هیچ فهرست کاملی در کلاینت بارگذاری نمی‌شود.
 * - انتخاب همه فقط تکالیف همین صفحه را انتخاب می‌کند.
 * - فیلترها و جست‌وجو در همه لینک‌های صفحه‌بندی حفظ می‌شوند.
 * - حذف با تأییدیه انجام می‌شود؛ تکالیف دارای پاسخ/نمره/سابقه/فایل حذف
 *   نمی‌شوند و دلیل آن گزارش می‌گردد.
 */
export interface ManagedAssignmentRow {
  id: number;
  title: string;
  description: string;
  courseTitle: string;
  creatorName: string | null;
  state: "UPCOMING" | "OPEN" | "CLOSED";
  isActive: boolean;
  isArchived: boolean;
  dueAtLabel: string;
  maxScoreLabel: string;
  submissionsLabel: string;
  pendingLabel: string;
  revisionLabel: string;
  hasLate: boolean;
}

export interface BlockedAssignment {
  id: number;
  title: string;
  reason: string;
}

function pageHref(basePath: string, filters: ManagedAssignmentFilters, page: number) {
  const search = new URLSearchParams();
  const q = filters.q.trim();
  if (q) search.set("q", q);
  if (filters.courseId) search.set("courseId", filters.courseId);
  if (filters.status !== "all") search.set("status", filters.status);
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function AssignmentManager({
  items,
  page,
  totalPages,
  total,
  pageSize,
  basePath,
  filters,
  variant,
}: {
  items: ManagedAssignmentRow[];
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  basePath: string;
  filters: ManagedAssignmentFilters;
  variant: "admin" | "teacher";
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<number[]>([]);
  const [singleTarget, setSingleTarget] = React.useState<ManagedAssignmentRow | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [blocked, setBlocked] = React.useState<BlockedAssignment[]>([]);

  React.useEffect(() => {
    setSelected((prev) => prev.filter((id) => items.some((item) => item.id === id)));
  }, [items]);

  const allSelected = items.length > 0 && selected.length === items.length;
  const someSelected = selected.length > 0 && !allSelected;

  function toggle(id: number) {
    setNotice(null);
    setBlocked([]);
    setSelected((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));
  }

  function toggleAll() {
    setNotice(null);
    setBlocked([]);
    setSelected(allSelected ? [] : items.map((item) => item.id));
  }

  function openSingle(item: ManagedAssignmentRow) {
    setError(null);
    setNotice(null);
    setBlocked([]);
    setSingleTarget(item);
  }

  async function submit(ids: number[], operation: "single" | "bulk") {
    if (pending || ids.length === 0) return;
    setPending(true);
    setError(null);
    setBlocked([]);
    try {
      const result = await deleteAssignmentsAction({ ids, operation });
      setBlocked(result.blocked ?? []);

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
      const newTotalPages = assignmentTotalPages(newTotal);
      if (page > newTotalPages) {
        router.push(pageHref(basePath, filters, newTotalPages));
      } else if (remainingOnPage <= 0 && page > 1) {
        router.push(pageHref(basePath, filters, page - 1));
      } else {
        router.refresh();
      }
    } catch {
      setError("حذف تکلیف ناموفق بود. لطفاً دوباره تلاش کنید.");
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
  const listWrapper =
    variant === "admin"
      ? "overflow-hidden rounded-xl border border-border bg-card shadow-soft"
      : "space-y-2";

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-slate-500" role="status">
          {total === 0
            ? "تکلیفی برای نمایش نیست."
            : `نمایش ${faNumber(from)} تا ${faNumber(to)} از ${faNumber(total)} تکلیف`}
        </p>
      </div>

      {items.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-slate-50/70 px-3 py-2.5">
          <label className="flex cursor-pointer select-none items-center gap-2 text-[11px] font-bold text-slate-600">
            <Checkbox
              checked={allSelected ? true : someSelected ? "indeterminate" : false}
              onCheckedChange={toggleAll}
              disabled={pending}
              aria-label="انتخاب همه تکالیف این صفحه"
            />
            انتخاب همه تکالیف این صفحه
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500">
              {selected.length > 0
                ? `${faNumber(selected.length)} تکلیف انتخاب شده`
                : `${faNumber(items.length)} تکلیف در این صفحه`}
            </span>
            {selected.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  setSelected([]);
                  setNotice(null);
                  setBlocked([]);
                }}
              >
                لغو انتخاب
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={selected.length === 0 || pending}
              onClick={() => {
                setError(null);
                setNotice(null);
                setBlocked([]);
                setBulkOpen(true);
              }}
            >
              {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
              حذف موارد انتخاب‌شده
            </Button>
          </div>
        </div>
      ) : null}

      {notice ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700" role="status">
          {notice}
        </p>
      ) : null}
      {error && !singleTarget && !bulkOpen ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {blocked.length > 0 && !singleTarget && !bulkOpen ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
          <p className="font-bold">گزارش حذف — این تکالیف به دلیل وجود داده وابسته حذف نشدند:</p>
          <ul className="mt-1 space-y-0.5">
            {blocked.slice(0, 10).map((row) => (
              <li key={row.id} className="break-words">
                «{row.title}» — {row.reason}
              </li>
            ))}
            {blocked.length > 10 ? <li>و {faNumber(blocked.length - 10)} مورد دیگر…</li> : null}
          </ul>
          <p className="mt-1">
            برای حفظ سوابق و امتیازهای هنرجویان، این تکالیف باید آرشیو شوند (سیستم آرشیو فعلی).
          </p>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/60 p-6 text-center">
          <ClipboardList className="mx-auto size-6 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-slate-500">
            {total > 0 ? "در این صفحه تکلیفی نیست." : "تکلیفی مطابق فیلتر پیدا نشد."}
          </p>
        </div>
      ) : (
        <div className={listWrapper}>
          <ul className={variant === "admin" ? "divide-y divide-border/70" : "space-y-2"}>
            {items.map((item) => {
              const checked = selected.includes(item.id);
              const detailsHref =
                variant === "admin"
                  ? `/admin/assignments/${item.id}`
                  : `/teacher/assignments/${item.id}`;
              return (
                <li
                  key={item.id}
                  className={cn(
                    "flex min-w-0 items-start gap-2 transition-colors",
                    variant === "admin" ? "p-4" : "rounded-xl border border-border bg-card p-4 shadow-soft",
                    checked ? "bg-violet-50/60" : variant === "admin" ? "hover:bg-violet-50/30" : ""
                  )}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggle(item.id)}
                    disabled={pending}
                    className="mt-1"
                    aria-label={`انتخاب تکلیف «${item.title}»`}
                  />

                  <Link href={detailsHref} className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="break-words text-sm font-bold text-slate-900">{item.title}</span>
                      <AssignmentStateBadge state={item.state} />
                      {!item.isActive ? (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                          غیرفعال
                        </span>
                      ) : null}
                      {variant === "teacher" && item.hasLate ? (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600">
                          ارسال دیرهنگام
                        </span>
                      ) : null}
                    </div>
                    <p className="break-words text-[11px] font-semibold text-violet-500">
                      {item.courseTitle}
                      {variant === "admin" && item.creatorName ? ` — ${item.creatorName}` : ""}
                    </p>
                    {item.description ? (
                      <p className="break-words text-xs text-slate-400">{item.description}</p>
                    ) : null}

                    <div className="grid shrink-0 grid-cols-2 gap-x-5 gap-y-1 pt-1 text-[11px] text-slate-500 sm:grid-cols-4">
                      <div>
                        <span className="block text-[10px] text-slate-400">مهلت</span>
                        <span className="font-semibold">{item.dueAtLabel}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400">سقف</span>
                        <span className="font-semibold">{item.maxScoreLabel}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400">ارسال</span>
                        <span className="font-semibold">{item.submissionsLabel}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400">در انتظار / اصلاح</span>
                        <span className="font-semibold">
                          {item.pendingLabel} / {item.revisionLabel}
                        </span>
                      </div>
                    </div>
                  </Link>

                  <button
                    type="button"
                    onClick={() => openSingle(item)}
                    disabled={pending}
                    className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                    aria-label={`حذف تکلیف «${item.title}»`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {totalPages > 1 ? (
        <nav
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3"
          aria-label="صفحه‌بندی تکالیف"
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
              حذف تکلیف
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm leading-relaxed">
                <p>آیا از حذف دائمی این تکلیف مطمئن هستید؟</p>
                {singleTarget ? (
                  <dl className="space-y-1 rounded-xl bg-slate-50 px-3 py-2.5 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-slate-500">عنوان</dt>
                      <dd className="min-w-0 break-words font-bold text-slate-800">
                        {singleTarget.title}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-slate-500">دوره</dt>
                      <dd className="min-w-0 break-words text-slate-700">{singleTarget.courseTitle}</dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-slate-500">مهلت</dt>
                      <dd className="text-slate-700">{singleTarget.dueAtLabel}</dd>
                    </div>
                  </dl>
                ) : null}
                <p className="text-[12px]">
                  اگر این تکلیف پاسخ، ارزیابی، نمره، سابقه امتیاز یا فایل داشته باشد حذف نمی‌شود و
                  دلیل آن گزارش می‌گردد؛ برای چنین تکالیفی از «آرشیو» استفاده کنید.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700" role="alert">
              {error}
            </p>
          ) : null}
          {blocked.length > 0 ? (
            <ul className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-[11.5px] text-amber-800">
              {blocked.map((row) => (
                <li key={row.id} className="break-words">
                  «{row.title}» — {row.reason}
                </li>
              ))}
            </ul>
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
              {pending ? "در حال حذف…" : "بله، حذف شود"}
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
              حذف گروهی تکالیف
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm leading-relaxed">
                <p>
                  {faNumber(selected.length)} تکلیف انتخاب‌شده حذف می‌شود؛ این عملیات قابل بازگشت
                  نیست.
                </p>
                <ul className="max-h-44 space-y-1 overflow-y-auto rounded-xl bg-slate-50 px-3 py-2.5 text-[11.5px]">
                  {items
                    .filter((item) => selected.includes(item.id))
                    .slice(0, 8)
                    .map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 break-words font-semibold text-slate-700">
                          {item.title}
                        </span>
                        <span className="text-slate-500">{item.courseTitle}</span>
                      </li>
                    ))}
                  {selected.length > 8 ? (
                    <li className="text-slate-500">و {faNumber(selected.length - 8)} تکلیف دیگر…</li>
                  ) : null}
                </ul>
                <p className="text-[12px]">
                  تکالیفی که پاسخ، نمره، سابقه امتیاز یا فایل دارند حذف نمی‌شوند؛ امتیازها،
                  Badgeها و رتبه‌های هنرجویان هرگز تغییر نمی‌کنند.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700" role="alert">
              {error}
            </p>
          ) : null}
          {blocked.length > 0 ? (
            <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg bg-amber-50 px-3 py-2 text-[11.5px] text-amber-800">
              {blocked.map((row) => (
                <li key={row.id} className="break-words">
                  «{row.title}» — {row.reason}
                </li>
              ))}
            </ul>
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
              {pending ? "در حال حذف…" : `بله، ${faNumber(selected.length)} تکلیف حذف شود`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
