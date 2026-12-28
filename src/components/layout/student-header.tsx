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
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";
import { InovaLogo } from "@/components/brand/logo";
import { UserMenu } from "@/components/layout/user-menu";
import { NotificationBell } from "@/components/layout/notification-bell";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { faNumber } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  badge?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "داشبورد",
    icon: LayoutGrid,
    exact: true,
  },
  {
    href: "/dashboard/courses",
    label: "دوره‌های من",
    icon: BookOpen,
  },
  {
    href: "/dashboard/assignments",
    label: "تکالیف",
    icon: ClipboardList,
  },
  {
    href: "/dashboard/competitions",
    label: "مسابقات",
    icon: Trophy,
  },
  {
    href: "/dashboard/attendance",
    label: "حضور و غیاب",
    icon: CalendarCheck,
  },
  {
    href: "/dashboard/schedule",
    label: "برنامه هفتگی",
    icon: CalendarDays,
  },
  {
    href: "/dashboard/progress",
    label: "پیشرفت من",
    icon: TrendingUp,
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
            className="panel-link"
          >
            <item.icon aria-hidden="true" />
            {item.label}
            {item.badge && answeredTickets > 0 ? (
              <span className="panel-count">
                {faNumber(answeredTickets)}
              </span>
            ) : null}
          </Link>
        );
      })}
    </>
  );

  return (
    <header className="panel-header student-header">
      <div className="panel-bar">
        <InovaLogo markClassName="size-9" className="gap-2" />

        <nav className="student-links hidden xl:flex" aria-label="منوی هنرجو">
          {navLinks()}
        </nav>

        <div className="panel-tools">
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
            className="panel-tool xl:hidden"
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
          className="student-mobile-links dash-down xl:hidden"
        >
          {navLinks(() => setMobileOpen(false))}
        </nav>
      ) : null}
    </header>
  );
}
