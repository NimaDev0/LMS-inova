"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, CheckCheck, Inbox, Loader2 } from "lucide-react";
import { cn, faNumber, formatJalaliDateTime } from "@/lib/utils";

interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  href: string | null;
  isRead: boolean;
  createdAt: string;
}

/** زنگ اعلان‌ها — شمارش خوانده‌نشده، فهرست، علامت‌گذاری خوانده‌شده */
export function NotificationBell({
  viewAllHref = "/dashboard/notifications",
}: {
  viewAllHref?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [unread, setUnread] = React.useState(0);
  const [items, setItems] = React.useState<NotificationItem[]>([]);
  const boxRef = React.useRef<HTMLDivElement>(null);

  const load = React.useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { unread: number; items: NotificationItem[] };
      setUnread(data.unread ?? 0);
      setItems(data.items ?? []);
    } catch {
      // در صورت قطع شبکه، رابط کاربری بدون اعلان باقی می‌ماند
    }
  }, []);

  React.useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  React.useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      await load();
      setLoading(false);
    }
  }

  async function markAll() {
    setLoading(true);
    try {
      await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      await load();
    } finally {
      setLoading(false);
    }
  }

  async function markOne(id: number) {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, isRead: true } : item)));
    setUnread((prev) => Math.max(0, prev - 1));
    try {
      await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
    } catch {
      // بی‌صدا: وضعیت پس از بارگذاری بعدی همگام می‌شود
    }
  }

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={toggle}
        className="relative flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        aria-label="اعلان‌ها"
        aria-expanded={open}
      >
        <Bell className="size-5" />
        {unread > 0 ? (
          <span className="absolute -end-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-4 text-white">
            {unread > 9 ? "+۹" : faNumber(unread)}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="neu-raised fixed inset-x-3 top-[4.25rem] z-50 w-auto overflow-hidden rounded-2xl bg-card rise sm:absolute sm:inset-x-auto sm:end-0 sm:top-12 sm:w-80 sm:max-w-[calc(100vw-2rem)]">
          <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
            <p className="text-sm font-bold text-foreground">اعلان‌ها</p>
            {unread > 0 ? (
              <button
                type="button"
                onClick={markAll}
                disabled={loading}
                className="flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-violet-600 hover:text-violet-800 disabled:opacity-50"
              >
                <CheckCheck className="size-3.5" />
                خواندن همه
              </button>
            ) : null}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {loading && items.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
                <Loader2 className="size-4 animate-spin" />
                در حال بارگذاری…
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <Inbox className="size-8 text-slate-300" />
                <p className="text-xs font-semibold text-slate-500">اعلانی وجود ندارد</p>
              </div>
            ) : (
              <ul className="divide-y divide-border/60">
                {items.map((item) => {
                  const content = (
                    <div
                      className={cn(
                        "block px-4 py-3 transition-colors hover:bg-violet-50/50",
                        !item.isRead && "bg-violet-50/40"
                      )}
                      onClick={() => {
                        if (!item.isRead) void markOne(item.id);
                        setOpen(false);
                      }}
                    >
                      <div className="flex items-start gap-2">
                        <span
                          className={cn(
                            "mt-1.5 size-1.5 shrink-0 rounded-full",
                            item.isRead ? "bg-slate-200" : "bg-violet-500"
                          )}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold leading-relaxed text-slate-800">
                            {item.title}
                          </p>
                          {item.body ? (
                            <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                              {item.body}
                            </p>
                          ) : null}
                          <p className="mt-1 text-[10px] text-slate-400">
                            {formatJalaliDateTime(item.createdAt)}
                          </p>
                        </div>
                      </div>
                    </div>
                  );

                  return (
                    <li key={item.id}>
                      {item.href ? (
                        <Link href={item.href}>{content}</Link>
                      ) : (
                        // div با نقش دکمه: جلوگیری از تودرتویی نامعتبر div در button
                        <div
                          role="button"
                          tabIndex={0}
                          className="w-full cursor-pointer text-start"
                          onClick={() => {
                            if (!item.isRead) void markOne(item.id);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              if (!item.isRead) void markOne(item.id);
                            }
                          }}
                        >
                          {content}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="border-t border-border/70 p-2">
            <Link
              href={viewAllHref}
              onClick={() => setOpen(false)}
              className="block rounded-lg px-3 py-2 text-center text-[11px] font-bold text-violet-700 transition-colors hover:bg-violet-50"
            >
              مشاهده و مدیریت همه اعلان‌ها
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
