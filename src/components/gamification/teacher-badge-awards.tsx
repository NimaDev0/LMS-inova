"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldAlert, Trash2 } from "lucide-react";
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
import { BadgeIcon } from "@/components/gamification/badge-icon";
import { deleteTeacherBadgeAwardsAction } from "@/actions/teacher-badges";
import {
  TEACHER_BADGE_PAGE_SIZE,
  teacherBadgePageHref,
  teacherBadgeTotalPages,
} from "@/lib/teacher-badges-shared";
import { cn, faNumber } from "@/lib/utils";

/**
 * فهرست «آخرین نشان‌های کسب‌شده» در پنل مدرس
 *
 * - داده هر صفحه از سرور می‌آید (۱۰ مورد)؛ این کامپوننت فقط نمایش و تعامل است.
 * - انتخاب چندتایی فقط روی موارد همین صفحه اعمال می‌شود.
 * - حذف تکی و گروهی با تأیید صریح انجام می‌شود و تنها رکورد نشان حذف می‌گردد.
 */
export interface TeacherBadgeAwardItem {
  id: number;
  studentName: string;
  avatar: string | null;
  initial: string;
  badgeId: number;
  badgeTitle: string;
  badgeKind: string;
  iconName: string | null;
  iconKey: string | null;
  awardedLabel: string;
}

export function TeacherBadgeAwards({
  items,
  basePath,
  page,
  total,
  pageSize = TEACHER_BADGE_PAGE_SIZE,
}: {
  items: TeacherBadgeAwardItem[];
  basePath: string;
  page: number;
  total: number;
  pageSize?: number;
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<number[]>([]);
  const [singleTarget, setSingleTarget] = React.useState<TeacherBadgeAwardItem | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  // پس از تازه‌سازی صفحه، انتخاب‌ها به موارد موجود محدود می‌شوند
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

  function openSingle(item: TeacherBadgeAwardItem) {
    setError(null);
    setNotice(null);
    setSingleTarget(item);
  }

  async function submit(ids: number[], operation: "single" | "bulk") {
    if (pending || ids.length === 0) return;
    setPending(true);
    setError(null);
    try {
      const result = await deleteTeacherBadgeAwardsAction({ ids, operation });
      if (result.error) {
        setError(result.error);
        return;
      }

      const deleted = result.deleted ?? 0;
      const remainingOnPage = items.length - deleted;
      setSelected([]);
      setSingleTarget(null);
      setBulkOpen(false);
      setNotice(result.success ?? null);

      const newTotalPages = teacherBadgeTotalPages(Math.max(0, total - deleted));
      if (page > newTotalPages) {
        router.push(teacherBadgePageHref(basePath, newTotalPages));
      } else if (remainingOnPage <= 0 && page > 1) {
        router.push(teacherBadgePageHref(basePath, page - 1));
      } else {
        router.refresh();
      }
    } catch {
      setError("حذف نشان ناموفق بود. لطفاً دوباره تلاش کنید.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      {items.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-inset/60 px-3 py-2.5">
          <label className="flex cursor-pointer select-none items-center gap-2 text-[11px] font-bold text-muted-foreground">
            <Checkbox
              checked={allSelected ? true : someSelected ? "indeterminate" : false}
              onCheckedChange={toggleAll}
              disabled={pending}
              aria-label="انتخاب همه نشان‌های این صفحه"
            />
            انتخاب همه نشان‌های این صفحه
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-muted-foreground">
              {selected.length > 0
                ? `${faNumber(selected.length)} نشان انتخاب شده`
                : `${faNumber(items.length)} نشان در این صفحه`}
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

      <ul className="divide-y divide-border/60">
        {items.map((item) => {
          const checked = selected.includes(item.id);
          return (
            <li
              key={item.id}
              className={cn(
                "flex min-w-0 items-center gap-3 py-2.5 transition-colors",
                checked && "bg-accent/30"
              )}
            >
              <Checkbox
                checked={checked}
                onCheckedChange={() => toggle(item.id)}
                disabled={pending}
                aria-label={`انتخاب نشان «${item.badgeTitle}» هنرجو ${item.studentName}`}
              />
              <span
                className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-gradient text-xs font-bold text-white"
                aria-hidden="true"
              >
                {item.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.avatar} alt="" className="size-full object-cover" width={32} height={32} />
                ) : (
                  item.initial
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-foreground">{item.studentName}</p>
                <p className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                  <BadgeIcon
                    badgeId={item.badgeId}
                    iconKey={item.iconKey}
                    iconName={item.iconName}
                    kind={item.badgeKind}
                    className="size-3.5 shrink-0"
                  />
                  <span className="truncate">{item.badgeTitle}</span>
                </p>
              </div>
              <span className="text-[11px] font-semibold text-muted-foreground">{item.awardedLabel}</span>
              <button
                type="button"
                onClick={() => openSingle(item)}
                disabled={pending}
                className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-50"
                aria-label={`حذف نشان «${item.badgeTitle}» هنرجو ${item.studentName}`}
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>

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
              حذف نشان هنرجو
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm leading-relaxed">
                <p>این نشان از فهرست نشان‌های کسب‌شده حذف می‌شود:</p>
                {singleTarget ? (
                  <dl className="space-y-1 rounded-xl bg-surface-inset px-3 py-2.5 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-muted-foreground">هنرجو</dt>
                      <dd className="min-w-0 break-words font-bold text-foreground">
                        {singleTarget.studentName}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-muted-foreground">نشان</dt>
                      <dd className="min-w-0 break-words text-foreground">{singleTarget.badgeTitle}</dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-muted-foreground">زمان کسب</dt>
                      <dd className="text-foreground">{singleTarget.awardedLabel}</dd>
                    </div>
                  </dl>
                ) : null}
                <p className="text-[12px]">
                  فقط همین رکورد نشان حذف می‌شود؛ اطلاعات هنرجو، امتیازها، تکالیف، رتبه‌بندی و
                  سایر سوابق آموزشی تغییری نمی‌کند.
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
              حذف گروهی نشان‌ها
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm leading-relaxed">
                <p>{faNumber(selected.length)} نشان انتخاب‌شده حذف می‌شود.</p>
                <ul className="max-h-44 space-y-1 overflow-y-auto rounded-xl bg-surface-inset px-3 py-2.5 text-[11.5px]">
                  {items
                    .filter((item) => selected.includes(item.id))
                    .slice(0, 8)
                    .map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 break-words font-semibold text-foreground">
                          {item.badgeTitle} — {item.studentName}
                        </span>
                        <span className="text-muted-foreground">{item.awardedLabel}</span>
                      </li>
                    ))}
                  {selected.length > 8 ? (
                    <li className="text-muted-foreground">
                      و {faNumber(selected.length - 8)} نشان دیگر…
                    </li>
                  ) : null}
                </ul>
                <p className="text-[12px]">
                  فقط رکوردهای نشان انتخاب‌شده حذف می‌شوند؛ اطلاعات هنرجو، امتیازها، تکالیف،
                  رتبه‌بندی و سایر سوابق آموزشی تغییری نمی‌کند.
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
              {pending ? "در حال حذف…" : `بله، ${faNumber(selected.length)} نشان حذف شود`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
