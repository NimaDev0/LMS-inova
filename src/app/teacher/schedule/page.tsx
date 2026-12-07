import type { Metadata } from "next";
import { CalendarDays, Eye, Clock } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { WeeklySchedule } from "@/components/schedule/weekly-schedule";
import { getWeeklyScheduleForUser } from "@/lib/schedule";
import { faDigits, todayInAcademy } from "@/lib/jalali";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "برنامه هفتگی من" };

export default async function TeacherSchedulePage() {
  const teacher = await requireTeacher();
  const slots = await getWeeklyScheduleForUser(teacher);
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
          زمان‌بندی ثابت کلاس‌های دوره‌هایی که به شما تخصیص یافته‌اند. زمان‌ها به وقت تهران است.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-inset px-3 py-1 text-[11px] font-bold text-muted-foreground">
          <Eye className="size-3.5 text-violet-500" />
          فقط مشاهده — تغییر برنامه در اختیار مدیر سامانه است
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-inset px-3 py-1 text-[11px] font-bold text-muted-foreground">
          <Clock className="size-3.5 text-blue-500" />
          {faDigits(slots.length)} کلاس در {faDigits(courseCount)} دوره
        </span>
      </div>

      <WeeklySchedule
        classes={slots}
        todayWeekday={today.weekday}
        emptyMessage="برای شما برنامه هفتگی فعالی ثبت نشده است."
        emptyHint="اگر انتظار دارید کلاسی نمایش داده شود، با مدیر سامانه هماهنگ کنید."
      />
    </div>
  );
}
