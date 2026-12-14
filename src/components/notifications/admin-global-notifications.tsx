"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import {
  Bell,
  CheckCheck,
  Inbox,
  Mail,
  MailOpen,
  ShieldAlert,
  Trash2,
  Users,
  X,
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
import {
  deleteGlobalNotificationsAction,
  markGlobalNotificationsReadAction,
} from "@/actions/notifications";
import { cn, faNumber, formatJalaliDateTime } from "@/lib/utils";
import { notificationTypeLabel } from "@/lib/validation";

export interface GlobalNotificationRow {
  id: number;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAtISO: string;
  userName: string;
  roleLabel: string;
  roleTone: string;
}

type Scope = "selected" | "all" | "read" | "unread";

interface ConfirmState {
  scope: Scope;
  ids?: number[];
  title: string;
  description: string;
  confirmText: string;
  /** حذف سراسری در دو مرحله تأیید می‌شود */
  staged: boolean;
}

/**
 * مدیریت سراسری اعلان‌های همه کاربران — فقط برای ادمین.
 *
 * - هر ردیف Notification متعلق به یک دریافت‌کننده است؛ حذف فقط همان ردیف‌ها را
 *   هدف می‌گیرد و اعلان دیگران یا داده منبع را تغییر نمی‌دهد.
 * - مجوزسنجی و اعتبارسنجی شناسه‌ها در Server Action و لایه داده انجام می‌شود.
 */
export function AdminGlobalNotifications({
  items,
  totals,
}: {
  items: GlobalNotificationRow[];
  totals: { all: number; unread: number; read: number };
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  const [confirm, setConfirm] = React.useState<ConfirmState | null>(null);
  const [stage, setStage] = React.useState<1 | 2>(1);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selectedCount = selected.size;
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));

  // شناسه‌های حذف‌شده از انتخاب خارج می‌شوند تا وضعیت با رفرش هم‌گام بماند
  React.useEffect(() => {
    setSelected((current) => {
      const validIds = new Set(items.map((item) => item.id));
      const next = new Set(Array.from(current).filter((id) => validIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [items]);

  function toggleOne(id: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(items.map((item) => item.id)));
  }

  function openConfirm(state: ConfirmState) {
    setError(null);
    setMessage(null);
    setStage(1);
    setConfirm(state);
  }

  function runDelete() {
    if (!confirm) return;
    const payload = confirm;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await deleteGlobalNotificationsAction({
        scope: payload.scope,
        ids: payload.ids,
      });
      if (result.error) {
        setError(result.error);
        setStage(1);
        return;
      }
      setConfirm(null);
      setStage(1);
      setSelected(new Set());
      setMessage(result.success ?? "اعلان‌ها حذف شدند.");
      router.refresh();
    });
  }

  function runMarkRead() {
    if (selectedCount === 0) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await markGlobalNotificationsReadAction(Array.from(selected));
      if (result.error) {
        setError(result.error);
        return;
      }
      setSelected(new Set());
      setMessage(result.success ?? "اعلان‌های انتخاب‌شده خوانده‌شده شدند.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {/* ---------- نوار ابزار مدیریت سراسری ---------- */}
      <div className="rounded-2xl border border-border bg-card p-3 shadow-soft">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1">
            <Checkbox
              checked={allSelected}
              onCheckedChange={toggleAll}
              disabled={items.length === 0}
              aria-label="انتخاب همه اعلان‌های این صفحه"
            />
            <span className="text-xs font-bold text-foreground">انتخاب همه این صفحه</span>
          </label>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-inset px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
            <Users className="size-3.5" />
            کل سامانه: {faNumber(totals.all)} — {faNumber(totals.unread)} خوانده‌نشده
          </span>

          {selectedCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/12 px-2.5 py-1 text-[11px] font-bold text-violet-700">
              {faNumber(selectedCount)} انتخاب‌شده
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="rounded-full p-0.5 hover:bg-violet-500/15"
                aria-label="لغو انتخاب‌ها"
                title="لغو انتخاب‌ها"
              >
                <X className="size-3" />
              </button>
            </span>
          ) : null}

          <div className="ms-auto flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={selectedCount === 0 || pending}
              onClick={runMarkRead}
              title="علامت‌گذاری اعلان‌های انتخاب‌شده به‌عنوان خوانده‌شده"
            >
              <CheckCheck />
              خوانده‌شده کردن انتخاب‌شده‌ها
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-red-600"
              disabled={selectedCount === 0 || pending}
              onClick={() =>
                openConfirm({
                  scope: "selected",
                  ids: Array.from(selected),
                  title: `حذف ${faNumber(selectedCount)} اعلان انتخاب‌شده`,
                  description:
                    "اعلان‌های انتخاب‌شده از صندوق دریافت‌کنندگان خودشان حذف می‌شوند. اعلان سایر کاربران و داده‌های اصلی سامانه (دوره، جلسه، تکلیف، حضور و غیاب، مکاتبات) دست‌نخورده می‌مانند.",
                  confirmText: "بله، حذف شوند",
                  staged: false,
                })
              }
            >
              <Trash2 />
              حذف انتخاب‌شده‌ها
            </Button>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2">
          <span className="me-1 inline-flex items-center gap-1 text-[11px] font-bold text-muted-foreground">
            <ShieldAlert className="size-3.5 text-destructive" />
            عملیات سراسری روی همه کاربران:
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-red-600"
            disabled={totals.unread === 0 || pending}
            onClick={() =>
              openConfirm({
                scope: "unread",
                title: "حذف تمام اعلان‌های خوانده‌نشده",
                description: `تمام ${faNumber(
                  totals.unread
                )} اعلان خوانده‌نشده همه کاربران (ادمین، مدرس و هنرجو) حذف می‌شود. اعلان‌های خوانده‌شده و اطلاعات اصلی سامانه تغییری نمی‌کنند.`,
                confirmText: "ادامه",
                staged: true,
              })
            }
          >
            <Mail />
            حذف تمام اعلان‌های خوانده‌نشده
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-red-600"
            disabled={totals.read === 0 || pending}
            onClick={() =>
              openConfirm({
                scope: "read",
                title: "حذف تمام اعلان‌های خوانده‌شده",
                description: `تمام ${faNumber(
                  totals.read
                )} اعلان خوانده‌شده همه کاربران حذف می‌شود. اعلان‌های خوانده‌نشده دست‌نخورده می‌مانند.`,
                confirmText: "ادامه",
                staged: true,
              })
            }
          >
            <MailOpen />
            حذف تمام اعلان‌های خوانده‌شده
          </Button>

          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={totals.all === 0 || pending}
            onClick={() =>
              openConfirm({
                scope: "all",
                title: "حذف تمام اعلان‌های سامانه",
                description: `تمام ${faNumber(
                  totals.all
                )} اعلان همه کاربران — خوانده‌شده و خوانده‌نشده — برای همیشه حذف می‌شود. این عمل قابل بازگشت نیست.`,
                confirmText: "ادامه",
                staged: true,
              })
            }
          >
            <Trash2 />
            حذف تمام اعلان‌ها
          </Button>
        </div>

        {error ? (
          <p
            className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        {message && !error ? (
          <p
            className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700"
            role="status"
          >
            {message}
          </p>
        ) : null}
      </div>

      {/* ---------- فهرست اعلان‌های همه کاربران ---------- */}
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-10 text-center">
          <Inbox className="size-8 text-slate-300" />
          <p className="text-xs font-semibold text-slate-500">
            اعلانی مطابق فیلترهای فعلی پیدا نشد.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
          <ul className="divide-y divide-border/70">
            {items.map((item) => {
              const isSelected = selected.has(item.id);
              return (
                <li
                  key={item.id}
                  className={cn(
                    "flex items-start gap-2.5 px-3 py-3 transition-colors sm:gap-3 sm:px-4",
                    !item.isRead && "bg-violet-50/40",
                    isSelected && "bg-accent/50"
                  )}
                >
                  <label className="flex cursor-pointer items-center pt-0.5">
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => toggleOne(item.id)}
                      aria-label={`انتخاب اعلان: ${item.title}`}
                    />
                  </label>

                  <span
                    className={cn(
                      "mt-2 size-2 shrink-0 rounded-full",
                      item.isRead ? "bg-slate-200" : "bg-violet-500"
                    )}
                    aria-hidden="true"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-bold text-slate-800">{item.title}</p>
                    {item.body ? (
                      <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">
                        {item.body}
                      </p>
                    ) : null}
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">
                        <Users className="size-3" />
                        {item.userName}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-bold",
                          item.roleTone
                        )}
                      >
                        {item.roleLabel}
                      </span>
                      <span className="rounded-full bg-violet-50 px-2 py-0.5 font-semibold text-violet-600">
                        {notificationTypeLabel(item.type)}
                      </span>
                      <span>{formatJalaliDateTime(item.createdAtISO)}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 font-bold",
                          item.isRead
                            ? "bg-slate-100 text-slate-500"
                            : "bg-amber-50 text-amber-700"
                        )}
                      >
                        {item.isRead ? "خوانده‌شده" : "جدید"}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      title="حذف این اعلان"
                      aria-label="حذف این اعلان"
                      className="text-red-500 hover:bg-red-50 hover:text-red-600"
                      disabled={pending}
                      onClick={() =>
                        openConfirm({
                          scope: "selected",
                          ids: [item.id],
                          title: "حذف اعلان",
                          description: `این اعلان فقط از صندوق «${item.userName}» حذف می‌شود و اعلان سایر کاربران یا داده‌های اصلی سامانه تغییری نمی‌کند.`,
                          confirmText: "بله، حذف شود",
                          staged: false,
                        })
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {items.length > 0 ? (
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Bell className="size-3.5" />
          با کلیک روی نشان انتخاب، اعلان‌های چند کاربر مختلف را هم می‌توانید یک‌جا مدیریت کنید.
        </p>
      ) : null}

      {/* ---------- تأیید مرحله‌ای حذف ---------- */}
      <AlertDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => {
          if (!open && !pending) {
            setConfirm(null);
            setStage(1);
            setError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert
                className={cn(
                  "size-5",
                  confirm?.staged ? "text-destructive" : "text-primary"
                )}
              />
              {stage === 2 ? "تأیید نهایی حذف سراسری" : confirm?.title}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {stage === 2
                ? `این عملیات ${faNumber(
                    confirm?.scope === "unread"
                      ? totals.unread
                      : confirm?.scope === "read"
                        ? totals.read
                        : totals.all
                  )} اعلان را برای همیشه حذف می‌کند و قابل بازگشت نیست. اعلان‌های سایر دامنه‌ها و اطلاعات اصلی سامانه حفظ می‌شوند.`
                : confirm?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {stage === 2 ? (
            <div className="rounded-xl bg-red-50 px-3 py-2 text-[11px] font-semibold leading-relaxed text-red-700">
              تعداد دقیق رکوردهای هدف:{" "}
              {faNumber(
                confirm?.scope === "unread"
                  ? totals.unread
                  : confirm?.scope === "read"
                    ? totals.read
                    : totals.all
              )}{" "}
              اعلان. پس از اجرا، این تعداد در Audit Log ثبت می‌شود.
            </div>
          ) : null}

          {error ? (
            <p
              className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>
              {stage === 2 ? "بازگشت" : "انصراف"}
            </AlertDialogCancel>
            {stage === 1 && confirm?.staged ? (
              <AlertDialogAction
                disabled={pending}
                onClick={(event) => {
                  event.preventDefault();
                  setStage(2);
                }}
              >
                ادامه و تأیید نهایی
              </AlertDialogAction>
            ) : (
              <AlertDialogAction
                disabled={pending}
                onClick={(event) => {
                  event.preventDefault();
                  runDelete();
                }}
              >
                {pending
                  ? "در حال حذف…"
                  : stage === 2
                    ? "بله، برای همیشه حذف شود"
                    : confirm?.confirmText}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
