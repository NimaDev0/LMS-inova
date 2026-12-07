import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/guards";
import { dateToTehranParts, tehranWallTimeToDate } from "@/lib/jalali";

export const dynamic = "force-dynamic";

/**
 * تحلیل‌های مدیریتی — فقط ADMIN.
 * همه سری‌ها از داده واقعی دیتابیس ساخته می‌شوند و هیچ داده ساختگی تولید نمی‌شود.
 *
 * بازه‌ها: روزانه (۳۰ روز) | هفتگی (۱۲ هفته) | ماهانه (۱۲ ماه)
 * مبدأ زمانی: Asia/Tehran — قوانین منطقه زمانی از Intl خوانده می‌شود و
 * هیچ اختلاف ثابتی در محاسبات به کار نمی‌رود.
 */
const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"] as const;
type AttendanceStatusKey = (typeof ATTENDANCE_STATUSES)[number];

type Interval = "day" | "week" | "month";

const INTERVALS: Record<Interval, { buckets: number; label: (d: Date) => string }> = {
  day: {
    buckets: 30,
    label: (d) => jalaliDay.format(d),
  },
  week: {
    buckets: 12,
    label: (d) => jalaliDay.format(d),
  },
  month: {
    buckets: 12,
    label: (d) => jalaliMonth.format(d),
  },
};

const jalaliDay = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "short",
  day: "numeric",
});
const jalaliMonth = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "long",
});

interface Bucket {
  key: string;
  label: string;
  startsAt: Date;
}

interface Point {
  key: string;
  label: string;
  learners: number;
  submissions: number;
  activity: number;
  attendance: Record<AttendanceStatusKey, number>;
}

/** تبدیل لحظه واقعی به «نیمه‌شب UTC همان روز تهران» برای کلیدگذاری */
function shifted(date: Date): Date {
  const t = dateToTehranParts(date);
  return new Date(Date.UTC(t.gy, t.gm - 1, t.gd));
}

/** کلید روز تهران به شکل YYYY-MM-DD */
function dayKey(date: Date): string {
  const d = shifted(date);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** شنبه = ابتدای هفته ایرانی */
function weekKey(date: Date): string {
  const d = shifted(date);
  const dow = d.getUTCDay(); // 0=یکشنبه ... 6=شنبه
  const daysSinceSaturday = (dow + 1) % 7;
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - daysSinceSaturday);
  return start.toISOString().slice(0, 10);
}

function monthKey(date: Date): string {
  return dayKey(date).slice(0, 7);
}

function keyFor(date: Date, interval: Interval): string {
  if (interval === "day") return dayKey(date);
  if (interval === "week") return weekKey(date);
  return monthKey(date);
}

/** تبدیل کلید تهران به Date واقعی (نیمه‌شب تهران، نمایش‌پذیر با تقویم شمسی) */
function dateFromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return tehranWallTimeToDate(y, m ?? 1, d ?? 1, 0, 0);
}

function buildBuckets(interval: Interval): Bucket[] {
  const count = INTERVALS[interval].buckets;
  const now = new Date();
  const buckets: Bucket[] = [];
  const seen = new Set<string>();

  // از امروز به عقب حرکت می‌کنیم و کلیدهای یکتا را جمع می‌کنیم
  if (interval === "month") {
    const t = shifted(now);
    for (let i = count - 1; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const start = dateFromKey(`${key}-01`);
      buckets.push({ key, label: INTERVALS[interval].label(start), startsAt: start });
    }
    return buckets;
  }

  const step = interval === "day" ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * step);
    const key = keyFor(d, interval);
    if (seen.has(key)) continue;
    seen.add(key);
    const start = dateFromKey(key);
    buckets.push({ key, label: INTERVALS[interval].label(start), startsAt: start });
  }
  return buckets;
}

function emptyAttendance(): Record<AttendanceStatusKey, number> {
  return { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, UNRECORDED: 0 };
}

function parseInterval(value: string | null): Interval {
  return value === "week" || value === "month" ? value : "day";
}

export async function GET(request: Request) {
  const admin = await requireAdminApi();
  if (!admin) {
    return NextResponse.json(
      { error: "دسترسی به تحلیل‌های مدیریتی فقط برای مدیر سامانه مجاز است." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const interval = parseInterval(searchParams.get("interval"));
  const buckets = buildBuckets(interval);
  const since = buckets[0]?.startsAt ?? new Date();
  const map = new Map<string, Point>(
    buckets.map((bucket) => [
      bucket.key,
      {
        key: bucket.key,
        label: bucket.label,
        learners: 0,
        submissions: 0,
        activity: 0,
        attendance: emptyAttendance(),
      },
    ])
  );

  const pointOf = (date: Date): Point | undefined => map.get(keyFor(date, interval));

  const [learners, submissions, attendance, sessions, assignments, tickets] =
    await Promise.all([
      db.user.findMany({
        where: { role: "STUDENT", createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      db.submission.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      db.attendanceRecord.findMany({
        where: { createdAt: { gte: since } },
        select: { status: true, createdAt: true },
      }),
      db.session.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      db.assignment.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      db.ticket.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
    ]);

  for (const row of learners) {
    const point = pointOf(row.createdAt);
    if (point) point.learners += 1;
  }

  for (const row of submissions) {
    const point = pointOf(row.createdAt);
    if (!point) continue;
    point.submissions += 1;
    point.activity += 1;
  }

  for (const row of attendance) {
    const point = pointOf(row.createdAt);
    if (!point) continue;
    if ((ATTENDANCE_STATUSES as readonly string[]).includes(row.status)) {
      point.attendance[row.status as AttendanceStatusKey] += 1;
    }
  }

  // فعالیت کل سامانه: جلسه + تکلیف + تیکت + ارسال پاسخ
  for (const rows of [sessions, assignments, tickets]) {
    for (const row of rows) {
      const point = pointOf(row.createdAt);
      if (point) point.activity += 1;
    }
  }

  const series = buckets.map(
    (bucket) => map.get(bucket.key)!
  );

  const totals = {
    learners: series.reduce((sum, p) => sum + p.learners, 0),
    submissions: series.reduce((sum, p) => sum + p.submissions, 0),
    attendance: series.reduce(
      (acc, p) => {
        for (const status of ATTENDANCE_STATUSES) acc[status] += p.attendance[status];
        return acc;
      },
      emptyAttendance()
    ),
    activity: series.reduce((sum, p) => sum + p.activity, 0),
  };

  return NextResponse.json(
    {
      interval,
      rangeLabel:
        interval === "day" ? "۳۰ روز اخیر" : interval === "week" ? "۱۲ هفته اخیر" : "۱۲ ماه اخیر",
      series,
      totals,
      generatedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
