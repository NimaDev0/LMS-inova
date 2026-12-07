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
import { deleteAuditLogsAction } from "@/actions/audit-log";
import { auditLogPageHref, auditLogTotalPages } from "@/lib/audit-log-shared";
import { cn, faNumber } from "@/lib/utils";

/**
 * آپدیت ۱۵ — فهرست Audit Log گیمیفیکیشن با صفحه‌بندی سمت سرور و حذف دائمی
 *
 * - دادهٔ هر صفحه از سرور می‌آید (۱۰ رکورد)؛ این کامپوننت فقط نمایش و تعامل است.
 * - انتخاب فقط روی رکوردهای همین صفحه اعمال می‌شود.
 * - حذف تکی و گروهی با تأیید صریح و نمایش مشخصات رکورد(ها) انجام می‌شود.
 * - پس از حذف، صفحه/شمارنده‌ها دوباره از سرور خوانده می‌شوند و اگر صفحه خالی شد
 *   کاربر به آخرین صفحه معتبر منتقل می‌شود.
 */
export interface AuditLogItem {
  id: number;
  actionLabel: string;
  actorName: string;
  entityLabel: string;
  createdAtLabel: string;
}

function pageHref(basePath: string, page: number): string {
  return auditLogPageHref(basePath, page);
}

export function AuditLogPanel({
  items,
  page,
  totalPages,
  total,
  pageSize,
  basePath,
}: {
  items: AuditLogItem[];
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  basePath: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<number[]>([]);
  const [singleTarget, setSingleTarget] = React.useState<AuditLogItem | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  // پس از تازه‌سازی صفحه، انتخاب‌ها به رکوردهای موجود محدود می‌شوند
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

  function openSingle(item: AuditLogItem) {
    setError(null);
    setNotice(null);
    setSingleTarget(item);
  }

  async function submit(ids: number[], operation: "single" | "bulk") {
    if (pending || ids.length === 0) return;
    setPending(true);
    setError(null);
    try {
      const result = await deleteAuditLogsAction({ ids, operation });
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
      const newTotalPages = auditLogTotalPages(newTotal);
      if (page > newTotalPages) {
        router.push(pageHref(basePath, newTotalPages));
      } else if (remainingOnPage <= 0 && page > 1) {
        router.push(pageHref(basePath, page - 1));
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
    <div className="space-y-3">
      <p className="text-[11px] font-semibold text-muted-foreground" role="status">
        {total === 0
          ? "سابقه‌ای برای نمایش نیست."
          : `نمایش ${faNumber(from)} تا ${faNumber(to)} از ${faNumber(total)} سابقه تغییر`}
      </p>

      {items.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-inset/60 px-3 py-2.5">
          <label className="flex cursor-pointer select-none items-center gap-2 text-[11px] font-bold text-muted-foreground">
            <Checkbox
              checked={allSelected ? true : someSelected ? "indeterminate" : false}
              onCheckedChange={toggleAll}
              disabled={pending}
              aria-label="انتخاب همه رکوردهای این صفحه"
            />
            انتخاب همه رکوردهای این صفحه
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-muted-foreground">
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
        <p className="rounded-lg bg-success/10 px-3 py-2 text-xs font-semibold text-success" role="status">
          {notice}
        </p>
      ) : null}
      {error && !singleTarget && !bulkOpen ? (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/60 p-6 text-center">
          <History className="mx-auto size-6 text-muted-foreground/60" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-muted-foreground">
            {total > 0 ? "در این صفحه سابقه‌ای نیست." : "تغییری ثبت نشده است."}
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => {
            const checked = selected.includes(item.id);
            return (
              <li
                key={item.id}
                className={cn(
                  "flex min-w-0 items-start gap-2 rounded-xl border bg-card px-3 py-2.5 transition-colors",
                  checked ? "border-primary/40 bg-accent/40" : "border-border"
                )}
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={() => toggle(item.id)}
                  disabled={pending}
                  className="mt-1"
                  aria-label={`انتخاب سابقه «${item.actionLabel}»`}
                />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[12.5px] font-bold leading-snug text-foreground">
                    {item.actionLabel}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] font-medium text-muted-foreground">
                    <span className="break-words">{item.actorName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.entityLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.createdAtLabel}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openSingle(item)}
                  disabled={pending}
                  className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-50"
                  aria-label={`حذف سابقه «${item.actionLabel}»`}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {totalPages > 1 ? (
        <nav
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3"
          aria-label="صفحه‌بندی سابقه تغییرات"
        >
          <p className="text-[11px] font-semibold text-muted-foreground">
            صفحه {faNumber(page)} از {faNumber(totalPages)}
          </p>
          <div className="flex flex-wrap items-center gap-1">
            {page > 1 ? (
              <Link
                href={pageHref(basePath, page - 1)}
                className={cn(stepClass, "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary")}
                aria-label="صفحه قبل"
                rel="prev"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            ) : (
              <span
                className={cn(stepClass, "border-border/60 bg-surface-inset text-muted-foreground/50")}
                aria-disabled="true"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </span>
            )}

            {pageItems.map((item, index) =>
              item === "gap" ? (
                <span key={`gap-${index}`} className="px-1 text-xs text-muted-foreground" aria-hidden="true">
                  …
                </span>
              ) : (
                <Link
                  key={item}
                  href={pageHref(basePath, item)}
                  aria-current={item === page ? "page" : undefined}
                  aria-label={`صفحه ${faNumber(item)}`}
                  className={cn(
                    stepClass,
                    item === page
                      ? "border-transparent bg-brand-gradient text-white shadow-sm"
                      : "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary"
                  )}
                >
                  {faNumber(item)}
                </Link>
              )
            )}

            {page < totalPages ? (
              <Link
                href={pageHref(basePath, page + 1)}
                className={cn(stepClass, "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary")}
                aria-label="صفحه بعد"
                rel="next"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Link>
            ) : (
              <span
                className={cn(stepClass, "border-border/60 bg-surface-inset text-muted-foreground/50")}
                aria-disabled="true"
              >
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
                  <dl className="space-y-1 rounded-xl bg-surface-inset px-3 py-2.5 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-muted-foreground">نوع تغییر</dt>
                      <dd className="min-w-0 break-words font-bold text-foreground">
                        {singleTarget.actionLabel}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-muted-foreground">ثبت‌کننده</dt>
                      <dd className="min-w-0 break-words text-foreground">{singleTarget.actorName}</dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-muted-foreground">حوزه</dt>
                      <dd className="text-foreground">{singleTarget.entityLabel}</dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-muted-foreground">زمان ثبت</dt>
                      <dd className="text-foreground">{singleTarget.createdAtLabel}</dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-muted-foreground">شناسه رکورد</dt>
                      <dd className="tabular-nums text-foreground" dir="ltr">
                        #{singleTarget.id}
                      </dd>
                    </div>
                  </dl>
                ) : null}
                <p className="text-[12px]">
                  داده‌های اصلی گیمیفیکیشن (امتیازها، Badgeها، مسابقات و تکالیف) دست‌نخورده
                  می‌مانند و عملیات در سابقه مستقل ثبت می‌شود.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive" role="alert">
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
              {pending ? "در حال حذف…" : "بله، دائمی حذف شود"}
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
                  {faNumber(selected.length)} رکورد انتخاب‌شده به‌صورت <b>دائمی</b> حذف
                  می‌شود؛ این عملیات قابل بازگشت نیست.
                </p>
                <ul className="max-h-44 space-y-1 overflow-y-auto rounded-xl bg-surface-inset px-3 py-2.5 text-[11.5px]">
                  {items
                    .filter((item) => selected.includes(item.id))
                    .slice(0, 8)
                    .map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 break-words font-semibold text-foreground">
                          {item.actionLabel}
                        </span>
                        <span className="text-muted-foreground">{item.createdAtLabel}</span>
                      </li>
                    ))}
                  {selected.length > 8 ? (
                    <li className="text-muted-foreground">
                      و {faNumber(selected.length - 8)} رکورد دیگر…
                    </li>
                  ) : null}
                </ul>
                <p className="text-[12px]">
                  فقط همین رکوردهای سابقه حذف می‌شوند؛ داده‌های اصلی گیمیفیکیشن تغییری
                  نمی‌کنند و عملیات در سابقه مستقل (غیرقابل حذف از این بخش) ثبت می‌شود.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive" role="alert">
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
              {pending
                ? "در حال حذف…"
                : `بله، ${faNumber(selected.length)} رکورد دائمی حذف شود`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
