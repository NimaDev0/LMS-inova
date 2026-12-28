"use client";

import {
  LayoutDashboard,
  BookOpen,
  Users,
  ListOrdered,
  ClipboardList,
  FileSpreadsheet,
  CalendarCheck,
  CalendarDays,
  Bell,
  UserRoundCog,
  Trophy,
} from "lucide-react";
import {
  DashboardShell,
  type ShellNavItem,
} from "@/components/layout/dashboard-shell";

const NAV_ITEMS: ShellNavItem[] = [
  {
    group: "نمای کلی",
    href: "/teacher",
    label: "داشبورد",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    group: "آموزش و کلاس‌ها",
    href: "/teacher/courses",
    label: "دوره‌های من",
    icon: BookOpen,
  },
  {
    href: "/teacher/students",
    label: "هنرجویان",
    icon: Users,
  },
  {
    href: "/teacher/sessions",
    label: "جلسات و جزوه‌ها",
    icon: ListOrdered,
  },
  {
    href: "/teacher/assignments",
    label: "تکالیف و ارزیابی",
    icon: ClipboardList,
  },
  {
    href: "/teacher/competitions",
    label: "مسابقات",
    icon: Trophy,
  },
  {
    href: "/teacher/attendance",
    label: "حضور و غیاب",
    icon: CalendarCheck,
  },
  {
    href: "/teacher/schedule",
    label: "برنامه هفتگی",
    icon: CalendarDays,
  },
  {
    group: "ارتباطات و حساب",
    href: "/teacher/notifications",
    label: "اعلان‌های من",
    icon: Bell,
  },
  {
    href: "/teacher/reports",
    label: "گزارش‌ها",
    icon: FileSpreadsheet,
  },
  {
    href: "/teacher/account",
    label: "حساب کاربری",
    icon: UserRoundCog,
  },
];

export function TeacherShell({
  children,
  teacherName,
  teacherAvatarUrl,
  openTickets,
}: {
  children: React.ReactNode;
  teacherName: string;
  teacherAvatarUrl?: string | null;
  openTickets: number;
}) {
  return (
    <DashboardShell
      userName={teacherName}
      userAvatarUrl={teacherAvatarUrl}
      roleLabel="مدرس"
      role="TEACHER"
      navItems={NAV_ITEMS}
      openTickets={openTickets}
      notificationsHref="/teacher/notifications"
    >
      {children}
    </DashboardShell>
  );
}
