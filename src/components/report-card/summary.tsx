/**
 * آپدیت ۱۶ — خلاصه کارنامه کلی و بخش دستاوردها
 */
import type { ReactNode } from "react";
import {
  Award,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  Download,
  GraduationCap,
  MessageSquareText,
  Sparkles,
  Trophy,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/shared/stat-card";
import { AttendanceSummary, ReportStatusBadge } from "@/components/report-card/bits";
import { faNumber, formatJalaliDate } from "@/lib/utils";
import type { ReportCard } from "@/lib/report-card";

/** هدر هویتی + آمار کلی کارنامه — همیشه قابل مشاهده، حتی بدون نمره */
export function ReportSummaryPanel({
  report,
  pdfHref,
  actions,
}: {
  report: ReportCard;
  pdfHref?: string | null;
  actions?: ReactNode;
}) {
  const { summary, student } = report;

  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-2xl bg-brand-gradient p-5 text-white shadow-soft-lg sm:p-7">
        <div className="absolute inset-0 bg-dots" aria-hidden="true" />
        <div
          className="absolute -bottom-16 -start-8 size-48 rounded-full bg-white/10 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-violet-100/90">
              <GraduationCap className="size-3.5" />
              کارنامه آموزشی INOVA
            </p>
            <h1 className="text-2xl font-extrabold sm:text-3xl">{student.fullName}</h1>
            <p className="text-[11px] font-medium text-violet-100/80">
              شناسه کاربری: <span className="font-bold text-white">{student.username}</span>
            </p>
            <span className="inline-flex rounded-full bg-white/15 px-1 py-0.5">
              <span className="rounded-full bg-card px-1">
                <ReportStatusBadge status={summary.status} className="border-transparent bg-transparent" />
              </span>
            </span>
          </div>

          <div className="flex flex-col items-start gap-3 sm:items-end">
            <div className="rounded-xl bg-white/10 px-4 py-3 text-center backdrop-blur">
              <p className="text-[10px] font-semibold text-violet-100/80">درصد کلی کارنامه</p>
              {summary.percent === null ? (
                <p className="mt-0.5 text-lg font-extrabold">بدون ارزیابی</p>
              ) : (
                <p className="mt-0.5 text-2xl font-black tabular-nums">
                  {faNumber(summary.percent)}٪
                </p>
              )}
              <p className="text-[10px] text-violet-100/80">
                {faNumber(Math.round(summary.scoreTotal * 10) / 10)} از{" "}
                {faNumber(Math.round(summary.scoreMaxTotal * 10) / 10)} نمره ارزیابی‌شده
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {pdfHref ? (
                <Button asChild variant="secondary" size="sm" className="bg-card text-foreground hover:bg-secondary">
                  <a href={pdfHref}>
                    <Download />
                    دریافت PDF کارنامه
                  </a>
                </Button>
              ) : null}
              {actions}
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        <StatCard
          icon={BookOpen}
          value={faNumber(summary.courseCount)}
          label="دوره‌های مرتبط"
          tone="violet"
          index={0}
        />
        <StatCard
          icon={ClipboardCheck}
          value={faNumber(summary.assignmentCount)}
          label="تکالیف منتشرشده"
          tone="blue"
          index={1}
        />
        <StatCard
          icon={Award}
          value={faNumber(summary.evaluatedCount)}
          label="ارزیابی‌های معتبر ثبت‌شده"
          tone="emerald"
          index={2}
          hint={
            summary.pendingCount > 0 ? (
              <span className="text-xs font-semibold text-warning">
                {faNumber(summary.pendingCount)} در انتظار ارزیابی
              </span>
            ) : null
          }
        />
        <StatCard
          icon={MessageSquareText}
          value={faNumber(summary.feedbackCount)}
          label="بازخوردهای ثبت‌شده"
          tone="cyan"
          index={3}
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <CalendarCheck className="size-4 text-emerald-500" />
              خلاصه حضور و غیاب
            </CardTitle>
          </CardHeader>
          <CardContent>
            <AttendanceSummary attendance={summary.attendance} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Sparkles className="size-4 text-violet-500" />
              وضعیت اطلاعات کارنامه
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-[12px] leading-relaxed text-muted-foreground">
            <p className="flex flex-wrap items-center gap-2">
              وضعیت کلی: <ReportStatusBadge status={summary.status} />
            </p>
            <p>
              تکالیف ارسال‌نشده یا ارزیابی‌نشده صفر محسوب نمی‌شوند و در مخرج درصد قرار
              نمی‌گیرند. نمرات فقط برای ارزیابی‌های معتبر ثبت‌شده محاسبه می‌شوند.
            </p>
            {summary.notSubmittedCount > 0 ? (
              <p className="font-semibold text-amber-700">
                {faNumber(summary.notSubmittedCount)} تکلیف هنوز ارسال نشده است.
              </p>
            ) : null}
            {summary.percent === null ? (
              <p className="font-semibold text-slate-500">
                هنوز ارزیابی معتبری برای شما ثبت نشده است؛ کارنامه در دسترس باقی می‌ماند.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** دستاوردها — کاملاً جدا از نمرات درسی و بدون تأثیر بر محاسبات کارنامه */
export function AchievementsCard({ report }: { report: ReportCard }) {
  const { achievements } = report;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Trophy className="size-4 text-amber-500" />
          دستاوردها
        </CardTitle>
        <p className="text-[11px] text-muted-foreground">
          امتیازها، نشان‌ها و رتبه‌های گیمیفیکیشن؛ این بخش جدا از نمرات درسی است و در
          محاسبات کارنامه اثری ندارد.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-inset px-3 py-1 text-[11px] font-bold text-foreground">
            <Sparkles className="size-3 text-violet-500" />
            امتیاز گیمیفیکیشن: {faNumber(achievements.gamificationScore)}
          </span>
          {achievements.rankTitle ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-700">
              <Trophy className="size-3" />
              مقام: {achievements.rankTitle}
            </span>
          ) : null}
        </div>

        {achievements.badges.length === 0 ? (
          <p className="rounded-xl bg-surface-inset px-3 py-3 text-[11px] text-muted-foreground">
            هنوز نشانی دریافت نشده است.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {achievements.badges.map((badge) => (
              <li
                key={badge.id}
                className="flex items-center gap-1.5 rounded-full border border-violet-100 bg-violet-50/70 px-3 py-1.5 text-[11px] font-bold text-violet-700"
                title={badge.description || undefined}
              >
                <Award className="size-3.5" />
                <span className="max-w-[10rem] truncate">{badge.title}</span>
                <span className="text-xs font-medium text-primary">
                  {formatJalaliDate(badge.awardedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}

        <p className="text-[10px] font-medium text-muted-foreground">
          این بخش فقط امتیازهای خود شما را نمایش می‌دهد و رتبه مسابقات هرگز به‌عنوان نمره
          درسی نمایش داده نمی‌شود.
        </p>
      </CardContent>
    </Card>
  );
}
