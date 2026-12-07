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
    <div className="flex min-h-dvh flex-col">
      <StudentHeader
        studentName={student.fullName}
        studentAvatarUrl={avatarSrc(student.id, student.avatarKey)}
        answeredTickets={answeredTickets}
      />
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 pb-10 sm:p-6 lg:p-8">{children}</main>
      <footer className="border-t border-border/60 py-4">
        <p className="text-center text-xs font-medium text-muted-foreground">
          سامانه آموزشی مرکز هوش مصنوعی اینوا
        </p>
      </footer>
    </div>
  );
}
