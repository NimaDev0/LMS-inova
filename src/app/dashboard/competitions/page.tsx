import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CheckCircle2, Crown, Trophy, Zap } from "lucide-react";
import { requireStudent } from "@/lib/guards";
import {
  competitionPhase,
  competitionPageFromParam,
  listStudentCompetitionsPage,
  syncCompetitionNotifications,
} from "@/lib/competitions";
import { refreshCompetitionStatuses } from "@/lib/competition-schedule";
import {
  CompetitionCard,
  type CompetitionCardData,
} from "@/components/competitions/competition-card";
import { Card, CardContent } from "@/components/ui/card";
import { CompetitionPagination } from "@/components/competitions/pagination";
import { Button } from "@/components/ui/button";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مسابقات" };

export default async function StudentCompetitionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const student = await requireStudent();
  const params = await searchParams;
  const requestedPage = competitionPageFromParam(params.page);
  // وضعیت مسابقات منقضی‌شده پیش از رندر اصلاح می‌شود (مستقل از ساعت مرورگر)
  await refreshCompetitionStatuses();
  const competitionPage = await listStudentCompetitionsPage(student.id, {
    page: requestedPage,
  });
  const competitions = competitionPage.items;

  const now = new Date();
  const serverNow = now.toISOString();

  // اعلان‌های زمان‌محور با dedupeKey بررسی و در صورت نیاز ساخته می‌شوند
  await syncCompetitionNotifications(
    competitions.slice(0, 12).map((competition) => ({
      id: competition.id,
      title: competition.title,
      startsAt: competition.startsAt,
      endsAt: competition.endsAt,
      status: competition.status,
      isActive: competition.isActive,
      isArchived: competition.isArchived,
      endedAt: competition.endedAt,
      audienceType: competition.audienceType,
      courseId: competition.courseId,
    })),
    { now, onlyStudentId: student.id }
  );

  const cards: Array<{ phase: string; data: CompetitionCardData }> = competitions.map(
    (competition) => {
      const phase = competitionPhase(competition, now);
      const submission = competition.submissions[0] ?? null;
      const latestVersion = submission?.versions[0] ?? null;
      const judgment = submission?.judgments[0] ?? null;
      const cover = competition.files[0] ?? null;

      return {
        phase,
        data: {
          id: competition.id,
          title: competition.title,
          description: competition.description,
          audienceType: competition.audienceType,
          organizerName: competition.organizerName,
          courseTitle: competition.course
            ? competition.group
              ? `${competition.course.title} - ${competition.group.code}`
              : competition.course.title
            : null,
          startsAt: competition.startsAt.toISOString(),
          endsAt: competition.endsAt.toISOString(),
          phase,
          coverFileId: cover?.id ?? null,
          maxScore: competition.maxScore,
          href: `/dashboard/competitions/${competition.id}`,
          participation: submission
            ? {
                versionNo: latestVersion?.versionNo ?? 0,
                status: submission.status,
                graded: submission.status === "GRADED",
                score: judgment?.score ?? null,
                maxScore: judgment?.maxScore ?? null,
                lastSubmittedAt: submission.lastSubmittedAt.toISOString(),
              }
            : null,
          serverNow,
        },
      };
    }
  );

  const active = cards.filter((c) => c.phase === "ACTIVE");
  const upcoming = cards.filter((c) => c.phase === "SCHEDULED");
  const finished = cards.filter(
    (c) => c.phase === "COMPLETED" || c.phase === "CANCELLED"
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
            <Trophy className="size-6 text-primary" aria-hidden="true" />
            مسابقات
          </h1>
          <p className="text-sm text-muted-foreground">
            در مسابقات فعال شرکت کنید، پروژه خود را ارسال کنید و نتیجه داوری را ببینید. زمان‌بندی مسابقات
            بر اساس ساعت سرور کنترل می‌شود.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard/competitions/leaderboard">
            <Crown />
            لیدربورد مسابقات
          </Link>
        </Button>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryPill
          icon={<Zap className="size-4" />}
          label="در حال برگزاری"
          value={active.length}
          tone="bg-[linear-gradient(140deg,#43dfa2,#0f9d63)]"
        />
        <SummaryPill
          icon={<CalendarClock className="size-4" />}
          label="مسابقات آینده"
          value={upcoming.length}
          tone="bg-[linear-gradient(140deg,#a99aff,#7657f6)]"
        />
        <SummaryPill
          icon={<CheckCircle2 className="size-4" />}
          label="پایان‌یافته"
          value={finished.length}
          tone="bg-[linear-gradient(140deg,#6aa4ff,#3574e8)]"
        />
      </div>

      {active.length > 0 ? (
        <Section title="در حال برگزاری" cards={active.map((c) => c.data)} />
      ) : null}
      {upcoming.length > 0 ? (
        <Section title="مسابقات آینده" cards={upcoming.map((c) => c.data)} />
      ) : null}

      {finished.length > 0 ? (
        <Section title="مسابقات پایان‌یافته" cards={finished.map((c) => c.data)} />
      ) : null}

      <CompetitionPagination
        basePath="/dashboard/competitions"
        page={competitionPage.page}
        totalPages={competitionPage.totalPages}
        total={competitionPage.total}
        pageSize={competitionPage.pageSize}
        query={{}}
      />

      {competitionPage.total === 0 ? (
        <Card variant="inset">
          <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
            <Trophy className="size-10 text-muted-foreground/50" aria-hidden="true" />
            <p className="text-sm font-bold text-foreground">هنوز مسابقه‌ای برای شما تعریف نشده است</p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              مسابقات دوره‌های شما، مسابقات انتخابی و مسابقات سراسری سامانه در این صفحه نمایش داده
              می‌شوند.
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function Section({ title, cards }: { title: string; cards: CompetitionCardData[] }) {
  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-extrabold text-foreground">
        <span className="h-4 w-1 rounded-full bg-brand-gradient" aria-hidden="true" />
        {title}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <CompetitionCard key={card.id} data={card} />
        ))}
      </div>
    </section>
  );
}

function SummaryPill({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <Card variant="inset">
      <CardContent className="flex items-center gap-2.5 p-3">
        <span className={`icon-tile size-9 rounded-xl text-white ${tone}`}>{icon}</span>
        <div>
          <p className="text-[11px] font-semibold text-muted-foreground">{label}</p>
          <p className="text-lg font-extrabold text-foreground">{faNumber(value)}</p>
        </div>
      </CardContent>
    </Card>
  );
}
