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
    href: "/teacher",
    label: "داشبورد",
    icon: LayoutDashboard,
    exact: true,
    tone: "bg-[linear-gradient(140deg,#8f74ff,#6144ea)] text-white",
  },
  {
    href: "/teacher/courses",
    label: "دوره‌های من",
    icon: BookOpen,
    tone: "bg-[linear-gradient(140deg,#5fe0f0,#1aa7bd)] text-white",
  },
  {
    href: "/teacher/students",
    label: "هنرجویان",
    icon: Users,
    tone: "bg-[linear-gradient(140deg,#43dfa2,#0f9d63)] text-white",
  },
  {
    href: "/teacher/sessions",
    label: "جلسات و جزوه‌ها",
    icon: ListOrdered,
    tone: "bg-[linear-gradient(140deg,#6aa4ff,#3574e8)] text-white",
  },
  {
    href: "/teacher/assignments",
    label: "تکالیف و ارزیابی",
    icon: ClipboardList,
    tone: "bg-[linear-gradient(140deg,#8f74ff,#4d8dff)] text-white",
  },
  {
    href: "/teacher/competitions",
    label: "مسابقات",
    icon: Trophy,
    tone: "bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white",
  },
  {
    href: "/teacher/attendance",
    label: "حضور و غیاب",
    icon: CalendarCheck,
    tone: "bg-[linear-gradient(140deg,#43dfa2,#0f9d63)] text-white",
  },
  {
    href: "/teacher/schedule",
    label: "برنامه هفتگی",
    icon: CalendarDays,
    tone: "bg-[linear-gradient(140deg,#a99aff,#7657f6)] text-white",
  },
  {
    href: "/teacher/notifications",
    label: "اعلان‌های من",
    icon: Bell,
    tone: "bg-[linear-gradient(140deg,#ff8fa2,#e0405c)] text-white",
  },
  {
    href: "/teacher/reports",
    label: "گزارش‌ها",
    icon: FileSpreadsheet,
    tone: "bg-[linear-gradient(140deg,#6aa4ff,#3574e8)] text-white",
  },
  {
    href: "/teacher/account",
    label: "حساب کاربری",
    icon: UserRoundCog,
    tone: "bg-[linear-gradient(140deg,#a99aff,#7657f6)] text-white",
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
