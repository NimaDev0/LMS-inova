import type { Metadata } from "next";
import { CalendarDays, CalendarCheck2, CalendarClock, CalendarX2 } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { db } from "@/lib/db";
import { StatCard } from "@/components/shared/stat-card";
import { WeeklySchedule } from "@/components/schedule/weekly-schedule";
import { ScheduleManager } from "@/components/schedule/schedule-manager";
import {
  getCourseTeachers,
  getWeeklyScheduleForUser,
  loadAdminScheduleChunk,
} from "@/lib/schedule";
import { faDigits, todayInAcademy } from "@/lib/jalali";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "برنامه هفتگی" };

export default async function AdminSchedulePage() {
  const admin = await requireAdmin();

  const [slots, courses, courseTeachers, initialSchedule] = await Promise.all([
    getWeeklyScheduleForUser(admin, { includeInactive: true, includeExpired: true }),
    db.course.findMany({
      orderBy: { title: "asc" },
      select: {
        id: true,
        title: true,
        isActive: true,
        groups: {
          orderBy: [{ letter: "asc" }, { term: "asc" }],
          select: { id: true, code: true, isActive: true },
        },
      },
    }),
    getCourseTeachers(),
    loadAdminScheduleChunk(),
  ]);

  const today = todayInAcademy();
  const activeSlots = slots.filter((slot) => slot.status === "ACTIVE");
  const inactiveCount = slots.filter((slot) => slot.status === "INACTIVE").length;
  const expiredCount = slots.filter((slot) => slot.status === "EXPIRED").length;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <CalendarDays className="size-6 text-violet-500" />
          برنامه هفتگی
        </h1>
        <p className="text-sm text-muted-foreground">
          زمان‌بندی ثابت کلاس‌های دوره‌ها — مستقل از جلسات و حضور و غیاب. زمان‌ها به وقت تهران
          و تاریخ‌ها شمسی هستند.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={CalendarClock}
          value={faDigits(slots.length)}
          label="کل برنامه‌ها"
          tone="violet"
        />
        <StatCard
          icon={CalendarCheck2}
          value={faDigits(activeSlots.length)}
          label="فعال در این هفته"
          tone="emerald"
        />
        <StatCard
          icon={CalendarX2}
          value={faDigits(inactiveCount)}
          label="غیرفعال"
          tone="amber"
        />
        <StatCard
          icon={CalendarDays}
          value={faDigits(expiredCount)}
          label="منقضی‌شده"
          tone="blue"
        />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-extrabold text-foreground">نمای هفته</h2>
          <p className="text-[11px] font-semibold text-muted-foreground">
            فقط برنامه‌های فعال و در بازه اعتبار — روی هر کلاس بزنید تا جزئیات را ببینید.
          </p>
        </div>
        <WeeklySchedule
          classes={activeSlots}
          todayWeekday={today.weekday}
          emptyMessage="هیچ برنامه فعالی برای این هفته ثبت نشده است."
          emptyHint="از بخش مدیریت پایین، اولین نوبت کلاس هفتگی را بسازید."
        />
      </section>

      <section>
        <ScheduleManager
          initial={initialSchedule}
          totalCount={slots.length}
          courses={courses}
          courseTeachers={courseTeachers}
        />
      </section>
    </div>
  );
}
