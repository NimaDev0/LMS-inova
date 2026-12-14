import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Crown, Trophy } from "lucide-react";
import { requireStudent } from "@/lib/guards";
import { db } from "@/lib/db";
import { listStudentCompetitions } from "@/lib/competitions";
import {
  computeCompetitionLeaderboard,
  computeCompetitionResults,
  loadCompetitionJudgments,
} from "@/lib/competition-leaderboard";
import {
  CompetitionLeaderboardTable,
  CompetitionPodium,
  CompetitionResultsTable,
} from "@/components/competitions/competition-leaderboard-view";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/inputs";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "لیدربورد مسابقات" };

export default async function StudentCompetitionLeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ competition?: string }>;
}) {
  const student = await requireStudent();
  const params = await searchParams;
  const requestedId = Number(params.competition) || null;

  // آپدیت ۲۶ — لیدربورد هنرجو فقط بین گروه‌های خودش محاسبه می‌شود
  const enrollmentGroups = await db.courseEnrollment.findMany({
    where: { studentId: student.id, groupId: { not: null } },
    select: { groupId: true },
  });
  const myGroupIds = Array.from(
    new Set(
      enrollmentGroups
        .map((row) => row.groupId)
        .filter((value): value is number => value !== null)
    )
  );

  const [competitions, overall] = await Promise.all([
    listStudentCompetitions(student.id),
    computeCompetitionLeaderboard({
      groupIds: myGroupIds.length > 0 ? myGroupIds : undefined,
    }),
  ]);

  const selected =
    competitions.find((competition) => competition.id === requestedId) ??
    competitions.find((competition) => competition.status !== "DRAFT") ??
    competitions[0] ??
    null;

  const [selectedResults, historyJudgments] = await Promise.all([
    // آپدیت ۱۳ — اطلاعات پایه مسابقه از فهرست همین صفحه پاس می‌شود (بدون کوئری تکراری)
    selected && "maxScore" in selected
      ? computeCompetitionResults(
          selected.id,
          {
            id: selected.id,
            title: selected.title,
            maxScore: selected.maxScore,
            isArchived: selected.isArchived,
          },
          { groupIds: myGroupIds.length > 0 ? myGroupIds : undefined }
        )
      : Promise.resolve({ rows: [] }),
    competitions.length > 0
      ? loadCompetitionJudgments({
          competitionIds: competitions.map((competition) => competition.id),
          groupIds: myGroupIds.length > 0 ? myGroupIds : undefined,
        })
      : Promise.resolve([]),
  ]);

  const myEntry = overall.find((row) => row.studentId === student.id) ?? null;
  const myRank = myEntry?.rank ?? null;

  // آپدیت ۱۳ — نتایج یک مسابقه هم فقط ۵۰ نفر اول را در HTML می‌آورد؛
  // ردیف خود هنرجو در صورت بودن خارج از این بازه، جداگانه نمایش داده می‌شود.
  const selectedTopRows = selectedResults.rows.slice(0, 50);
  const myResultRow =
    selectedResults.rows.find((row) => row.studentId === student.id) ?? null;
  const myResultOutsideTop =
    myResultRow && myResultRow.rank > selectedTopRows.length ? myResultRow : null;

  // آپدیت ۱۳ — فقط ۵۰ ردیف اول در HTML می‌آید؛ ردیف هنرجوی فعلی جداگانه نمایش داده می‌شود
  const topRows = overall.slice(0, 50);
  const myRowOutsideTop = myEntry && myEntry.rank > topRows.length ? myEntry : null;

  const history = competitions.map((competition) => {
    const rows = historyJudgments
      .filter((row) => row.competitionId === competition.id)
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.judgedAt.getTime() - b.judgedAt.getTime() ||
          a.studentId - b.studentId
      );
    const mine = rows.findIndex((row) => row.studentId === student.id);
    return {
      id: competition.id,
      title: competition.title,
      startsAt: competition.startsAt,
      results: rows.length,
      winnerName: rows[0]?.studentName ?? null,
      winnerScore: rows[0]?.score ?? null,
      myScore: mine >= 0 ? rows[mine].score : null,
      myRank: mine >= 0 ? mine + 1 : null,
    };
  });

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/competitions"
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
      >
        <ArrowRight className="size-3.5" />
        بازگشت به مسابقات
      </Link>

      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <Crown className="size-6 text-primary" aria-hidden="true" />
          لیدربورد مسابقات
        </h1>
        <p className="text-sm text-muted-foreground">
          رتبه‌بندی بر اساس نتایج واقعی داوری مسابقات — امتیاز هر مسابقه از آخرین داوری ثبت‌شده
          محاسبه می‌شود.
        </p>
      </header>

      <Card variant="inset">
        <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
          <div>
            <p className="text-[11px] font-semibold text-muted-foreground">جایگاه من</p>
            <p className="text-xl font-extrabold text-foreground">
              {myRank ? faNumber(myRank) : "—"}
              {myRank ? (
                <span className="ms-1 text-[11px] font-semibold text-muted-foreground">
                  از {faNumber(overall.length)}
                </span>
              ) : null}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-muted-foreground">مجموع امتیاز مسابقات</p>
            <p className="text-xl font-extrabold text-foreground">
              {faNumber(myEntry?.totalScore ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-muted-foreground">مسابقات / بردها</p>
            <p className="text-xl font-extrabold text-foreground">
              {faNumber(myEntry?.competitions ?? 0)}
              <span className="mx-1 text-muted-foreground">/</span>
              {faNumber(myEntry?.wins ?? 0)}
            </p>
          </div>
        </CardContent>
      </Card>

      <CompetitionPodium rows={overall} currentStudentId={student.id} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Trophy className="size-4 text-primary" aria-hidden="true" />
            رتبه‌بندی کلی مسابقات
          </CardTitle>
        </CardHeader>
        <CardContent>
          <CompetitionLeaderboardTable
            rows={topRows}
            currentStudentId={student.id}
            pinnedRow={myRowOutsideTop}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="gap-3">
          <CardTitle className="text-sm">رتبه‌بندی یک مسابقه</CardTitle>
          <form method="get" className="flex flex-wrap items-end gap-2">
            <NativeSelect
              name="competition"
              defaultValue={selected ? String(selected.id) : ""}
              aria-label="انتخاب مسابقه"
              className="max-w-72"
            >
              {competitions.length === 0 ? <option value="">مسابقه‌ای موجود نیست</option> : null}
              {competitions.map((competition) => (
                <option key={competition.id} value={competition.id}>
                  {competition.title}
                </option>
              ))}
            </NativeSelect>
            <Button type="submit" size="sm" variant="outline">
              نمایش نتایج
            </Button>
          </form>
        </CardHeader>
        <CardContent>
          {selected ? (
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-muted-foreground">
                {selected.title} · {formatJalaliDateTime(selected.startsAt)} تا{" "}
                {formatJalaliDateTime(selected.endsAt)}
              </p>
              <CompetitionResultsTable
                rows={selectedTopRows}
                pinnedRow={myResultOutsideTop}
              />
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">تاریخچه مسابقات</CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="rounded-xl bg-surface-inset px-3 py-6 text-center text-xs text-muted-foreground">
              هنوز مسابقه‌ای برای شما ثبت نشده است.
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {history.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/dashboard/competitions/${item.id}`}
                      className="truncate text-sm font-bold text-foreground hover:text-primary"
                    >
                      {item.title}
                    </Link>
                    <p className="text-[11px] text-muted-foreground">
                      {formatJalaliDateTime(item.startsAt)} · {faNumber(item.results)} نتیجه
                    </p>
                  </div>
                  <div className="text-[11px] font-semibold text-muted-foreground">
                    {item.winnerName
                      ? `برنده: ${item.winnerName} (${faNumber(item.winnerScore ?? 0)})`
                      : "بدون نتیجه"}
                  </div>
                  <div className="text-[11px] font-bold text-foreground">
                    {item.myScore !== null
                      ? `امتیاز من: ${faNumber(item.myScore)} · رتبه ${faNumber(item.myRank ?? 0)}`
                      : "بدون امتیاز"}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
