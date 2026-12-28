import Link from "next/link";
import { Bell, CheckCheck, Inbox, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import {
  deleteAllNotificationsAction,
  deleteNotificationFormAction,
  markAllReadFormAction,
  markNotificationReadFormAction,
} from "@/actions/notifications";
import { cn, faNumber, formatJalaliDateTime } from "@/lib/utils";
import { notificationTypeLabel } from "@/lib/validation";

export interface InboxItem {
  id: number;
  type: string;
  title: string;
  body: string;
  href: string | null;
  isRead: boolean;
  createdAtISO: string;
  /** آپدیت ۲۶ — «دوره - گروه» برای اعلان‌های گروهی */
  contextLabel?: string | null;
}

/**
 * صندوق اعلان‌های شخصی — برای ادمین، مدرس و هنرجو
 * حذف اعلان فقط از همین صندوق انجام می‌شود و به سوابق اصلی آسیبی نمی‌زند.
 */
export function NotificationInbox({
  items,
  emptyText = "اعلانی برای شما ثبت نشده است.",
  totalCount,
  unreadCount,
}: {
  items: InboxItem[];
  emptyText?: string;
  /** شمار کل اعلان‌ها (برای صفحه‌بندی سمت سرور؛ پیش‌فرض: تعداد آیتم‌های همین صفحه) */
  totalCount?: number;
  /** شمار کل خوانده‌نشده‌ها (برای صفحه‌بندی سمت سرور؛ پیش‌فرض: همین صفحه) */
  unreadCount?: number;
}) {
  const unread = unreadCount ?? items.filter((item) => !item.isRead).length;
  const total = totalCount ?? items.length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-2 text-sm font-bold text-foreground">
          <Bell className="size-4 text-primary" />
          {faNumber(total)} اعلان — {faNumber(unread)} خوانده‌نشده
        </p>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {unread > 0 ? (
            <form action={markAllReadFormAction}>
              <Button type="submit" variant="outline" size="sm">
                <CheckCheck />
                خواندن همه
              </Button>
            </form>
          ) : null}
          {items.length > 0 ? (
            <ConfirmActionButton
              action={deleteAllNotificationsAction}
              title="حذف همه اعلان‌های شخصی"
              description="تمام اعلان‌های صندوق شخصی شما حذف می‌شوند. سوابق حضور و غیاب، Audit Log و داده‌های آموزشی دست‌نخورده باقی می‌مانند."
              confirmText="بله، همه حذف شوند"
            >
              <Button type="button" variant="outline" size="sm" className="text-destructive">
                <Trash2 />
                حذف همه
              </Button>
            </ConfirmActionButton>
          ) : null}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed bg-card px-4 py-10 text-center">
          <Inbox className="size-8 text-primary" />
          <p className="text-xs font-semibold text-muted-foreground">{emptyText}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <ul className="divide-y divide-border/70">
            {items.map((item) => (
              <li
                key={item.id}
                className={cn(
                  "notice-row",
                  !item.isRead && "notice-unread"
                )}
              >
                <span
                  className={cn(
                    "mt-2 size-2 rounded-full",
                    item.isRead ? "bg-border-strong" : "bg-primary ring-4 ring-primary/10"
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  {item.href ? (
                    <Link
                      href={item.href}
                      className="text-sm font-bold text-foreground hover:text-primary hover:underline"
                    >
                      {item.title}
                    </Link>
                  ) : (
                    <p className="text-sm font-bold text-foreground">{item.title}</p>
                  )}
                  {item.body ? (
                    <p className="mt-1 text-sm leading-7 text-secondary-foreground">{item.body}</p>
                  ) : null}
                  <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
                    {item.contextLabel ? (
                      <span className="me-1.5 rounded-full bg-accent px-2 py-0.5 font-bold text-primary">
                        {item.contextLabel}
                      </span>
                    ) : null}
                    {formatJalaliDateTime(item.createdAtISO)} — {notificationTypeLabel(item.type)}
                  </p>
                </div>
                <div className="col-start-2 flex items-center justify-end gap-1 sm:col-start-3">
                  {!item.isRead ? (
                    <form action={markNotificationReadFormAction.bind(null, item.id)}>
                      <Button type="submit" variant="ghost" size="iconSm" title="خوانده شد">
                        <CheckCheck />
                      </Button>
                    </form>
                  ) : null}
                  <form action={deleteNotificationFormAction.bind(null, item.id)}>
                    <Button
                      type="submit"
                      variant="ghost"
                      size="iconSm"
                      title="حذف اعلان"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 />
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
