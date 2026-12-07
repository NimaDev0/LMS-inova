import type { ReactNode } from "react";
import { requireTeacher } from "@/lib/guards";
import { db } from "@/lib/db";
import { TeacherShell } from "@/components/layout/teacher-shell";
import { avatarSrc } from "@/lib/avatar";

export const dynamic = "force-dynamic";

export default async function TeacherLayout({ children }: { children: ReactNode }) {
  const teacher = await requireTeacher();

  // شمار تیکت‌های بازِ اختصاص‌یافته به این مدرس (برای نشان منو)
  const openTickets = await db.ticket.count({
    where: { teacherId: teacher.id, status: "OPEN" },
  });

  return (
    <TeacherShell
      teacherName={teacher.fullName}
      teacherAvatarUrl={avatarSrc(teacher.id, teacher.avatarKey)}
      openTickets={openTickets}
    >
      {children}
    </TeacherShell>
  );
}
