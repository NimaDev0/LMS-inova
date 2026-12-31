"use client";

import {
  LayoutDashboard,
  Users,
  UserRoundCheck,
  BookOpen,
  ClipboardList,
  Sparkles,
  FileSpreadsheet,
  CalendarCheck,
  CalendarDays,
  Bell,
  ChartLine,
  Trophy,
  GraduationCap,
  IdCard,
  Laptop,
  ShieldCheck,
} from "lucide-react";
import {
  DashboardShell,
  type ShellNavItem,
} from "@/components/layout/dashboard-shell";

const NAV_ITEMS: ShellNavItem[] = [
  {
    group: "نمای کلی",
    href: "/admin",
    label: "داشبورد",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    href: "/admin/analytics",
    label: "تحلیل و آمار",
    icon: ChartLine,
  },
  {
    group: "مدیریت آموزش",
    href: "/admin/students",
    label: "هنرجویان",
    icon: Users,
  },
  {
    href: "/admin/teachers",
    label: "مدرس‌ها",
    icon: UserRoundCheck,
  },
  {
    href: "/admin/courses",
    label: "دوره‌ها",
    icon: BookOpen,
  },
  {
    href: "/admin/competitions",
    label: "مسابقات",
    icon: Trophy,
  },
  {
    href: "/admin/attendance",
    label: "حضور و غیاب",
    icon: CalendarCheck,
  },
  {
    href: "/admin/schedule",
    label: "برنامه هفتگی",
    icon: CalendarDays,
  },
  {
    href: "/admin/assignments",
    label: "تکالیف و ارزیابی",
    icon: ClipboardList,
  },
  {
    href: "/admin/gamification",
    label: "گیمیفیکیشن",
    icon: Sparkles,
  },
  {
    group: "گزارش‌ها و ارتباطات",
    href: "/admin/reports",
    label: "گزارش‌ها",
    icon: FileSpreadsheet,
  },
  // آپدیت ۱۶ — سامانه کارنامه هنرجویان
  {
    href: "/admin/report-cards",
    label: "کارنامه‌ها",
    icon: GraduationCap,
  },
  {
    href: "/admin/notifications",
    label: "اعلان‌ها",
    icon: Bell,
  },
  {
    group: "حساب و امنیت",
    href: "/admin/admins",
    label: "مدیریت ادمین‌ها",
    icon: ShieldCheck,
  },
  {
    href: "/admin/account",
    label: "حساب کاربری",
    icon: IdCard,
  },
  {
    href: "/admin/sessions",
    label: "نشست‌های فعال",
    icon: Laptop,
  },
];

export function AdminShell({
  children,
  adminName,
  adminAvatarUrl,
  openTickets,
}: {
  children: React.ReactNode;
  adminName: string;
  adminAvatarUrl?: string | null;
  openTickets: number;
}) {
  return (
    <DashboardShell
      userName={adminName}
      userAvatarUrl={adminAvatarUrl}
      roleLabel="مدیر سامانه"
      role="ADMIN"
      navItems={NAV_ITEMS}
      openTickets={openTickets}
      notificationsHref="/admin/notifications"
    >
      {children}
    </DashboardShell>
  );
}
