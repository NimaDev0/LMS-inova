import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardList, Crown, History, ShieldAlert, Trophy } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { db } from "@/lib/db";
import {
  competitionHistoryDependencies,
  computeCompetitionLeaderboard,
  computeCompetitionResults,
  listCompetitionHistory,
  previewResultsDeletion,
} from "@/lib/competition-leaderboard";
import {
  CompetitionLeaderboardTable,
  CompetitionPodium,
  CompetitionResultsTable,
} from "@/components/competitions/competition-leaderboard-view";
import {
  ArchiveToggle,
  DeleteResultsPanel,
  PurgeHistoryPanel,
} from "@/components/competitions/leaderboard-admin-panels";
import { CompetitionAuditLogPanel } from "@/components/competitions/audit-log-panel";
import { listCompetitionAuditLogsPage } from "@/lib/competition-audit-log";
import { COMPETITION_AUDIT_PAGE_SIZE } from "@/lib/competition-audit-log-shared";
import { JalaliDateField } from "@/components/schedule/jalali-date-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/inputs";
import {
  endOfTehranDay,
  parseDateFilterValue,
  storageDateToJalaliString,
} from "@/lib/jalali";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "لیدربورد و تاریخچه مسابقات" };

const AUDIT_ACTION_LABELS: Record<string, string> = {
  JUDGMENT_RECORDED: "ثبت داوری",
  JUDGMENT_CORRECTED: "اصلاح داوری",
  RESULTS_DELETED: "حذف نتایج",
  HISTORY_PURGED: "حذف دائمی تاریخچه",
  COMPETITION_CREATED: "ایجاد مسابقه",
  COMPETITION_DRAFT_CREATED: "ایجاد پیش‌نویس مسابقه",
  COMPETITION_UPDATED: "ویرایش مسابقه",
  COMPETITION_STARTED: "شروع مسابقه",
  COMPETITION_AUTO_ENDED: "پایان خودکار مسابقه",
  COMPETITION_ENDED_MANUALLY: "پایان دستی مسابقه",
  COMPETITION_JUDGED: "داوری مسابقه",
  COMPETITION_SCORE_CORRECTED: "اصلاح امتیاز داوری",
  COMPETITION_ARCHIVED: "آرشیو مسابقه",
  COMPETITION_UNARCHIVED: "بازگردانی از آرشیو",
  COMPETITION_CANCELLED: "لغو مسابقه",
  COMPETITION_REACTIVATED: "بازفعال‌سازی",
  SUBMISSION_CREATED: "ثبت پاسخ هنرجو",
  SUBMISSION_REPLACED: "جایگزینی پاسخ هنرجو",
  SCORES_ATTACHED: "اتصال امتیازها",
  SCORES_DETACHED: "جداسازی امتیازها",
};

function single(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function idList(value: string | string[] | undefined): number[] {
  if (!value) return [];
  const raw = Array.isArray(value) ? value : [value];
  return Array.from(
    new Set(
      raw
        .flatMap((item) => item.split(/[,\s]+/))
        .map((item) => Number(item))
        .filter((item) => Number.isInteger(item) && item > 0)
    )
  );
}

export default async function AdminCompetitionLeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const params = await searchParams;

  const q = single(params.q).trim();
  const fromDate = parseDateFilterValue(single(params.from));
  const toDate = parseDateFilterValue(single(params.to));
  const requestedCompetition = Number(single(params.competition)) || null;
  const requestedResultIds = idList(params.results);

  // آپدیت ۲۶ — فیلتر گروه لیدربورد مسابقات
  const requestedGroupId = Number(single(params.groupId)) || null;
  const groupOptions = await db.courseGroup.findMany({
    orderBy: [{ courseId: "asc" }, { letter: "asc" }, { term: "asc" }],
    select: { id: true, code: true, course: { select: { title: true } } },
  });
  const validGroupId =
    requestedGroupId && groupOptions.some((group) => group.id === requestedGroupId)
      ? requestedGroupId
      : null;
  const groupIds = validGroupId ? [validGroupId] : undefined;

  const [overall, history] = await Promise.all([
    computeCompetitionLeaderboard({
      search: q || undefined,
      from: fromDate ?? undefined,
      to: toDate ? endOfTehranDay(toDate) : undefined,
      groupIds,
    }),
    listCompetitionHistory({ search: q || undefined, limit: 100 }),
  ]);

  const selectedId =
    requestedCompetition ??
    history.find((row) => row.results > 0)?.competitionId ??
    history[0]?.competitionId ??
    null;

  // آپدیت ۱۳ — اطلاعات پایه مسابقه از تاریخچهٔ همین صفحه پاس می‌شود (بدون کوئری تکراری)
  const selectedHistory = history.find((row) => row.competitionId === selectedId) ?? null;
  const [selected, dependencies, audit] = await Promise.all([
    selectedId
      ? computeCompetitionResults(
          selectedId,
          selectedHistory
            ? {
                id: selectedHistory.competitionId,
                title: selectedHistory.title,
                maxScore: selectedHistory.maxScore,
                isArchived: selectedHistory.isArchived,
              }
            : null,
          { groupIds }
        )
      : Promise.resolve({ competition: null, rows: [] }),
    selectedId ? competitionHistoryDependencies(selectedId) : Promise.resolve(null),
    listCompetitionAuditLogsPage(params.auditPage),
  ]);

  // فیلترهای فعلی صفحه در لینک‌های صفحه‌بندی تاریخچه حفظ می‌شوند
  const auditQuery = {
    q: single(params.q) || undefined,
    from: single(params.from) || undefined,
    to: single(params.to) || undefined,
    competition: single(params.competition) || undefined,
    groupId: validGroupId ? String(validGroupId) : undefined,
  };

  const validResultIds = requestedResultIds.filter((id) =>
    selected.rows.some((row) => row.judgmentId === id)
  );
  const impact =
    validResultIds.length > 0
      ? await previewResultsDeletion({ judgmentIds: validResultIds })
      : null;

  const totalResults = history.reduce((sum, row) => sum + row.results, 0);
  const competitionsWithResults = history.filter((row) => row.results > 0).length;

  return (
    <div className="space-y-6">
      <Link
        href="/admin/competitions"
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
      >
        <ArrowRight className="size-3.5" />
        بازگشت به مدیریت مسابقات
      </Link>

      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <Crown className="size-6 text-primary" aria-hidden="true" />
          لیدربورد و تاریخچه مسابقات
        </h1>
        <p className="text-sm text-muted-foreground">
          مشاهده رتبه‌بندی مسابقات، آرشیو، حذف نتایج و مدیریت تاریخچه — همه بر اساس نتایج واقعی داوری.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-4">
        <SummaryPill label="نتایج ثبت‌شده" value={totalResults} />
        <SummaryPill label="شرکت‌کنندگان" value={overall.length} />
        <SummaryPill label="مسابقات دارای نتیجه" value={competitionsWithResults} />
        <SummaryPill label="مسابقات" value={history.length} />
      </div>

      <form method="get" className="neu-inset flex flex-wrap items-end gap-3 rounded-2xl p-3">
        <div className="min-w-40 flex-1 space-y-1">
          <Label htmlFor="lb-q" className="text-[11px]">
            جست‌وجو
          </Label>
          <Input
            id="lb-q"
            name="q"
            defaultValue={q}
            placeholder="نام هنرجو یا عنوان مسابقه…"
          />
        </div>
        <div className="min-w-44 flex-1 space-y-1">
          <Label htmlFor="lb-competition" className="text-[11px]">
            مسابقه
          </Label>
          <NativeSelect
            id="lb-competition"
            name="competition"
            defaultValue={selectedId ? String(selectedId) : ""}
          >
            <option value="">— انتخاب مسابقه —</option>
            {history.map((row) => (
              <option key={row.competitionId} value={row.competitionId}>
                {row.title}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="min-w-44 flex-1 space-y-1">
          <Label htmlFor="lb-group" className="text-[11px]">
            گروه
          </Label>
          <NativeSelect
            id="lb-group"
            name="groupId"
            defaultValue={validGroupId ? String(validGroupId) : ""}
          >
            <option value="">همه گروه‌ها</option>
            {groupOptions.map((group) => (
              <option key={group.id} value={group.id}>
                {group.course.title} - {group.code}
              </option>
            ))}
          </NativeSelect>
        </div>
        <JalaliDateField
          idPrefix="lb-from"
          name="from"
          label="از تاریخ"
          defaultValue={fromDate ? storageDateToJalaliString(fromDate) : ""}
        />
        <JalaliDateField
          idPrefix="lb-to"
          name="to"
          label="تا تاریخ"
          defaultValue={toDate ? storageDateToJalaliString(toDate) : ""}
        />
        <Button type="submit" size="sm" variant="outline" className="mb-0.5">
          اعمال فیلتر
        </Button>
      </form>

      <CompetitionPodium rows={overall} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Trophy className="size-4 text-primary" aria-hidden="true" />
            مجموع امتیازات مسابقات
          </CardTitle>
        </CardHeader>
        <CardContent>
          <CompetitionLeaderboardTable
            rows={overall}
            emptyText="نتیجه‌ای با این فیلتر پیدا نشد."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <ClipboardList className="size-4 text-primary" aria-hidden="true" />
            نتایج {selected.competition ? `«${selected.competition.title}»` : "مسابقه"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {selected.competition === null ? (
            <p className="rounded-xl bg-surface-inset px-3 py-6 text-center text-xs text-muted-foreground">
              مسابقه‌ای انتخاب نشده است.
            </p>
          ) : (
            <>
              {selected.rows.length > 0 ? (
                <form method="get" className="space-y-3">
                  <input type="hidden" name="competition" value={selected.competition.id} />
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-[11px] font-bold text-muted-foreground">
                          <th className="px-2 py-2 text-start">
                            <span className="sr-only">انتخاب</span>
                          </th>
                          <th className="px-2 py-2 text-start">رتبه</th>
                          <th className="px-2 py-2 text-start">هنرجو</th>
                          <th className="px-2 py-2 text-center">امتیاز</th>
                          <th className="px-2 py-2 text-start">زمان داوری</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selected.rows.map((row) => (
                          <tr key={row.judgmentId} className="border-t border-border/60">
                            <td className="px-2 py-2">
                              <input
                                type="checkbox"
                                name="results"
                                value={row.judgmentId}
                                defaultChecked={validResultIds.includes(row.judgmentId)}
                                aria-label={`انتخاب نتیجه ${row.studentName}`}
                                className="size-4 accent-[var(--primary)]"
                              />
                            </td>
                            <td className="px-2 py-2 font-bold tabular-nums text-foreground">
                              {faNumber(row.rank)}
                            </td>
                            <td className="px-2 py-2 font-semibold text-foreground">
                              {row.studentName}
                              <span className="ms-1.5 text-[10px] text-muted-foreground">
                                {row.username}
                              </span>
                            </td>
                            <td className="px-2 py-2 text-center tabular-nums text-foreground">
                              {faNumber(row.score)} / {faNumber(row.maxScore)}
                            </td>
                            <td className="px-2 py-2 text-[11px] text-muted-foreground">
                              {formatJalaliDateTime(row.judgedAt)} · {row.judgeName}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Button type="submit" size="sm" variant="outline">
                    پیش‌نمایش حذف نتایج انتخاب‌شده
                  </Button>
                </form>
              ) : (
                <p className="rounded-xl bg-surface-inset px-3 py-6 text-center text-xs text-muted-foreground">
                  هنوز نتیجه داوری‌ای برای این مسابقه ثبت نشده است.
                </p>
              )}

              {impact ? (
                <div className="space-y-3 rounded-2xl border border-border p-3">
                  <p className="text-xs font-bold text-foreground">
                    {faNumber(impact.records)} رکورد انتخاب شده — مجموع{" "}
                    {faNumber(impact.totalScore)} امتیاز — {faNumber(impact.students)} هنرجو —{" "}
                    {faNumber(impact.competitions)} مسابقه — تغییر رتبه:{" "}
                    {faNumber(impact.rankChanges)}
                  </p>
                  <ul className="max-h-40 space-y-1 overflow-y-auto text-[11px] text-muted-foreground">
                    {impact.rows.map((row) => (
                      <li key={row.judgmentId} className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">{row.competitionTitle}</Badge>
                        <span className="font-semibold text-foreground">{row.studentName}</span>
                        <span>{faNumber(row.score)} امتیاز</span>
                        <span>{formatJalaliDateTime(row.judgedAt)}</span>
                      </li>
                    ))}
                  </ul>
                  <DeleteResultsPanel
                    judgmentIds={validResultIds}
                    records={impact.records}
                    students={impact.students}
                    totalScore={impact.totalScore}
                    rankChanges={impact.rankChanges}
                  />
                </div>
              ) : (
                <CompetitionResultsTable rows={selected.rows} />
              )}

              {selected.competition && dependencies ? (
                <div className="space-y-2 rounded-2xl border border-destructive/30 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-destructive">
                    <ShieldAlert className="size-3.5" aria-hidden="true" />
                    مدیریت تاریخچه مسابقه
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    وابستگی‌های فعلی: {faNumber(dependencies.submissions)} پاسخ،{" "}
                    {faNumber(dependencies.versions)} نسخه، {faNumber(dependencies.files)} فایل،{" "}
                    {faNumber(dependencies.judgments)} داوری، {faNumber(dependencies.scores)} امتیاز.{" "}
                    {faNumber(dependencies.participants)} مخاطب انتخابی باقی می‌ماند.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <ArchiveToggle
                      competitionId={selected.competition.id}
                      isArchived={selected.competition.isArchived}
                    />
                    <Badge variant={selected.competition.isArchived ? "secondary" : "outline"}>
                      {selected.competition.isArchived ? "آرشیو شده" : "فعال در فهرست"}
                    </Badge>
                  </div>
                  <PurgeHistoryPanel
                    competitionId={selected.competition.id}
                    title={selected.competition.title}
                    submissions={dependencies.submissions}
                    files={dependencies.files}
                    judgments={dependencies.judgments}
                    scores={dependencies.scores}
                  />
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <History className="size-4 text-primary" aria-hidden="true" />
            تاریخچه مسابقات
          </CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="rounded-xl bg-surface-inset px-3 py-6 text-center text-xs text-muted-foreground">
              مسابقه‌ای با این فیلتر پیدا نشد.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] font-bold text-muted-foreground">
                    <th className="px-2 py-2 text-start">مسابقه</th>
                    <th className="px-2 py-2 text-start">زمان</th>
                    <th className="px-2 py-2 text-center">نتایج</th>
                    <th className="px-2 py-2 text-start">برنده</th>
                    <th className="px-2 py-2 text-end">مدیریت</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((row) => (
                    <tr key={row.competitionId} className="border-t border-border/60">
                      <td className="px-2 py-2">
                        <Link
                          href={`/admin/competitions/leaderboard?competition=${row.competitionId}`}
                          className="font-semibold text-foreground hover:text-primary"
                        >
                          {row.title}
                        </Link>
                        {row.isArchived ? (
                          <Badge variant="secondary" className="ms-1.5">
                            آرشیو
                          </Badge>
                        ) : null}
                      </td>
                      <td className="px-2 py-2 text-[11px] text-muted-foreground">
                        {formatJalaliDateTime(row.startsAt)} — {formatJalaliDateTime(row.endsAt)}
                      </td>
                      <td className="px-2 py-2 text-center tabular-nums text-foreground">
                        {faNumber(row.results)}
                      </td>
                      <td className="px-2 py-2 text-[11px] text-foreground">
                        {row.winnerName
                          ? `${row.winnerName} (${faNumber(row.winnerScore ?? 0)})`
                          : "—"}
                      </td>
                      <td className="px-2 py-2 text-end">
                        <div className="flex items-center justify-end gap-2">
                          <ArchiveToggle
                            competitionId={row.competitionId}
                            isArchived={row.isArchived}
                          />
                          <Link
                            href={`/admin/competitions/${row.competitionId}`}
                            className="text-[11px] font-bold text-primary hover:underline"
                          >
                            مدیریت
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <History className="size-4 text-primary" aria-hidden="true" />
            تاریخچه تغییرات نتایج (Audit Log)
          </CardTitle>
          <span className="rounded-full bg-surface-inset px-2.5 py-1 text-[10px] font-bold tabular-nums text-muted-foreground">
            {faNumber(audit.total)} رکورد
          </span>
        </CardHeader>
        <CardContent>
          <CompetitionAuditLogPanel
            items={audit.rows.map((log) => ({
              id: log.id,
              actionLabel: AUDIT_ACTION_LABELS[log.action] ?? log.action,
              competitionTitle: log.competitionTitle ?? "بدون مسابقه",
              details: log.details,
              actorName: log.actorName,
              createdAtLabel: formatJalaliDateTime(log.createdAt),
            }))}
            page={audit.page}
            totalPages={audit.totalPages}
            total={audit.total}
            pageSize={COMPETITION_AUDIT_PAGE_SIZE}
            basePath="/admin/competitions/leaderboard"
            query={auditQuery}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function SummaryPill({ label, value }: { label: string; value: number }) {
  return (
    <Card variant="inset">
      <CardContent className="p-3">
        <p className="text-[11px] font-semibold text-muted-foreground">{label}</p>
        <p className="text-lg font-extrabold text-foreground">{faNumber(value)}</p>
      </CardContent>
    </Card>
  );
}
