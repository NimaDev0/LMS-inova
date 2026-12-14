"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import {
  Bell,
  CheckCheck,
  Inbox,
  MailOpen,
  Mail,
  Trash2,
  X,
  ShieldAlert,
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
  deleteAdminNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/actions/notifications";
import type { InboxItem } from "@/components/notifications/notification-inbox";
import { cn, faNumber, formatJalaliDateTime } from "@/lib/utils";
import { notificationTypeLabel } from "@/lib/validation";

type DeleteScope = "selected" | "all" | "read" | "unread";

interface ConfirmState {
  scope: DeleteScope;
  ids?: number[];
  title: string;
  description: string;
  confirmText: string;
}

/**
 * مدیریت اعلان‌های صندوق شخصی ادمین — انتخاب تکی/گروهی، حذف خوانده‌شده‌ها،
 * حذف خوانده‌نشده‌ها و حذف همه. حذف فقط ردیف‌های همین ادمین را پاک می‌کند.
 */
export function AdminNotificationManager({ items }: { items: InboxItem[] }) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  const [confirm, setConfirm] = React.useState<ConfirmState | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const unread = items.filter((item) => !item.isRead).length;
  const read = items.length - unread;
  const selectedCount = selected.size;
  const allSelected = items.length > 0 && selectedCount === items.length;

  // شناسه‌های حذف‌شده از فهرست حذف می‌شوند تا انتخاب‌ها با رفرش هم‌گام بمانند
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

  function runDelete() {
    if (!confirm) return;
    const payload = confirm;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await deleteAdminNotificationsAction({
        scope: payload.scope,
        ids: payload.ids,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setConfirm(null);
      setSelected(new Set());
      setMessage(result.success ?? "اعلان‌ها حذف شدند.");
      router.refresh();
    });
  }

  function runMarkRead(id: number) {
    setError(null);
    startTransition(async () => {
      const result = await markNotificationReadAction(id);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  function runMarkAllRead() {
    setError(null);
    startTransition(async () => {
      const result = await markAllNotificationsReadAction();
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage(result.success ?? "همه اعلان‌ها خوانده شدند.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {/* ---------- نوار ابزار مدیریت ---------- */}
      <div className="rounded-2xl border border-border bg-card p-3 shadow-soft">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1">
            <Checkbox
              checked={allSelected}
              onCheckedChange={toggleAll}
              disabled={items.length === 0}
              aria-label="انتخاب همه اعلان‌ها"
            />
            <span className="text-xs font-bold text-foreground">انتخاب همه</span>
          </label>

          <span className="rounded-full bg-surface-inset px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
            {faNumber(items.length)} اعلان — {faNumber(unread)} خوانده‌نشده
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
            {unread > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={runMarkAllRead}
                disabled={pending}
              >
                <CheckCheck />
                خواندن همه
              </Button>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-red-600"
              disabled={selectedCount === 0 || pending}
              onClick={() =>
                setConfirm({
                  scope: "selected",
                  ids: Array.from(selected),
                  title: `حذف ${faNumber(selectedCount)} اعلان انتخاب‌شده`,
                  description:
                    "اعلان‌های انتخاب‌شده فقط از صندوق شخصی شما حذف می‌شوند. سوابق دوره‌ها، تکالیف، حضور و غیاب، مکاتبات و اعلان سایر کاربران دست‌نخورده می‌مانند.",
                  confirmText: "بله، حذف شوند",
                })
              }
            >
              <Trash2 />
              حذف انتخاب‌شده‌ها
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={read === 0 || pending}
              onClick={() =>
                setConfirm({
                  scope: "read",
                  title: "حذف اعلان‌های خوانده‌شده",
                  description: `تمام ${faNumber(
                    read
                  )} اعلان خوانده‌شده صندوق شخصی شما حذف می‌شوند. اعلان‌های خوانده‌نشده و اطلاعات سایر بخش‌ها تغییری نمی‌کنند.`,
                  confirmText: "بله، حذف شوند",
                })
              }
            >
              <MailOpen />
              حذف خوانده‌شده‌ها
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={unread === 0 || pending}
              onClick={() =>
                setConfirm({
                  scope: "unread",
                  title: "حذف اعلان‌های خوانده‌نشده",
                  description: `تمام ${faNumber(
                    unread
                  )} اعلان خوانده‌نشده صندوق شخصی شما حذف می‌شوند. این اعلان‌ها دیگر قابل بازیابی نیستند، اما اطلاعات اصلی سامانه تغییری نمی‌کند.`,
                  confirmText: "بله، حذف شوند",
                })
              }
            >
              <Mail />
              حذف خوانده‌نشده‌ها
            </Button>

            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={items.length === 0 || pending}
              onClick={() =>
                setConfirm({
                  scope: "all",
                  title: "حذف همه اعلان‌های شخصی",
                  description: `تمام ${faNumber(
                    items.length
                  )} اعلان صندوق شخصی شما — خوانده‌شده و خوانده‌نشده — برای همیشه حذف می‌شوند. این عمل قابل بازگشت نیست. سوابق دوره‌ها، تکالیف، حضور و غیاب، مکاتبات، Audit Log و اعلان سایر کاربران حفظ می‌شوند.`,
                  confirmText: "بله، همه حذف شوند",
                })
              }
            >
              <Trash2 />
              حذف همه
            </Button>
          </div>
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

      {/* ---------- فهرست اعلان‌های شخصی ---------- */}
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-10 text-center">
          <Inbox className="size-8 text-slate-300" />
          <p className="text-xs font-semibold text-slate-500">
            اعلان شخصی برای شما ثبت نشده است.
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
                    {item.href ? (
                      <Link
                        href={item.href}
                        className="text-sm font-bold text-slate-800 hover:text-violet-700"
                      >
                        {item.title}
                      </Link>
                    ) : (
                      <p className="text-sm font-bold text-slate-800">{item.title}</p>
                    )}
                    {item.body ? (
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{item.body}</p>
                    ) : null}
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400">
                      <span>{formatJalaliDateTime(item.createdAtISO)}</span>
                      <span className="rounded-full bg-surface-inset px-1.5 py-0.5 font-semibold">
                        {notificationTypeLabel(item.type)}
                      </span>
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
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    {!item.isRead ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="iconSm"
                        title="علامت‌گذاری به‌عنوان خوانده‌شده"
                        aria-label="علامت‌گذاری به‌عنوان خوانده‌شده"
                        disabled={pending}
                        onClick={() => runMarkRead(item.id)}
                      >
                        <CheckCheck />
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      title="حذف این اعلان"
                      aria-label="حذف این اعلان"
                      className="text-red-500 hover:bg-red-50 hover:text-red-600"
                      disabled={pending}
                      onClick={() =>
                        setConfirm({
                          scope: "selected",
                          ids: [item.id],
                          title: "حذف اعلان",
                          description:
                            "این اعلان فقط از صندوق شخصی شما حذف می‌شود و اطلاعات اصلی سامانه یا اعلان سایر کاربران تغییری نمی‌کند.",
                          confirmText: "بله، حذف شود",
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

      {/* ---------- تأیید حذف ---------- */}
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
            <AlertDialogTitle className="flex items-center gap-2">
              {confirm?.scope === "all" ? (
                <ShieldAlert className="size-5 text-destructive" />
              ) : (
                <Bell className="size-5 text-primary" />
              )}
              {confirm?.title}
            </AlertDialogTitle>
            <AlertDialogDescription>{confirm?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p
              className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                runDelete();
              }}
            >
              {pending ? "در حال حذف…" : confirm?.confirmText}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
