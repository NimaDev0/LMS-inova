import Link from "next/link";
import { ClipboardList, QrCode, Sparkles, TrendingUp, Trophy } from "lucide-react";
import { RankBadge } from "@/components/gamification/rank-badge";
import { faNumber } from "@/lib/utils";

/**
 * Hero داشبورد هنرجو — Modern Playful EdTech (آپدیت ۰۶.۱)
 *
 * - تصویرسازی سه‌بعدی باکیفیت (فایل محلی و بهینه، بدون درخواست خارجی)
 * - چیدمان مستقل از RTL: متن در ابتدا و تصویر در انتهای ردیف
 * - موبایل: تصویر کوچک و بالای متن؛ دسکتاپ: تصویر بزرگ در ستون کنار متن
 * - حرکت‌ها سبک و فقط transform/opacity؛ با prefers-reduced-motion خاموش می‌شود
 * - همه اعداد از داده واقعی صفحه گرفته می‌شوند
 */
export function StudentDashboardHero({
  fullName,
  coursesCount,
  openAssignments,
  badgesCount,
  totalScore,
  rankTitle,
  rankColor,
  overallRank,
  overallTotalStudents,
}: {
  fullName: string;
  coursesCount: number;
  openAssignments: number;
  badgesCount: number;
  totalScore: number;
  rankTitle: string;
  rankColor: string;
  overallRank: number | null;
  overallTotalStudents: number;
}) {
  return (
    <section className="rise relative isolate overflow-hidden rounded-[1.75rem] border border-white/10 bg-[linear-gradient(130deg,#3b2ba8_0%,#5b3ce0_42%,#4d8dff_100%)] p-4 text-white shadow-[0_24px_60px_-30px_rgba(54,35,150,0.85)] sm:rounded-[2rem] sm:p-7">
      {/* لایه‌های نور و بافت */}
      <div className="pointer-events-none absolute inset-0 bg-dots opacity-60" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-24 -start-10 size-64 rounded-full bg-[#b6a6ff]/35 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-28 end-24 size-72 rounded-full bg-[#57d8ff]/25 blur-3xl"
        aria-hidden="true"
      />

      {/* اشکال هندسی شناور — فقط دسکتاپ */}
      <div className="pointer-events-none absolute inset-0 hidden md:block" aria-hidden="true">
        <span className="float-slow absolute end-[34%] top-8 size-5 rotate-12 rounded-md bg-[linear-gradient(140deg,#ffe9a8,#f0a93a)] shadow-[0_8px_18px_-6px_rgba(0,0,0,0.4)]" />
        <span className="float-slower absolute end-[26%] bottom-10 size-4 -rotate-12 rounded-full bg-[linear-gradient(140deg,#8ff5c8,#0f9d63)] shadow-[0_8px_18px_-6px_rgba(0,0,0,0.4)]" />
        <span className="float-slow absolute start-[46%] bottom-6 size-3 rounded-sm bg-white/40" />
        <span className="float-slower absolute start-[40%] top-6 size-2.5 rounded-full bg-white/60" />
      </div>

      <div className="relative flex flex-col gap-4 sm:flex-row-reverse sm:items-center sm:justify-between sm:gap-6">
        <HeroArtwork />

        <div className="min-w-0 flex-1 space-y-3.5">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-white/90 backdrop-blur">
            <Sparkles className="size-3.5" aria-hidden="true" />
            به مسیر یادگیری‌ات برگشتی
          </p>

          <h1 className="break-words text-[1.55rem] font-black leading-tight sm:text-3xl">
            سلام <span className="text-[#ffe9a8]">{fullName}</span> 👋
          </h1>

          <p className="max-w-xl text-[13px] leading-relaxed text-white/85 sm:text-sm">
            {coursesCount > 0
              ? `${faNumber(coursesCount)} دوره فعال، ${faNumber(openAssignments)} تکلیف باز و ${
                  badgesCount > 0 ? `${faNumber(badgesCount)} نشان` : "مسیری تازه"
                } برای ادامه داری. یک قدم کوچک امروز، یک مهارت بزرگ فردا می‌سازد.`
              : "هنوز دوره‌ای برایت ثبت نشده است؛ به‌محض تخصیص دوره از سوی مرکز، همین‌جا نمایش داده می‌شود."}
          </p>

          <div className="flex flex-wrap gap-2 pt-0.5">
            <Link
              href="/dashboard/attendance/scan"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-[#4a34c4] shadow-[0_10px_20px_-12px_rgba(0,0,0,0.7)] transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.97]"
            >
              <QrCode className="size-4" aria-hidden="true" />
              ثبت حضور با QR
            </Link>
            <Link
              href="/dashboard/assignments"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur transition-colors duration-150 hover:bg-white/25"
            >
              <ClipboardList className="size-4" aria-hidden="true" />
              تکالیف من
            </Link>
            <Link
              href="/dashboard/progress"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur transition-colors duration-150 hover:bg-white/25"
            >
              <TrendingUp className="size-4" aria-hidden="true" />
              پیشرفت من
            </Link>
          </div>

          <dl className="grid grid-cols-3 gap-2 pt-1">
            <div className="rounded-2xl bg-white/12 px-2.5 py-2 text-center backdrop-blur">
              <dt className="text-[10px] font-semibold text-white/75">امتیاز کل</dt>
              <dd className="mt-0.5 text-lg font-black tabular-nums">{faNumber(totalScore)}</dd>
            </div>
            <div className="rounded-2xl bg-white/12 px-2.5 py-2 text-center backdrop-blur">
              <dt className="text-[10px] font-semibold text-white/75">رتبه کلی</dt>
              <dd className="mt-0.5 text-lg font-black tabular-nums">
                {overallRank ? faNumber(overallRank) : "—"}
              </dd>
            </div>
            <div className="rounded-2xl bg-white/12 px-2.5 py-2 text-center backdrop-blur">
              <dt className="text-[10px] font-semibold text-white/75">نشان</dt>
              <dd className="mt-0.5 text-lg font-black tabular-nums">{faNumber(badgesCount)}</dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-white/85">
            <Trophy className="size-3.5" aria-hidden="true" />
            مقام فعلی
            <RankBadge
              title={rankTitle}
              color={rankColor}
              size="sm"
              className="border-white/25 bg-white/15 text-white"
            />
            <span className="text-white/60">
              از {faNumber(overallTotalStudents)} هنرجو
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

/** تصویرسازی سه‌بعدی Hero — تصویر محلی ۶۵ کیلوبایتی، بدون وابستگی خارجی */
function HeroArtwork() {
  return (
    <div className="group relative mx-auto shrink-0 sm:mx-0">
      <div
        className="pointer-events-none absolute -inset-4 rounded-[2rem] bg-[radial-gradient(circle_at_35%_25%,rgba(255,255,255,0.35),transparent_62%)] blur-xl"
        aria-hidden="true"
      />
      <div className="float-slow relative">
        <div className="relative transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-[1.02]">
          {/* آپدیت ۱۷: تصویر جدید داشبورد هنرجو — فایل محلی و بهینه با شفافیت حفظ‌شده.
              ارتفاع ثابت و عرض خودکار، نسبت تصویر را بدون کشیدگی/برش نگه می‌دارد. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/hero-inova-mascot.webp"
            alt="ماسکوت سه‌بعدی دستیار آموزشی اینوا"
            width={600}
            height={640}
            fetchPriority="high"
            decoding="async"
            className="h-32 w-auto max-w-[9rem] object-contain drop-shadow-[0_18px_30px_rgba(9,6,40,0.55)] sm:h-56 sm:max-w-none lg:h-64"
          />
        </div>
        <span className="absolute -bottom-2 -start-2 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-extrabold text-[#4a34c4] shadow-md">
          <Sparkles className="size-3" aria-hidden="true" />
          INOVA AI
        </span>
      </div>
    </div>
  );
}
