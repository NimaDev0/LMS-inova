"use client";

import * as React from "react";
import {
  Activity,
  CalendarCheck,
  ClipboardList,
  RefreshCw,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { LineChart, type ChartSeries } from "@/components/analytics/line-chart";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { cn, faNumber } from "@/lib/utils";

type Interval = "day" | "week" | "month";
type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "UNRECORDED";

interface Point {
  key: string;
  label: string;
  learners: number;
  submissions: number;
  activity: number;
  attendance: Record<AttendanceStatus, number>;
}

interface AnalyticsPayload {
  interval: Interval;
  rangeLabel: string;
  series: Point[];
  totals: {
    learners: number;
    submissions: number;
    activity: number;
    attendance: Record<AttendanceStatus, number>;
  };
  generatedAt: string;
}

const INTERVAL_OPTIONS: { value: Interval; label: string }[] = [
  { value: "day", label: "روزانه" },
  { value: "week", label: "هفتگی" },
  { value: "month", label: "ماهانه" },
];

const ATTENDANCE_SERIES: { key: AttendanceStatus; name: string; color: string }[] = [
  { key: "PRESENT", name: "حاضر", color: "var(--success)" },
  { key: "ABSENT", name: "غایب", color: "var(--destructive)" },
  { key: "LATE", name: "تأخیر", color: "var(--achievement)" },
  { key: "EXCUSED", name: "موجه", color: "var(--info)" },
  { key: "UNRECORDED", name: "ثبت‌نشده", color: "var(--muted-foreground)" },
];

function ChartCard({
  title,
  description,
  source,
  icon: Icon,
  tone,
  children,
  footer,
}: {
  title: string;
  description: string;
  source: string;
  icon: typeof Activity;
  tone: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <section className="rise neu-raised min-w-0 overflow-hidden rounded-2xl p-5 sm:p-6">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className={cn("icon-tile size-10 shrink-0", tone)} aria-hidden="true">
            <Icon className="size-5" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-foreground sm:text-base">{title}</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
          </div>
        </div>
        {footer}
      </header>
      {children}
      <p className="mt-4 flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground/80">
        <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
        منبع داده: {source}
      </p>
    </section>
  );
}

function SkeletonChart() {
  return (
    <div className="space-y-3" aria-hidden="true">
      <div className="neu-inset h-[220px] animate-pulse rounded-xl" />
      <div className="flex justify-between">
        {Array.from({ length: 6 }).map((_, index) => (
          <span key={index} className="h-2 w-10 animate-pulse rounded-full bg-secondary" />
        ))}
      </div>
    </div>
  );
}

export function AdminAnalytics() {
  const [interval, setInterval] = React.useState<Interval>("day");
  const [data, setData] = React.useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(
    async (next: Interval, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/admin/analytics?interval=${next}`, {
          cache: "no-store",
          signal,
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? "دریافت تحلیل‌ها انجام نشد.");
        }
        const payload = (await res.json()) as AnalyticsPayload;
        setData(payload);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "خطای نامشخص در دریافت داده‌ها");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  React.useEffect(() => {
    const controller = new AbortController();
    void load(interval, controller.signal);
    return () => controller.abort();
  }, [interval, load]);

  const labels = data?.series.map((point) => point.label) ?? [];
  const seriesOf = (
    getter: (point: Point) => number,
    name: string,
    color: string
  ): ChartSeries => ({
    name,
    color,
    values: (data?.series ?? []).map(getter),
  });

  const attendanceSeries: ChartSeries[] = ATTENDANCE_SERIES.map((item) => ({
    name: item.name,
    color: item.color,
    values: (data?.series ?? []).map((point) => point.attendance[item.key]),
  }));

  const totals = data?.totals;
  const attendanceTotal = totals
    ? Object.values(totals.attendance).reduce((sum, value) => sum + value, 0)
    : 0;

  return (
    <div className="space-y-6">
      {/* فیلتر بازه */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="neu-inset flex items-center gap-1 rounded-full p-1"
          role="group"
          aria-label="بازه زمانی تحلیل"
        >
          {INTERVAL_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setInterval(option.value)}
              aria-pressed={interval === option.value}
              className={cn(
                "cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold transition-[background-color,color,box-shadow] duration-150",
                interval === option.value
                  ? "neu-raised bg-card text-primary"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-muted-foreground">
            {data?.rangeLabel ?? "در حال بارگذاری…"}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load(interval)}
            disabled={loading}
            aria-label="به‌روزرسانی تحلیل‌ها"
          >
            <RefreshCw className={cn(loading && "animate-spin")} />
            به‌روزرسانی
          </Button>
        </div>
      </div>

      {error ? (
        <div
          className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      {/* شاخص‌های کلیدی */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={UserPlus}
          tone="violet"
          value={loading ? "…" : faNumber(totals?.learners ?? 0)}
          label="هنرجوی جدید در بازه"
          index={0}
        />
        <StatCard
          icon={ClipboardList}
          tone="blue"
          value={loading ? "…" : faNumber(totals?.submissions ?? 0)}
          label="پاسخ تکلیف ارسال‌شده"
          index={1}
        />
        <StatCard
          icon={CalendarCheck}
          tone="emerald"
          value={loading ? "…" : faNumber(attendanceTotal)}
          label="رکورد حضور در بازه"
          index={2}
        />
        <StatCard
          icon={Activity}
          tone="amber"
          value={loading ? "…" : faNumber(totals?.activity ?? 0)}
          label="رویداد فعالیت سامانه"
          index={3}
        />
      </section>

      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        <ChartCard
          title="روند ثبت‌نام هنرجویان"
          description="تعداد حساب‌های هنرجوی ساخته‌شده در هر بازه"
          source="تاریخ ایجاد حساب‌های نقش STUDENT"
          icon={UserPlus}
          tone="bg-[linear-gradient(140deg,#8f74ff,#6144ea)] text-white"
          footer={
            <span className="rounded-full bg-surface-inset px-2.5 py-1 text-[10px] font-bold text-muted-foreground">
              مجموع: {loading ? "…" : faNumber(totals?.learners ?? 0)}
            </span>
          }
        >
          {loading ? (
            <SkeletonChart />
          ) : (
            <LineChart
              labels={labels}
              series={[seriesOf((p) => p.learners, "هنرجوی جدید", "var(--brand-violet)")]}
              ariaLabel={`نمودار روند ثبت‌نام هنرجویان؛ مجموع ${faNumber(
                totals?.learners ?? 0
              )} حساب در ${data?.rangeLabel ?? ""}`}
            />
          )}
        </ChartCard>

        <ChartCard
          title="روند فعالیت تکالیف"
          description="تعداد پاسخ‌های ارسال‌شده توسط هنرجویان"
          source="تاریخ ایجاد پاسخ تکالیف (Submission)"
          icon={ClipboardList}
          tone="bg-[linear-gradient(140deg,#6aa4ff,#3574e8)] text-white"
          footer={
            <span className="rounded-full bg-surface-inset px-2.5 py-1 text-[10px] font-bold text-muted-foreground">
              مجموع: {loading ? "…" : faNumber(totals?.submissions ?? 0)}
            </span>
          }
        >
          {loading ? (
            <SkeletonChart />
          ) : (
            <LineChart
              labels={labels}
              series={[seriesOf((p) => p.submissions, "پاسخ ارسال‌شده", "var(--brand-blue)")]}
              ariaLabel={`نمودار روند ارسال پاسخ تکالیف؛ مجموع ${faNumber(
                totals?.submissions ?? 0
              )} پاسخ در ${data?.rangeLabel ?? ""}`}
            />
          )}
        </ChartCard>

        <ChartCard
          title="روند حضور و غیاب"
          description="تعداد رکوردهای ثبت‌شده به تفکیک وضعیت (بدون درصد یا امتیاز)"
          source="رکوردهای AttendanceRecord بر اساس تاریخ ثبت"
          icon={CalendarCheck}
          tone="bg-[linear-gradient(140deg,#43dfa2,#0f9d63)] text-white"
        >
          {loading ? (
            <SkeletonChart />
          ) : (
            <LineChart
              labels={labels}
              series={attendanceSeries}
              ariaLabel={`نمودار روند حضور و غیاب با پنج سری وضعیت؛ مجموع ${faNumber(
                attendanceTotal
              )} رکورد در ${data?.rangeLabel ?? ""}`}
            />
          )}
        </ChartCard>

        <ChartCard
          title="فعالیت کلی سامانه"
          description="جمع جلسات، تکالیف، پیام‌ها و پاسخ‌های ارسال‌شده"
          source="تاریخ ایجاد جلسه، تکلیف، پیام و پاسخ تکلیف"
          icon={TrendingUp}
          tone="bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white"
          footer={
            <span className="rounded-full bg-surface-inset px-2.5 py-1 text-[10px] font-bold text-muted-foreground">
              مجموع: {loading ? "…" : faNumber(totals?.activity ?? 0)}
            </span>
          }
        >
          {loading ? (
            <SkeletonChart />
          ) : (
            <LineChart
              labels={labels}
              series={[seriesOf((p) => p.activity, "رویداد فعالیت", "var(--brand-lavender)")]}
              ariaLabel={`نمودار فعالیت کلی سامانه؛ مجموع ${faNumber(
                totals?.activity ?? 0
              )} رویداد در ${data?.rangeLabel ?? ""}`}
            />
          )}
        </ChartCard>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        همه نمودارها از داده واقعی دیتابیس ساخته می‌شوند. اگر در بازه انتخابی رکوردی وجود نداشته باشد،
        به‌جای داده ساختگی، وضعیت خالی نمایش داده می‌شود. مبنای زمانی: Asia/Tehran.
      </p>
    </div>
  );
}
