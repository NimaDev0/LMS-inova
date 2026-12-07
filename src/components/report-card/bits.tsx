/**
 * آپدیت ۱۶ — اجزای کوچک و مشترک رابط کارنامه
 * این برچسب‌ها فقط اطلاع‌رسانی هستند و هیچ دسترسی‌ای را محدود نمی‌کنند.
 */
import { CheckCircle2, CircleDashed, Sparkles } from "lucide-react";
import { cn, faNumber } from "@/lib/utils";
import type { AttendanceCounts } from "@/lib/attendance";
import type { ReportCardGrade, ReportCardStatus } from "@/lib/report-card";

const STATUS_STYLES: Record<ReportCardStatus, { label: string; className: string }> = {
  INCOMPLETE: {
    label: "در حال تکمیل",
    className: "bg-amber-50 text-amber-700 border-amber-200/70",
  },
  EVALUATED: {
    label: "دارای ارزیابی",
    className: "bg-blue-50 text-blue-700 border-blue-200/70",
  },
  COMPLETE: {
    label: "اطلاعات کامل موجود",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
  },
};

export function ReportStatusBadge({
  status,
  className,
}: {
  status: ReportCardStatus;
  className?: string;
}) {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
        style.className,
        className
      )}
    >
      {status === "COMPLETE" ? (
        <CheckCircle2 className="size-3" />
      ) : (
        <CircleDashed className="size-3" />
      )}
      {style.label}
    </span>
  );
}

/** برچسب وضعیت یک تکلیف در کارنامه — هیچ وضعیتی «صفر» تلقی نمی‌شود */
export function GradeStatusBadge({ grade }: { grade: ReportCardGrade }) {
  if (grade.score !== null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
        <CheckCircle2 className="size-3" />
        ارزیابی‌شده
      </span>
    );
  }
  if (grade.excluded) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
        خارج از محاسبات
      </span>
    );
  }
  if (grade.submissionStatus === "NEEDS_REVISION") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">
        نیازمند اصلاح
      </span>
    );
  }
  if (grade.submissionStatus) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">
        در انتظار ارزیابی
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500">
      ارسال نشده
    </span>
  );
}

/** درصد نمره — در نبود ارزیابی معتبر «بدون ارزیابی» نمایش داده می‌شود، نه صفر */
export function ScorePercent({
  percent,
  total,
  maxTotal,
  size = "md",
}: {
  percent: number | null;
  total: number;
  maxTotal: number;
  size?: "sm" | "md" | "lg";
}) {
  if (percent === null) {
    return (
      <span
        className={cn(
          "font-bold text-slate-400",
          size === "lg" ? "text-lg" : size === "sm" ? "text-[11px]" : "text-sm"
        )}
      >
        بدون ارزیابی
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-baseline gap-1.5">
      <span
        className={cn(
          "font-extrabold tabular-nums text-violet-600",
          size === "lg" ? "text-2xl" : size === "sm" ? "text-[13px]" : "text-base"
        )}
      >
        {faNumber(percent)}٪
      </span>
      <span className="text-[11px] font-semibold text-slate-400">
        {faNumber(Math.round(total * 10) / 10)} از {faNumber(Math.round(maxTotal * 10) / 10)}
      </span>
    </span>
  );
}

const ATTENDANCE_ITEMS = [
  { key: "PRESENT", label: "حاضر", className: "bg-emerald-50 text-emerald-700" },
  { key: "ABSENT", label: "غایب", className: "bg-red-50 text-red-700" },
  { key: "LATE", label: "تأخیر", className: "bg-amber-50 text-amber-700" },
  { key: "EXCUSED", label: "غیبت موجه", className: "bg-blue-50 text-blue-700" },
  { key: "UNRECORDED", label: "ثبت‌نشده", className: "bg-slate-100 text-slate-600" },
] as const;

/** خلاصه حضور و غیاب — فقط تعداد وضعیت‌های ثبت‌شده؛ بدون درصد و بدون امتیاز */
export function AttendanceSummary({
  attendance,
  className,
}: {
  attendance: AttendanceCounts & { heldSessions: number };
  className?: string;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap gap-1.5">
        {ATTENDANCE_ITEMS.map((item) => (
          <span
            key={item.key}
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
              item.className
            )}
          >
            {item.label} {faNumber(attendance[item.key])}
          </span>
        ))}
      </div>
      <p className="text-[11px] font-medium text-slate-400">
        جلسه‌های برگزارشده: {faNumber(attendance.heldSessions)} — «ثبت‌نشده» غیبت محسوب
        نمی‌شود.
      </p>
    </div>
  );
}

export function ReportCountPill({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Sparkles;
  label: string;
  value: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-inset px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
      <Icon className="size-3" />
      {label}: <span className="tabular-nums text-foreground">{value}</span>
    </span>
  );
}
