import Link from "next/link";
import { ClipboardList, QrCode, Sparkles, TrendingUp, Trophy } from "lucide-react";
import { RankBadge } from "@/components/gamification/rank-badge";
import { faNumber } from "@/lib/utils";

/** Local illustration and decorative orbits. All scores come from the dashboard. */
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
    <section className="student-hero rise">
      <div className="student-hero-inner">
        <HeroArtwork />

        <div className="student-welcome">
          <p className="student-welcome-label">
            <Sparkles className="size-3.5" aria-hidden="true" />
            به مسیر یادگیری‌ات برگشتی
          </p>

          <h1 className="text-2xl font-black leading-snug sm:text-3xl xl:text-4xl">
            سلام <span className="text-[#ffe7a0]">{fullName}</span> <span className="student-wave">👋</span>
          </h1>

          <p className="max-w-xl text-[13px] leading-7 text-white/95 sm:text-sm sm:leading-7">
            {coursesCount > 0
              ? `${faNumber(coursesCount)} دوره فعال، ${faNumber(openAssignments)} تکلیف باز و ${
                  badgesCount > 0 ? `${faNumber(badgesCount)} نشان` : "مسیری تازه"
                } برای ادامه داری. یک قدم کوچک امروز، یک مهارت بزرگ فردا می‌سازد.`
              : "هنوز دوره‌ای برایت ثبت نشده است؛ به‌محض تخصیص دوره از سوی مرکز، همین‌جا نمایش داده می‌شود."}
          </p>

          <div className="student-hero-actions">
            <Link href="/dashboard/attendance/scan">
              <QrCode className="size-4" aria-hidden="true" />
              ثبت حضور با QR
            </Link>
            <Link href="/dashboard/assignments">
              <ClipboardList className="size-4" aria-hidden="true" />
              تکالیف من
            </Link>
            <Link href="/dashboard/progress">
              <TrendingUp className="size-4" aria-hidden="true" />
              پیشرفت من
            </Link>
          </div>

          <dl className="student-scores">
            <div>
              <dt>امتیاز کل</dt>
              <dd>{faNumber(totalScore)}</dd>
            </div>
            <div>
              <dt>رتبه کلی</dt>
              <dd>
                {overallRank ? faNumber(overallRank) : "—"}
              </dd>
            </div>
            <div>
              <dt>نشان</dt>
              <dd>{faNumber(badgesCount)}</dd>
            </div>
          </dl>

          <div className="student-rank-label">
            <Trophy className="size-4 text-[#ffdf88]" aria-hidden="true" />
            مقام فعلی
            <RankBadge
              title={rankTitle}
              color={rankColor}
              size="sm"
              className="border-white/25 bg-white/15 text-white"
            />
            <span className="text-white/90">
              از {faNumber(overallTotalStudents)} هنرجو
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function HeroArtwork() {
  return (
    <div className="student-sky">
      <svg
        className="student-orbits"
        viewBox="0 0 440 316"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id="student-orbit" x1="0" x2="1" y1="0" y2="1">
            <stop stopColor="#c5fff0" stopOpacity=".09" />
            <stop offset=".54" stopColor="#abffed" stopOpacity=".74" />
            <stop offset="1" stopColor="#e9fff7" stopOpacity=".12" />
          </linearGradient>
          <radialGradient id="student-planet" cx=".28" cy=".2" r=".8">
            <stop stopColor="#fff8b0" />
            <stop offset=".52" stopColor="#ffbf52" />
            <stop offset="1" stopColor="#ee7942" />
          </radialGradient>
          <path id="student-star" d="M0-12Q1-2 10 0Q1 1 0 12Q-1 1-10 0Q-1-2 0-12" />
        </defs>
        <g stroke="url(#student-orbit)">
          <ellipse cx="220" cy="158" rx="206" ry="76" transform="rotate(-19 220 158)" />
          <ellipse cx="220" cy="158" rx="190" ry="90" transform="rotate(22 220 158)" strokeDasharray="4 7" />
          <circle cx="220" cy="158" r="141" opacity=".5" />
        </g>
        <g className="student-planet">
          <g transform="translate(78 79) rotate(-23)">
            <circle r="22" fill="url(#student-planet)" />
            <path d="M-21-5C-68 3-10 16 26 7Q56 0 21-5" stroke="#fff1bc" strokeWidth="4" strokeLinecap="round" />
            <path d="M-11-12Q-6-17 1-16" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".72" />
          </g>
        </g>
        <g fill="#ffdf88" className="student-stars">
          <use href="#student-star" x="333" y="46" />
          <use href="#student-star" x="103" y="237" />
          <use href="#student-star" x="389" y="151" />
        </g>
        <g fill="#c6fff7">
          <use href="#student-star" transform="translate(354 63) scale(.5)" />
          <use href="#student-star" transform="translate(44 176) scale(.8)" />
          <use href="#student-star" transform="translate(120 44) scale(.6)" />
          <circle cx="356" cy="238" r="5" />
          <circle cx="40" cy="135" r="3" />
          <circle cx="132" cy="272" r="3" />
          <circle cx="398" cy="105" r="3" />
        </g>
        <g className="student-comet" stroke="#ddfff9" strokeLinecap="round">
          <path d="m52 272 50-25m-41 28 24-12" strokeOpacity=".6" />
          <circle cx="102" cy="247" r="2" fill="white" />
        </g>
      </svg>
      <div className="student-mascot">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-inova-mascot.webp"
          alt="ماسکوت سه‌بعدی دستیار آموزشی اینوا"
          width={600}
          height={640}
          fetchPriority="high"
          decoding="async"
          className="h-full w-auto"
        />
        <span className="student-signature">
          <Sparkles className="size-3" aria-hidden="true" />
          INOVA AI
        </span>
      </div>
    </div>
  );
}
