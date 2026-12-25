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
        <p className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <Bell className="size-4 text-violet-500" />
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
              <Button type="button" variant="outline" size="sm" className="text-red-600">
                <Trash2 />
                حذف همه
              </Button>
            </ConfirmActionButton>
          ) : null}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-10 text-center">
          <Inbox className="size-8 text-slate-300" />
          <p className="text-xs font-semibold text-slate-500">{emptyText}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
          <ul className="divide-y divide-border/70">
            {items.map((item) => (
              <li
                key={item.id}
                className={cn(
                  "flex flex-wrap items-start gap-3 px-4 py-3",
                  !item.isRead && "bg-violet-50/40"
                )}
              >
                <span
                  className={cn(
                    "mt-1.5 size-2 shrink-0 rounded-full",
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
                  <p className="mt-1 text-[11px] text-slate-400">
                    {item.contextLabel ? (
                      <span className="me-1.5 rounded-full bg-violet-50 px-2 py-0.5 font-bold text-violet-700">
                        {item.contextLabel}
                      </span>
                    ) : null}
                    {formatJalaliDateTime(item.createdAtISO)} — {notificationTypeLabel(item.type)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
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
                      className="text-red-500 hover:bg-red-50 hover:text-red-600"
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
