import type { ReactNode } from "react";
import { requireStudent } from "@/lib/guards";
import { getStudentTicketCounts } from "@/lib/ticket-counts";
import { StudentHeader } from "@/components/layout/student-header";
import { avatarSrc } from "@/lib/avatar";

export const dynamic = "force-dynamic";

export default async function StudentLayout({ children }: { children: ReactNode }) {
  const student = await requireStudent();

  // تیکت‌هایی که پاسخ دریافت کرده‌اند (نشان «پاسخ دریافت شد» در منو)
  // شمارنده‌ها در همان درخواست با صفحه مشترک است: یک کوئری برای همه وضعیت‌ها
  const { answered: answeredTickets } = await getStudentTicketCounts(student.id);

  return (
    <div data-panel="STUDENT" className="flex min-h-dvh flex-col">
      <StudentHeader
        studentName={student.fullName}
        studentAvatarUrl={avatarSrc(student.id, student.avatarKey)}
        answeredTickets={answeredTickets}
      />
      <main className="panel-main">{children}</main>
      <footer className="panel-footer">
        <p className="text-center">
          سامانه آموزشی مرکز هوش مصنوعی اینوا
        </p>
      </footer>
    </div>
  );
}
