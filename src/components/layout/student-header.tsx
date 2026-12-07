"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutGrid,
  BookOpen,
  ClipboardList,
  CalendarCheck,
  CalendarDays,
  TrendingUp,
  Trophy,
  GraduationCap,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";
import { InovaLogo } from "@/components/brand/logo";
import { UserMenu } from "@/components/layout/user-menu";
import { NotificationBell } from "@/components/layout/notification-bell";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { cn, faNumber } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  badge?: boolean;
  tone: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "داشبورد",
    icon: LayoutGrid,
    exact: true,
    tone: "bg-[linear-gradient(140deg,#8f74ff,#6144ea)] text-white",
  },
  {
    href: "/dashboard/courses",
    label: "دوره‌های من",
    icon: BookOpen,
    tone: "bg-[linear-gradient(140deg,#5fe0f0,#1aa7bd)] text-white",
  },
  {
    href: "/dashboard/assignments",
    label: "تکالیف",
    icon: ClipboardList,
    tone: "bg-[linear-gradient(140deg,#6aa4ff,#3574e8)] text-white",
  },
  {
    href: "/dashboard/competitions",
    label: "مسابقات",
    icon: Trophy,
    tone: "bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white",
  },
  {
    href: "/dashboard/attendance",
    label: "حضور و غیاب",
    icon: CalendarCheck,
    tone: "bg-[linear-gradient(140deg,#43dfa2,#0f9d63)] text-white",
  },
  {
    href: "/dashboard/schedule",
    label: "برنامه هفتگی",
    icon: CalendarDays,
    tone: "bg-[linear-gradient(140deg,#a99aff,#7657f6)] text-white",
  },
  {
    href: "/dashboard/progress",
    label: "پیشرفت من",
    icon: TrendingUp,
    tone: "bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white",
  },
  // آپدیت ۱۶ — کارنامه هنرجو (فقط ADMIN و STUDENT به این بخش دسترسی دارند)
  {
    href: "/dashboard/report-card",
    label: "کارنامه",
    icon: GraduationCap,
    tone: "bg-[linear-gradient(140deg,#c4b5fd,#6d4aef)] text-white",
  },
];

export function StudentHeader({
  studentName,
  studentAvatarUrl,
  answeredTickets,
}: {
  studentName: string;
  studentAvatarUrl?: string | null;
  answeredTickets: number;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const navLinks = (onClick?: () => void) => (
    <>
      {NAV_ITEMS.map((item) => {
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onClick}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition-[background-color,color,box-shadow] duration-150",
              active
                ? "neu-inset text-foreground"
                : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "icon-tile size-6 rounded-lg transition-transform duration-200 group-hover:scale-105",
                active ? item.tone : "bg-surface-inset text-muted-foreground"
              )}
            >
              <item.icon className="size-3.5" strokeWidth={2.2} />
            </span>
            {item.label}
            {item.badge && answeredTickets > 0 ? (
              <span className="flex min-w-5 items-center justify-center rounded-full bg-success/15 px-1.5 text-[11px] font-bold text-success tabular-nums">
                {faNumber(answeredTickets)}
              </span>
            ) : null}
          </Link>
        );
      })}
    </>
  );

  return (
    <header className="glass-bar sticky top-0 z-40 border-b border-border/70">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <InovaLogo markClassName="size-9" className="gap-2.5" />

        <nav className="hidden items-center gap-1 xl:flex" aria-label="منوی هنرجو">
          {navLinks()}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <NotificationBell />
          <UserMenu
            fullName={studentName}
            roleLabel="هنرجو"
            role="STUDENT"
            avatarUrl={studentAvatarUrl}
            messagesCount={answeredTickets}
          />
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="neu-raised flex size-9 items-center justify-center rounded-xl text-muted-foreground xl:hidden"
            aria-label="منو"
            aria-expanded={mobileOpen}
            aria-controls="student-mobile-nav"
          >
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <nav
          id="student-mobile-nav"
          className="dash-down flex max-h-[70vh] flex-col gap-1 overflow-y-auto border-t border-border/70 bg-card p-3 xl:hidden"
        >
          {navLinks(() => setMobileOpen(false))}
        </nav>
      ) : null}
    </header>
  );
}
