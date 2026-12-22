/**
 * تحلیل‌های مدیریتی — ماژول سرور
 *
 * - بازه‌ها دقیقاً بر اساس ساعت تهران محاسبه می‌شوند:
 *   روزانه: فقط امروز (۰۰:۰۰ تا ۲۳:۵۹:۵۹) — ۲۴ سطل ساعتی
 *   هفتگی: ۷ روز اخیر شامل امروز — ۷ سطل روزانه
 *   ماهانه: ۳۰ روز اخیر شامل امروز — ۳۰ سطل روزانه
 * - فیلتر بازه در خود دیتابیس اعمال می‌شود.
 * - همه شمارش‌ها با یک Query تجمیعی (UNION ALL + GROUP BY) در دیتابیس
 *   محاسبه می‌شوند؛ هیچ رکورد خامی به حافظه یا مرورگر فرستاده نمی‌شود.
 * - کش کوتاه‌مدت در حافظه پردازش با امضای تغییر فایل دیتابیس؛ هر نوشتن در
 *   دیتابیس یا تغییر بازه، نتیجه قدیمی را بی‌اعتبار می‌کند.
 */
import { promises as fs } from "fs";
import path from "path";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { dateToTehranParts, faDigits, tehranWallTimeToDate } from "@/lib/jalali";

export const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"] as const;
export type AttendanceStatusKey = (typeof ATTENDANCE_STATUSES)[number];
export type Interval = "day" | "week" | "month";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

const jalaliDayFormatter = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "short",
  day: "numeric",
});

export interface AnalyticsPoint {
  key: string;
  label: string;
  learners: number;
  submissions: number;
  activity: number;
  attendance: Record<AttendanceStatusKey, number>;
}

export interface AnalyticsPayload {
  interval: Interval;
  rangeLabel: string;
  rangeStart: string;
  rangeEnd: string;
  rangeKey: string;
  series: AnalyticsPoint[];
  totals: {
    learners: number;
    submissions: number;
    activity: number;
    attendance: Record<AttendanceStatusKey, number>;
  };
  generatedAt: string;
  cacheStatus?: "hit" | "miss";
}

export interface AnalyticsRange {
  interval: Interval;
  rangeStart: Date;
  rangeEnd: Date;
  rangeKey: string;
  rangeLabel: string;
  bucketMs: number;
  buckets: { key: string; label: string }[];
}

function emptyAttendance(): Record<AttendanceStatusKey, number> {
  return { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, UNRECORDED: 0 };
}

function isAttendanceStatus(value: string): value is AttendanceStatusKey {
  return (ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

export function parseInterval(value: string | null): Interval {
  return value === "week" || value === "month" ? value : "day";
}

function gregorianDateKey(value: Date): string {
  const t = dateToTehranParts(value);
  return `${t.gy}-${String(t.gm).padStart(2, "0")}-${String(t.gd).padStart(2, "0")}`;
}

/** محاسبه بازه و سطل‌ها بر اساس ساعت تهران */
export function resolveAnalyticsRange(interval: Interval, now: Date = new Date()): AnalyticsRange {
  const today = dateToTehranParts(now);
  const todayUtc = Date.UTC(today.gy, today.gm - 1, today.gd);

  const dayStart = (daysAgo: number): Date => {
    const d = new Date(todayUtc);
    d.setUTCDate(d.getUTCDate() - daysAgo);
    return tehranWallTimeToDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 0, 0, 0);
  };

  // پایان امروز به وقت تهران: ۲۳:۵۹:۵۹.۹۹۹
  const todayEnd = new Date(
    tehranWallTimeToDate(today.gy, today.gm, today.gd, 23, 59, 59).getTime() + 999
  );
  const todayLabel = jalaliDayFormatter.format(now);

  if (interval === "day") {
    const rangeStart = dayStart(0);
    const buckets = Array.from({ length: 24 }, (_, hour) => ({
      key: `h${hour}`,
      label: `${faDigits(String(hour).padStart(2, "0"))}:۰۰`,
    }));
    return {
      interval,
      rangeStart,
      rangeEnd: todayEnd,
      rangeKey: `day:${rangeStart.getTime()}:${todayEnd.getTime()}`,
      rangeLabel: `امروز (${todayLabel}) — ۰۰:۰۰ تا ۲۳:۵۹ به وقت تهران`,
      bucketMs: HOUR_MS,
      buckets,
    };
  }

  const days = interval === "week" ? 7 : 30;
  const rangeStart = dayStart(days - 1);
  const buckets = Array.from({ length: days }, (_, index) => {
    const start = dayStart(days - 1 - index);
    return { key: gregorianDateKey(start), label: jalaliDayFormatter.format(start) };
  });
  const startLabel = jalaliDayFormatter.format(rangeStart);
  return {
    interval,
    rangeStart,
    rangeEnd: todayEnd,
    rangeKey: `${interval}:${rangeStart.getTime()}:${todayEnd.getTime()}`,
    rangeLabel:
      interval === "week"
        ? `۷ روز اخیر شامل امروز — ${startLabel} تا ${todayLabel}`
        : `۳۰ روز اخیر شامل امروز — ${startLabel} تا ${todayLabel}`,
    bucketMs: DAY_MS,
    buckets,
  };
}

interface MetricRow {
  metric: string;
  status: string | null;
  bucket: number | bigint;
  c: number | bigint;
}

/** دریافت تجمیعی همه سری‌ها با یک Query در دیتابیس */
export async function queryAnalyticsFresh(range: AnalyticsRange): Promise<AnalyticsPayload> {
  const startMs = range.rangeStart.getTime();
  const endMs = range.rangeEnd.getTime();
  const bucketMs = range.bucketMs;

  const rows = await db.$queryRaw<MetricRow[]>(Prisma.sql`
    SELECT 'learners' AS metric, '' AS status,
           CAST((createdAt - ${startMs}) / ${bucketMs} AS INTEGER) AS bucket, COUNT(*) AS c
    FROM "User"
    WHERE role = 'STUDENT' AND createdAt >= ${startMs} AND createdAt <= ${endMs}
    GROUP BY 3
    UNION ALL
    SELECT 'submissions', '',
           CAST((createdAt - ${startMs}) / ${bucketMs} AS INTEGER), COUNT(*)
    FROM "Submission"
    WHERE createdAt >= ${startMs} AND createdAt <= ${endMs}
    GROUP BY 3
    UNION ALL
    SELECT 'attendance', status,
           CAST((createdAt - ${startMs}) / ${bucketMs} AS INTEGER), COUNT(*)
    FROM "AttendanceRecord"
    WHERE createdAt >= ${startMs} AND createdAt <= ${endMs}
    GROUP BY 2, 3
    UNION ALL
    SELECT 'sessions', '',
           CAST((createdAt - ${startMs}) / ${bucketMs} AS INTEGER), COUNT(*)
    FROM "Session"
    WHERE createdAt >= ${startMs} AND createdAt <= ${endMs}
    GROUP BY 3
    UNION ALL
    SELECT 'assignments', '',
           CAST((createdAt - ${startMs}) / ${bucketMs} AS INTEGER), COUNT(*)
    FROM "Assignment"
    WHERE createdAt >= ${startMs} AND createdAt <= ${endMs}
    GROUP BY 3
    UNION ALL
    SELECT 'tickets', '',
           CAST((createdAt - ${startMs}) / ${bucketMs} AS INTEGER), COUNT(*)
    FROM "Ticket"
    WHERE createdAt >= ${startMs} AND createdAt <= ${endMs}
    GROUP BY 3
  `);

  const points: AnalyticsPoint[] = range.buckets.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    learners: 0,
    submissions: 0,
    activity: 0,
    attendance: emptyAttendance(),
  }));

  for (const row of rows) {
    const index = Number(row.bucket);
    const count = Number(row.c);
    if (!Number.isFinite(index) || !Number.isFinite(count) || count <= 0) continue;
    if (index < 0 || index >= points.length) continue;
    const point = points[index]!;
    switch (row.metric) {
      case "learners":
        point.learners += count;
        break;
      case "submissions":
        point.submissions += count;
        point.activity += count;
        break;
      case "attendance": {
        const status = row.status ?? "";
        if (isAttendanceStatus(status)) point.attendance[status] += count;
        break;
      }
      default:
        // جلسه، تکلیف و تیکت — هر کدام یک رویداد فعالیت
        point.activity += count;
        break;
    }
  }

  const totals = {
    learners: 0,
    submissions: 0,
    activity: 0,
    attendance: emptyAttendance(),
  };
  for (const point of points) {
    totals.learners += point.learners;
    totals.submissions += point.submissions;
    totals.activity += point.activity;
    for (const status of ATTENDANCE_STATUSES) totals.attendance[status] += point.attendance[status];
  }

  return {
    interval: range.interval,
    rangeLabel: range.rangeLabel,
    rangeStart: range.rangeStart.toISOString(),
    rangeEnd: range.rangeEnd.toISOString(),
    rangeKey: range.rangeKey,
    series: points,
    totals,
    generatedAt: new Date().toISOString(),
  };
}

// ===============================================================
// کش در حافظه پردازش
// کلید: بازه (interval + مرزهای دقیق تهران)
// امضا: زمان تغییر و حجم فایل دیتابیس SQLite (و فایل‌های جانبی)
// هر نوشتن جدید در دیتابیس امضا را عوض می‌کند و نتیجه قدیمی نمایش داده نمی‌شود.
// ===============================================================

interface CacheEntry {
  signature: string;
  payload: AnalyticsPayload;
}

const MAX_CACHE_ENTRIES = 12;
const payloadCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<AnalyticsPayload>>();

function resolveDbFilePath(): string | null {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.startsWith("file:")) return null;
  const raw = url.slice("file:".length).split("?")[0] ?? "";
  if (!raw || raw === ":memory:") return null;
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), "prisma", raw);
}

async function dataSignature(): Promise<string | null> {
  const file = resolveDbFilePath();
  if (!file) return null;
  const parts: string[] = [];
  for (const suffix of ["", "-wal", "-journal"]) {
    try {
      const stat = await fs.stat(file + suffix);
      parts.push(`${suffix}:${stat.mtimeMs}:${stat.size}`);
    } catch {
      // فایل جانبی وجود ندارد
    }
  }
  return parts.length > 0 ? parts.join("|") : null;
}

/** پاک‌کردن کش — فقط برای تست‌ها و سنجش عملکرد */
export function clearAnalyticsCache(): void {
  payloadCache.clear();
  inFlight.clear();
}

export async function getAdminAnalytics(
  interval: Interval,
  now: Date = new Date()
): Promise<AnalyticsPayload> {
  const range = resolveAnalyticsRange(interval, now);
  const signature = await dataSignature();

  if (signature) {
    const hit = payloadCache.get(range.rangeKey);
    if (hit && hit.signature === signature) {
      return { ...hit.payload, cacheStatus: "hit" };
    }
  }

  const flightKey = `${range.rangeKey}|${signature ?? "nocache"}`;
  const pending = inFlight.get(flightKey);
  if (pending) {
    const payload = await pending;
    return { ...payload, cacheStatus: "hit" };
  }

  const work = queryAnalyticsFresh(range)
    .then((payload) => {
      if (signature) {
        payloadCache.delete(range.rangeKey);
        payloadCache.set(range.rangeKey, { signature, payload });
        if (payloadCache.size > MAX_CACHE_ENTRIES) {
          const oldest = payloadCache.keys().next().value;
          if (oldest !== undefined) payloadCache.delete(oldest);
        }
      }
      return payload;
    })
    .finally(() => {
      inFlight.delete(flightKey);
    });

  inFlight.set(flightKey, work);
  const payload = await work;
  return { ...payload, cacheStatus: "miss" };
}
