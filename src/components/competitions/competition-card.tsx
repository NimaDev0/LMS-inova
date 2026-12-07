import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  CalendarClock,
  CalendarX2,
  Trophy,
  Users,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Countdown } from "@/components/competitions/countdown";
import {
  CompetitionJudgmentBadge,
  CompetitionPhaseBadge,
  CompetitionScorePill,
} from "@/components/competitions/status-badge";
import { COMPETITION_AUDIENCE_LABELS } from "@/lib/validation";
import { excerpt, formatJalaliDateTime, faNumber } from "@/lib/utils";

export interface CompetitionCardData {
  id: number;
  title: string;
  description: string;
  audienceType: string;
  organizerName: string;
  courseTitle: string | null;
  startsAt: string;
  endsAt: string;
  phase: string;
  coverFileId: number | null;
  maxScore: number;
  href: string;
  participation: {
    versionNo: number;
    status: string;
    graded: boolean;
    score: number | null;
    maxScore: number | null;
    lastSubmittedAt: string | null;
  } | null;
  serverNow: string;
}

/** کارت مسابقه — استفاده مشترک در پنل هنرجو و فهرست‌های مدیریتی */
export function CompetitionCard({ data }: { data: CompetitionCardData }) {
  const countdownTarget =
    data.phase === "SCHEDULED"
      ? { target: data.startsAt, label: "تا شروع مسابقه", done: "مسابقه آغاز شد" }
      : { target: data.endsAt, label: "تا پایان مسابقه", done: "زمان مسابقه پایان یافت" };

  return (
    <Card interactive className="group overflow-hidden">
      <Link href={data.href} className="block focus-visible:outline-none">
        <div className="relative aspect-[16/7] overflow-hidden bg-[linear-gradient(135deg,rgba(118,87,246,0.18),rgba(95,224,240,0.16))]">
          {data.coverFileId ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={`/api/competition-files/${data.coverFileId}?mode=inline`}
              alt={`کاور مسابقه ${data.title}`}
              className="size-full object-cover transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex size-full items-center justify-center">
              <Bot className="size-14 text-primary/50" aria-hidden="true" />
            </div>
          )}
          <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
            <CompetitionPhaseBadge phase={data.phase} />
            {data.participation ? (
              <CompetitionJudgmentBadge status={data.participation.status} />
            ) : null}
          </div>
        </div>

        <div className="space-y-3 p-4">
          <div className="space-y-1">
            <h3 className="line-clamp-2 text-sm font-extrabold leading-snug text-foreground">
              {data.title}
            </h3>
            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {excerpt(data.description, 120) || "توضیحی برای این مسابقه ثبت نشده است."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-inset px-2 py-0.5">
              <Users className="size-3" aria-hidden="true" />
              {COMPETITION_AUDIENCE_LABELS[data.audienceType] ?? data.audienceType}
            </span>
            {/* نام برگزارکننده و دوره */}
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-inset px-2 py-0.5">
              <Trophy className="size-3" aria-hidden="true" />
              {data.organizerName}
            </span>
            {data.courseTitle ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-inset px-2 py-0.5">
                {data.courseTitle}
              </span>
            ) : null}
          </div>

          <dl className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl bg-surface-inset px-2 py-1.5">
              <dt className="flex items-center gap-1 text-muted-foreground">
                <CalendarClock className="size-3" aria-hidden="true" />
                شروع
              </dt>
              <dd className="mt-0.5 font-bold text-foreground">
                {formatJalaliDateTime(data.startsAt)}
              </dd>
            </div>
            <div className="rounded-xl bg-surface-inset px-2 py-1.5">
              <dt className="flex items-center gap-1 text-muted-foreground">
                <CalendarX2 className="size-3" aria-hidden="true" />
                پایان
              </dt>
              <dd className="mt-0.5 font-bold text-foreground">
                {formatJalaliDateTime(data.endsAt)}
              </dd>
            </div>
          </dl>

          {data.phase === "SCHEDULED" || data.phase === "ACTIVE" ? (
            <Countdown
              targetIso={countdownTarget.target}
              serverNowIso={data.serverNow}
              label={countdownTarget.label}
              doneText={countdownTarget.done}
              tone={data.phase === "ACTIVE" ? "danger" : "default"}
            />
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
              {data.participation ? (
                <>
                  <span>نسخه {faNumber(data.participation.versionNo)}</span>
                  {data.participation.graded &&
                  data.participation.score !== null &&
                  data.participation.maxScore !== null ? (
                    <CompetitionScorePill
                      score={data.participation.score}
                      maxScore={data.participation.maxScore}
                    />
                  ) : null}
                </>
              ) : (
                <span>هنوز پاسخی ارسال نکرده‌اید</span>
              )}
              <span className="rounded-full bg-surface-inset px-2 py-0.5">
                سقف {faNumber(data.maxScore)} امتیاز
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-primary">
              مشاهده مسابقه
              <ArrowLeft className="size-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" />
            </span>
          </div>
        </div>
      </Link>
    </Card>
  );
}
