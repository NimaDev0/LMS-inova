"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, type LucideIcon } from "lucide-react";
import { InovaLogo } from "@/components/brand/logo";
import { UserMenu, type UserMenuRole } from "@/components/layout/user-menu";
import { NotificationBell } from "@/components/layout/notification-bell";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { faNumber } from "@/lib/utils";

export interface ShellNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  badgeKey?: "openTickets";
  /** عنوان بصری اولین پیوند در هر دسته */
  group?: string;
}

/** پوستهٔ مشترک مدیر و مدرس، با همان ناوبری در نوار کناری و کشوی موبایل. */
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

  const currentSection = navItems.find(isActive);
  const nav = (
    <nav className="panel-links" aria-label="منوی اصلی">
      {navItems.map((item) => {
        const active = isActive(item);
        const count = item.badgeKey === "openTickets" ? openTickets : 0;
        return (
          <div key={item.href}>
            {item.group && <div className="panel-group">{item.group}</div>}
            <Link
              href={item.href}
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              className="panel-link"
            >
              <item.icon aria-hidden="true" />
              <span className="truncate">{item.label}</span>
              {count > 0 ? <span className="panel-count">{faNumber(count)}</span> : null}
            </Link>
          </div>
        );
      })}
    </nav>
  );

  const sidebarFooter = (
    <div className="panel-sidebar-footer">
      <UserMenu
        fullName={userName}
        roleLabel={roleLabel}
        role={role}
        avatarUrl={userAvatarUrl}
        messagesCount={openTickets}
      />
      <div className="panel-appearance">
        <span>ظاهر سامانه</span>
        <ThemeToggle />
      </div>
    </div>
  );

  return (
    <div data-panel={role} className="flex min-h-dvh">
      <aside className="panel-sidebar sticky top-0 hidden h-dvh lg:flex">
        <div className="panel-brand">
          <InovaLogo />
        </div>
        {nav}
        {sidebarFooter}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="منوی پنل">
          <div
            className="drawer-backdrop absolute inset-0 bg-overlay backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="panel-sidebar drawer-panel absolute inset-y-0 start-0 flex shadow-overlay">
            <div className="panel-brand">
              <InovaLogo />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="panel-tool"
                aria-label="بستن منو"
              >
                <X />
              </button>
            </div>
            {nav}
            {sidebarFooter}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="panel-header">
          <div className="panel-bar">
            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="panel-tool"
                aria-label="باز کردن منو"
                aria-expanded={mobileOpen}
              >
                <Menu />
              </button>
              <InovaLogo subtitle={false} markClassName="size-8" className="gap-2" />
            </div>

            <div className="hidden min-w-0 items-center gap-3 lg:flex">
              {currentSection && (
                <span className="panel-section-icon">
                  <currentSection.icon aria-hidden="true" />
                </span>
              )}
              <span className="truncate text-base font-bold">{currentSection?.label ?? roleLabel}</span>
            </div>

            <div className="panel-tools">
              <span className={currentSection ? "panel-role" : "panel-role lg:hidden"}>{roleLabel}</span>
              <div className="lg:hidden">
                <ThemeToggle />
              </div>
              <NotificationBell viewAllHref={notificationsHref} />
            </div>
          </div>
        </header>
        <main className="panel-main">{children}</main>
      </div>
    </div>
  );
}
