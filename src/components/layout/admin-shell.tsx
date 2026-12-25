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
} from "lucide-react";
import {
  DashboardShell,
  type ShellNavItem,
} from "@/components/layout/dashboard-shell";

const NAV_ITEMS: ShellNavItem[] = [
  {
    href: "/admin",
    label: "داشبورد",
    icon: LayoutDashboard,
    exact: true,
    tone: "bg-[linear-gradient(140deg,#8f74ff,#6144ea)] text-white",
  },
  {
    href: "/admin/analytics",
    label: "تحلیل و آمار",
    icon: ChartLine,
    tone: "bg-[linear-gradient(140deg,#6aa4ff,#3574e8)] text-white",
  },
  {
    href: "/admin/students",
    label: "هنرجویان",
    icon: Users,
    tone: "bg-[linear-gradient(140deg,#43dfa2,#0f9d63)] text-white",
  },
  {
    href: "/admin/teachers",
    label: "مدرس‌ها",
    icon: UserRoundCheck,
    tone: "bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white",
  },
  {
    href: "/admin/courses",
    label: "دوره‌ها",
    icon: BookOpen,
    tone: "bg-[linear-gradient(140deg,#5fe0f0,#1aa7bd)] text-white",
  },
  {
    href: "/admin/competitions",
    label: "مسابقات",
    icon: Trophy,
    tone: "bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white",
  },
  {
    href: "/admin/attendance",
    label: "حضور و غیاب",
    icon: CalendarCheck,
    tone: "bg-[linear-gradient(140deg,#43dfa2,#0f9d63)] text-white",
  },
  {
    href: "/admin/schedule",
    label: "برنامه هفتگی",
    icon: CalendarDays,
    tone: "bg-[linear-gradient(140deg,#a99aff,#7657f6)] text-white",
  },
  {
    href: "/admin/assignments",
    label: "تکالیف و ارزیابی",
    icon: ClipboardList,
    tone: "bg-[linear-gradient(140deg,#8f74ff,#4d8dff)] text-white",
  },
  {
    href: "/admin/gamification",
    label: "گیمیفیکیشن",
    icon: Sparkles,
    tone: "bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white",
  },
  {
    href: "/admin/reports",
    label: "گزارش‌ها",
    icon: FileSpreadsheet,
    tone: "bg-[linear-gradient(140deg,#6aa4ff,#3574e8)] text-white",
  },
  // آپدیت ۱۶ — سامانه کارنامه هنرجویان
  {
    href: "/admin/report-cards",
    label: "کارنامه‌ها",
    icon: GraduationCap,
    tone: "bg-[linear-gradient(140deg,#c4b5fd,#6d4aef)] text-white",
  },
  {
    href: "/admin/notifications",
    label: "اعلان‌ها",
    icon: Bell,
    tone: "bg-[linear-gradient(140deg,#ff8fa2,#e0405c)] text-white",
  },
  {
    href: "/admin/account",
    label: "حساب کاربری",
    icon: IdCard,
    tone: "bg-[linear-gradient(140deg,#8f74ff,#6144ea)] text-white",
  },
  {
    href: "/admin/sessions",
    label: "نشست‌های فعال",
    icon: Laptop,
    tone: "bg-[linear-gradient(140deg,#5fe0f0,#1aa7bd)] text-white",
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
