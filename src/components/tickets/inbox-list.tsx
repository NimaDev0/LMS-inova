"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, ChevronLeft, LifeBuoy, Loader2, Trash2, UserRound } from "lucide-react";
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
import { TicketStatusBadge } from "@/components/tickets/status-badge";
import { deleteInboxTicketsAction } from "@/actions/ticket-inbox";
import { cn, faNumber } from "@/lib/utils";

/**
 * آپدیت ۱۴ — فهرست صندوق پیام‌ها با انتخاب چندگانه و حذف از صندوق خود کاربر
 *
 * - انتخاب فقط روی پیام‌های همین صفحه اعمال می‌شود (دادهٔ صفحه از سرور می‌آید).
 * - حذف فقط صندوق همین کاربر را تغییر می‌دهد؛ متن پیام‌ها برای دیگران می‌ماند.
 * - اعتبارسنجی، مالکیت و محدودیت تعداد در اکشن سرور انجام می‌شود.
 */
export interface TicketInboxItem {
  id: number;
  href: string;
  subject: string;
  status: string;
  courseTitle: string | null;
  /** نام هنرجو — نمای مدرس و ادمین */
  personName: string | null;
  /** نام مدرس — نمای هنرجو */
  teacherName: string | null;
  avatarInitial: string;
  messagesCount: number;
  updatedLabel: string;
}

export type TicketInboxView = "student" | "teacher" | "admin";

export function TicketInboxList({
  items,
  view,
  basePath,
  filterQuery,
  page,
  pageSize,
  total,
}: {
  items: TicketInboxItem[];
  view: TicketInboxView;
  basePath: string;
  filterQuery: string;
  page: number;
  pageSize: number;
  total: number;
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<number[]>([]);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  // پس از تازه‌سازی صفحه، انتخاب‌ها به پیام‌های موجود محدود می‌شوند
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

  function goToPage(target: number) {
    const params = new URLSearchParams(filterQuery);
    if (target > 1) params.set("page", String(target));
    else params.delete("page");
    const qs = params.toString();
    router.push(qs ? `${basePath}?${qs}` : basePath);
  }

  async function handleDelete(event: React.MouseEvent) {
    event.preventDefault();
    if (pending || selected.length === 0) return;
    setPending(true);
    setError(null);
    try {
      const result = await deleteInboxTicketsAction(selected);
      if (result.error) {
        setError(result.error);
        return;
      }
      const deleted = result.deleted ?? 0;
      setConfirmOpen(false);
      setNotice(result.success ?? null);
      setSelected([]);

      // صفحهٔ جاری ممکن است خالی یا نامعتبر شود؛ به نزدیک‌ترین صفحهٔ معتبر می‌رویم
      const remainingOnPage = items.length - deleted;
      const newTotal = Math.max(0, total - deleted);
      const newTotalPages = Math.max(1, Math.ceil(newTotal / pageSize));
      if (page > newTotalPages) {
        goToPage(newTotalPages);
      } else if (remainingOnPage <= 0 && page > 1) {
        goToPage(page - 1);
      } else {
        router.refresh();
      }
    } catch {
      setError("حذف پیام ناموفق بود. لطفاً دوباره تلاش کنید.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5 shadow-soft">
        <label className="flex cursor-pointer select-none items-center gap-2 text-[11px] font-bold text-muted-foreground">
          <Checkbox
            checked={allSelected ? true : someSelected ? "indeterminate" : false}
            onCheckedChange={toggleAll}
            disabled={pending}
            aria-label="انتخاب همه پیام‌های این صفحه"
          />
          انتخاب همه پیام‌های این صفحه
        </label>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-muted-foreground">
            {selected.length > 0
              ? `${faNumber(selected.length)} پیام انتخاب شده`
              : `${faNumber(items.length)} پیام در این صفحه`}
          </span>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={selected.length === 0 || pending}
            onClick={() => {
              setError(null);
              setConfirmOpen(true);
            }}
          >
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
            حذف از صندوق
          </Button>
        </div>
      </div>

      {notice ? (
        <p className="rounded-lg bg-success/10 px-3 py-2 text-xs font-semibold text-success" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <ul className="grid grid-cols-1 gap-3">
        {items.map((ticket) => {
          const checked = selected.includes(ticket.id);
          return (
            <li
              key={ticket.id}
              className={cn(
                "flex min-w-0 items-center gap-2 rounded-xl border bg-card p-2.5 shadow-soft transition-colors sm:gap-3 sm:p-3",
                checked ? "border-primary/40 bg-accent/40" : "border-border"
              )}
            >
              <Checkbox
                checked={checked}
                onCheckedChange={() => toggle(ticket.id)}
                disabled={pending}
                className="ms-1"
                aria-label={`انتخاب پیام «${ticket.subject}»`}
              />

              <Link
                href={ticket.href}
                className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 transition-colors hover:bg-secondary/40 sm:gap-4"
              >
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-xl font-bold sm:size-11",
                    view === "student"
                      ? "bg-accent text-primary"
                      : view === "teacher"
                        ? "bg-achievement/12 text-achievement"
                        : "bg-primary/10 text-primary"
                  )}
                  aria-hidden="true"
                >
                  {ticket.avatarInitial}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    {view !== "student" && ticket.personName ? (
                      <span className="text-[13px] font-bold text-foreground">{ticket.personName}</span>
                    ) : null}
                    <TicketStatusBadge status={ticket.status} />
                    {ticket.courseTitle ? (
                      <span className="flex max-w-full items-center gap-1 rounded-full bg-surface-inset px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        <BookOpen className="size-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{ticket.courseTitle}</span>
                      </span>
                    ) : null}
                    {view === "student" && ticket.teacherName ? (
                      <span className="flex items-center gap-1 rounded-full bg-info/10 px-2 py-0.5 text-[10px] font-semibold text-info">
                        <UserRound className="size-3 shrink-0" aria-hidden="true" />
                        {ticket.teacherName}
                      </span>
                    ) : null}
                    {view === "admin" ? (
                      <span className="rounded-full bg-info/10 px-2 py-0.5 text-[10px] font-semibold text-info">
                        گیرنده: {ticket.teacherName ?? "—"}
                      </span>
                    ) : null}
                  </span>

                  <span className="mt-1 block break-words text-[13px] font-bold text-foreground">
                    {ticket.subject}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">
                    {faNumber(ticket.messagesCount)} پیام · آخرین فعالیت {ticket.updatedLabel}
                  </span>
                </span>

                <ChevronLeft
                  className="hidden size-5 shrink-0 text-border-strong transition-all group-hover:-translate-x-1 group-hover:text-primary sm:block"
                  aria-hidden="true"
                />
              </Link>
            </li>
          );
        })}
      </ul>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/60 p-6 text-center">
          <LifeBuoy className="mx-auto size-6 text-muted-foreground/60" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-muted-foreground">در این صفحه پیامی نیست.</p>
        </div>
      ) : null}

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(value) => {
          setConfirmOpen(value);
          if (!value) setError(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>حذف از صندوق پیام‌ها</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
                <p>
                  {faNumber(selected.length)} پیام انتخاب‌شده از <b>صندوق شما</b> حذف می‌شود.
                </p>
                <p>
                  مکالمه و متن پیام‌ها برای سایر طرف‌ها و در سوابق سامانه باقی می‌ماند و تنها
                  نمایش آن در صندوق شما پنهان می‌شود. با دریافت پیام جدید، مکالمه دوباره در
                  صندوق شما نمایش داده می‌شود.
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
            <AlertDialogAction onClick={handleDelete} disabled={pending}>
              {pending ? "در حال حذف…" : "بله، از صندوق من حذف شود"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
