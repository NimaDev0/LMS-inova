import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  CalendarClock,
  CalendarX2,
  Download,
  FileText,
  Gavel,
  History,
  Send,
  Trophy,
  Users,
} from "lucide-react";
import { requireStudent } from "@/lib/guards";
import {
  competitionAllowedExtensions,
  competitionEffectiveEnd,
  competitionPhase,
  isResultVisible,
  isSubmissionOpen,
  loadStudentCompetition,
  submissionLockReason,
} from "@/lib/competitions";
import { CompetitionSubmissionForm } from "@/components/competitions/submission-form";
import { Countdown } from "@/components/competitions/countdown";
import {
  CompetitionJudgmentBadge,
  CompetitionPhaseBadge,
  CompetitionScorePill,
} from "@/components/competitions/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { COMPETITION_AUDIENCE_LABELS, COMPETITION_EXTENSION_LABELS } from "@/lib/validation";
import { formatFileSize, formatJalaliDateTime, faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "جزئیات مسابقه" };

export default async function StudentCompetitionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const student = await requireStudent();
  const { id } = await params;
  const competitionId = Number(id);
  if (!Number.isInteger(competitionId) || competitionId <= 0) notFound();

  // کنترل دسترسی در کوئری اعمال می‌شود؛ دسترسی مستقیم به URL نتیجه نمی‌دهد
  const competition = await loadStudentCompetition(student.id, competitionId);
  if (!competition) notFound();

  const now = new Date();
  const phase = competitionPhase(competition, now);
  const submission = competition.submissions[0] ?? null;
  const versions = submission?.versions ?? [];
  const latestVersion = versions[0] ?? null;
  const latestJudgment = submission?.judgments[0] ?? null;
  const resultVisible = isResultVisible(competition, now) && Boolean(latestJudgment);
  const allowed = isSubmissionOpen(competition, now);
  const lockReason = submissionLockReason(competition, now) ?? undefined;

  const allowedExtensions = competitionAllowedExtensions(competition.allowedExtensions);
  const cover = competition.files.find((file) => file.kind === "COVER") ?? null;
  const problemFiles = competition.files.filter((file) => file.kind === "PROBLEM");
  const guideFiles = competition.files.filter((file) => file.kind === "GUIDE");

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/competitions"
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
      >
        <ArrowRight className="size-3.5" />
        بازگشت به مسابقات
      </Link>

      <Card className="overflow-hidden">
        <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)_290px]">
          <div className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-1.5">
              <CompetitionPhaseBadge phase={phase} />
              <Badge variant="outline">
                {COMPETITION_AUDIENCE_LABELS[competition.audienceType] ?? competition.audienceType}
              </Badge>
              {submission ? <CompetitionJudgmentBadge status={submission.status} /> : null}
            </div>

            <h1 className="text-xl font-extrabold text-foreground">{competition.title}</h1>

            <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
              {competition.description || "توضیحی برای این مسابقه ثبت نشده است."}
            </p>

            <dl className="grid gap-2 text-[11px] sm:grid-cols-2">
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <CalendarClock className="size-3" aria-hidden="true" />
                  شروع مسابقه
                </dt>
                <dd className="mt-0.5 font-bold text-foreground">
                  {formatJalaliDateTime(competition.startsAt)}
                </dd>
              </div>
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <CalendarX2 className="size-3" aria-hidden="true" />
                  پایان مسابقه
                </dt>
                <dd className="mt-0.5 font-bold text-foreground">
                  {formatJalaliDateTime(competition.endsAt)}
                </dd>
              </div>
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <Trophy className="size-3" aria-hidden="true" />
                  برگزارکننده
                </dt>
                <dd className="mt-0.5 font-bold text-foreground">{competition.organizerName}</dd>
              </div>
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <Users className="size-3" aria-hidden="true" />
                  دوره / سقف امتیاز
                </dt>
                <dd className="mt-0.5 font-bold text-foreground">
                  {competition.course?.title ?? "سراسری"} · {faNumber(competition.maxScore)} امتیاز
                </dd>
              </div>
            </dl>

            {competition.rules ? (
              <div className="space-y-1 rounded-xl bg-surface-inset p-3">
                <p className="text-[11px] font-bold text-foreground">قوانین مسابقه</p>
                <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">
                  {competition.rules}
                </p>
              </div>
            ) : null}

            {competition.status === "CANCELLED" && competition.cancelReason ? (
              <p className="rounded-xl bg-destructive/8 px-3 py-2 text-[11px] font-semibold text-destructive">
                این مسابقه لغو شده است — علت: {competition.cancelReason}
              </p>
            ) : null}
          </div>

          <div className="space-y-3 border-t border-border p-5 md:border-s md:border-t-0">
            {cover ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={`/api/competition-files/${cover.id}?mode=inline`}
                alt={`کاور ${competition.title}`}
                className="aspect-video w-full rounded-xl object-cover"
              />
            ) : (
              <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-[linear-gradient(135deg,rgba(118,87,246,0.18),rgba(95,224,240,0.16))]">
                <Trophy className="size-10 text-primary/50" aria-hidden="true" />
              </div>
            )}

            {phase === "SCHEDULED" ? (
              <Countdown
                targetIso={competition.startsAt.toISOString()}
                serverNowIso={now.toISOString()}
                label="تا شروع مسابقه"
                doneText="مسابقه آغاز شد"
              />
            ) : phase === "ACTIVE" ? (
              <Countdown
                targetIso={competitionEffectiveEnd(competition).toISOString()}
                serverNowIso={now.toISOString()}
                label="تا پایان مسابقه"
                tone="danger"
                doneText="زمان مسابقه پایان یافت"
              />
            ) : null}

            <div className="rounded-xl bg-surface-inset p-3 text-[11px] leading-relaxed text-muted-foreground">
              <p className="font-bold text-foreground">شرایط ارسال</p>
              <p>حجم هر فایل: {faNumber(competition.maxFileSizeMb)} مگابایت</p>
              <p>
                فرمت‌های مجاز:{" "}
                {allowedExtensions
                  .map((ext) => COMPETITION_EXTENSION_LABELS[ext] ?? ext)
                  .join("، ")}
              </p>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          {latestJudgment && resultVisible ? (
            <Card className="border-emerald-200/70 bg-gradient-to-br from-card to-emerald-50/40">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Gavel className="size-4 text-emerald-600" aria-hidden="true" />
                  نتیجه داوری شما
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CompetitionScorePill
                    score={latestJudgment.score}
                    maxScore={latestJudgment.maxScore}
                  />
                  <span className="text-[11px] text-muted-foreground">
                    داور: {latestJudgment.judgeName} — {formatJalaliDateTime(latestJudgment.judgedAt)}
                  </span>
                </div>
                {latestJudgment.feedback ? (
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                    {latestJudgment.feedback}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : latestJudgment && !resultVisible ? (
            <Card variant="inset">
              <CardContent className="p-4 text-xs leading-relaxed text-muted-foreground">
                نتیجه این مسابقه داوری شده است و در زمان تعیین‌شده (
                {competition.resultsAt ? formatJalaliDateTime(competition.resultsAt) : "—"}) برای شما
                نمایش داده می‌شود.
              </CardContent>
            </Card>
          ) : null}

          {problemFiles.length > 0 || guideFiles.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <FileText className="size-4 text-primary" aria-hidden="true" />
                  صورت‌مسئله و فایل‌های راهنما
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                <FileList title="صورت‌مسئله" files={problemFiles} />
                <FileList title="راهنما و منابع" files={guideFiles} />
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <History className="size-4 text-primary" aria-hidden="true" />
                تاریخچه ارسال‌های من
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {versions.length === 0 ? (
                <p className="rounded-xl bg-surface-inset px-3 py-4 text-center text-xs text-muted-foreground">
                  هنوز پاسخی ارسال نکرده‌اید.
                </p>
              ) : (
                versions.map((version) => (
                  <div
                    key={version.id}
                    className="rounded-xl border border-border p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={version.isFinal ? "success" : "outline"}>
                          نسخه {faNumber(version.versionNo)}
                        </Badge>
                        {version.isFinal ? (
                          <span className="text-[11px] font-semibold text-emerald-600">
                            پاسخ نهایی قابل داوری
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            نسخه جایگزین‌شده
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        {formatJalaliDateTime(version.submittedAt)}
                      </span>
                    </div>
                    {version.note ? (
                      <p className="mt-2 whitespace-pre-wrap rounded-lg bg-surface-inset px-2.5 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
                        {version.note}
                      </p>
                    ) : null}
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {version.files.map((file) => (
                        <li key={file.id}>
                          <a
                            href={`/api/competition-submission-files/${file.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-surface-inset px-2 py-1 text-[11px] font-semibold text-foreground hover:text-primary"
                          >
                            <Download className="size-3" />
                            <span dir="ltr" className="max-w-44 truncate">
                              {file.originalName}
                            </span>
                            <span className="text-muted-foreground">
                              ({formatFileSize(file.fileSize)})
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {submission && latestVersion ? (
            <Card variant="inset">
              <CardContent className="p-3 text-[11px] leading-relaxed text-muted-foreground">
                آخرین پاسخ شما: نسخه {faNumber(latestVersion.versionNo)} —{" "}
                {formatJalaliDateTime(submission.lastSubmittedAt)} — وضعیت:{" "}
                {submission.status === "GRADED" ? "داوری‌شده" : "در انتظار داوری"}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Send className="size-4 text-primary" aria-hidden="true" />
                {versions.length > 0 ? "ارسال نسخه جدید" : "ارسال پاسخ"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <CompetitionSubmissionForm
                competitionId={competition.id}
                allowed={allowed}
                reason={lockReason}
                nextVersionNo={versions.length + 1}
                allowedExtensions={allowedExtensions}
                maxFileSizeMb={competition.maxFileSizeMb}
              />
            </CardContent>
          </Card>

          <Card variant="inset">
            <CardContent className="space-y-1 p-3 text-[11px] leading-relaxed text-muted-foreground">
              <p className="font-bold text-foreground">نکته</p>
              <p>
                تا پیش از پایان مسابقه می‌توانید پاسخ خود را جایگزین کنید. پس از پایان، ارسال و
                جایگزینی فوراً قفل می‌شود و مبنای داوری آخرین نسخه ثبت‌شده است.
              </p>
              <p>اعتبار زمان ارسال فقط با ساعت سرور سنجیده می‌شود، نه ساعت دستگاه شما.</p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function FileList({
  title,
  files,
}: {
  title: string;
  files: Array<{ id: number; originalName: string; fileSize: number }>;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-bold text-foreground">{title}</p>
      {files.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">فایلی ثبت نشده است.</p>
      ) : (
        <ul className="space-y-1">
          {files.map((file) => (
            <li key={file.id}>
              <a
                href={`/api/competition-files/${file.id}`}
                className="flex items-center gap-2 rounded-lg bg-surface-inset px-2.5 py-1.5 text-[11px] font-semibold text-foreground hover:text-primary"
              >
                <Download className="size-3.5 shrink-0" />
                <span dir="ltr" className="min-w-0 flex-1 truncate">
                  {file.originalName}
                </span>
                <span className="text-muted-foreground">{formatFileSize(file.fileSize)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
