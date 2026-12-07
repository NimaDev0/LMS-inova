"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, type LucideIcon } from "lucide-react";
import { InovaLogo } from "@/components/brand/logo";
import { UserMenu, type UserMenuRole } from "@/components/layout/user-menu";
import { NotificationBell } from "@/components/layout/notification-bell";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { cn, faNumber } from "@/lib/utils";

export interface ShellNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  badgeKey?: "openTickets";
  /** کلاس گرادیان کاشی آیکون */
  tone: string;
}

/**
 * پوسته مشترک پنل ادمین و مدرس.
 * سایدبار نئومورفیک با آیتم فعال فرو‌رفته، هدر شیشه‌ای و کشوی موبایل.
 */
export function DashboardShell({
  children,
  userName,
  userAvatarUrl,
  roleLabel,
  role,
  navItems,
  openTickets,
  notificationsHref,
}: {
  children: React.ReactNode;
  userName: string;
  userAvatarUrl?: string | null;
  roleLabel: string;
  role: UserMenuRole;
  navItems: ShellNavItem[];
  openTickets: number;
  notificationsHref: string;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (item: ShellNavItem) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  // بستن کشو با تغییر مسیر و با کلید Escape
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3" aria-label="منوی اصلی">
      {navItems.map((item, index) => {
        const active = isActive(item);
        const count = item.badgeKey === "openTickets" ? openTickets : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileOpen(false)}
            aria-current={active ? "page" : undefined}
            style={{ "--i": index } as React.CSSProperties}
            className={cn(
              "group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-[background-color,color,box-shadow,transform] duration-150 ease-[var(--ease-out)]",
              active
                ? "neu-inset text-foreground"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute -end-3 top-1/2 h-6 w-1 -translate-y-1/2 rounded-full bg-brand-gradient transition-opacity duration-200",
                active ? "opacity-100" : "opacity-0"
              )}
            />
            <span
              aria-hidden="true"
              className={cn(
                "icon-tile size-8 rounded-[10px] transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-105",
                active
                  ? item.tone
                  : "bg-surface-inset text-muted-foreground group-hover:text-foreground"
              )}
            >
              <item.icon className="size-4" strokeWidth={2.1} />
            </span>
            <span className="truncate">{item.label}</span>
            {count > 0 ? (
              <span className="ms-auto flex min-w-6 items-center justify-center rounded-full bg-warning/15 px-1.5 text-[11px] font-bold text-warning tabular-nums">
                {faNumber(count)}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );

  const sidebarFooter = (
    <div className="space-y-3 border-t border-border/70 p-4">
      <UserMenu
        fullName={userName}
        roleLabel={roleLabel}
        role={role}
        avatarUrl={userAvatarUrl}
        messagesCount={openTickets}
      />
      <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-inset px-3 py-2">
        <span className="text-[11px] font-semibold text-muted-foreground">ظاهر سامانه</span>
        <ThemeToggle />
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh">
      {/* سایدبار دسکتاپ */}
      <aside className="sticky top-0 hidden h-dvh w-[17rem] shrink-0 flex-col border-e border-border/70 bg-card/85 backdrop-blur lg:flex">
        <div className="p-5 pb-3">
          <InovaLogo />
        </div>
        {nav}
        {sidebarFooter}
      </aside>

      {/* کشوی موبایل */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="منوی پنل">
          <div
            className="drawer-backdrop absolute inset-0 bg-slate-950/45 backdrop-blur-[3px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="drawer-panel absolute inset-y-0 end-0 flex w-72 max-w-[86%] flex-col border-s border-border bg-card shadow-soft-lg">
            <div className="flex items-center justify-between p-4 pb-2">
              <InovaLogo />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary"
                aria-label="بستن منو"
              >
                <X className="size-5" />
              </button>
            </div>
            {nav}
            {sidebarFooter}
          </aside>
        </div>
      ) : null}

      {/* محتوا */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass-bar sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-border/70 px-4 sm:px-6 lg:justify-end">
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="neu-raised flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:text-foreground"
              aria-label="باز کردن منو"
              aria-expanded={mobileOpen}
            >
              <Menu className="size-5" />
            </button>
            <InovaLogo subtitle={false} markClassName="size-8" className="gap-2" />
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden rounded-full bg-surface-inset px-3 py-1 text-[11px] font-bold text-muted-foreground sm:inline-flex">
              {roleLabel}
            </span>
            <div className="lg:hidden">
              <ThemeToggle />
            </div>
            <NotificationBell viewAllHref={notificationsHref} />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
