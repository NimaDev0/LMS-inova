import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, BookOpen, Clock } from "lucide-react";
import { requireStudent } from "@/lib/guards";
import { WeeklySchedule } from "@/components/schedule/weekly-schedule";
import { getWeeklyScheduleForUser } from "@/lib/schedule";
import { faDigits, todayInAcademy } from "@/lib/jalali";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "برنامه هفتگی من" };

export default async function StudentSchedulePage() {
  const student = await requireStudent();
  const slots = await getWeeklyScheduleForUser(student);
  const today = todayInAcademy();

  const courseCount = new Set(slots.map((slot) => slot.courseId)).size;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <CalendarDays className="size-6 text-violet-500" />
          برنامه هفتگی من
        </h1>
        <p className="text-sm text-muted-foreground">
          کلاس‌های ثابت هفتگی دوره‌هایی که در آن‌ها ثبت‌نام فعال دارید. زمان‌ها به وقت تهران است.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-inset px-3 py-1 text-[11px] font-bold text-muted-foreground">
          <Clock className="size-3.5 text-violet-500" />
          {faDigits(slots.length)} کلاس در هفته
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-inset px-3 py-1 text-[11px] font-bold text-muted-foreground">
          <BookOpen className="size-3.5 text-blue-500" />
          {faDigits(courseCount)} دوره
        </span>
      </div>

      <WeeklySchedule
        classes={slots}
        todayWeekday={today.weekday}
        emptyMessage="هنوز کلاسی در برنامه هفتگی شما ثبت نشده است."
        emptyHint="برنامه دوره‌هایی که در آن‌ها ثبت‌نام دارید این‌جا نمایش داده می‌شود. اگر انتظار دارید کلاسی ببینید، با پشتیبانی در ارتباط باشید."
      />

      {slots.length === 0 ? (
        <div className="flex justify-center">
          <Button asChild variant="outline">
            <Link href="/dashboard/courses">مشاهده دوره‌های من</Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
