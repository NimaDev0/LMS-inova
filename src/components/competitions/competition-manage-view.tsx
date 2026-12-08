import Link from "next/link";
import {
  CalendarClock,
  Coins,
  Download,
  FileText,
  Gavel,
  History,
  Pencil,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Countdown } from "@/components/competitions/countdown";
import { CompetitionJudgmentForm } from "@/components/competitions/judgment-form";
import { CompetitionManageActions } from "@/components/competitions/manage-actions";
import { ManualEndAction } from "@/components/competitions/manual-end-action";
import { competitionEffectiveEnd } from "@/lib/competition-time";
import {
  CompetitionJudgmentBadge,
  CompetitionPhaseBadge,
  CompetitionScorePill,
} from "@/components/competitions/status-badge";
import {
  COMPETITION_AUDIENCE_LABELS,
  COMPETITION_EXTENSION_LABELS,
  parseExtensionsField,
} from "@/lib/validation";
import { formatFileSize, formatJalaliDateTime, faNumber } from "@/lib/utils";

export interface ManageCompetition {
  id: number;
  title: string;
  description: string;
  rules: string;
  audienceType: string;
  courseId: number | null;
  startsAt: Date;
  endsAt: Date;
  resultsAt: Date | null;
  status: string;
  isActive: boolean;
  isArchived: boolean;
  /** زمان واقعی پایان (خودکار یا دستی) */
  endedAt: Date | null;
  endedByName: string;
  endSource: string;
  endReason: string;
  cancelReason: string;
  maxFileSizeMb: number;
  allowedExtensions: string;
  maxScore: number;
  gamificationEnabled: boolean;
  organizerName: string;
  organizerRole: string;
  createdAt: Date;
  course: { title: string } | null;
  archivedBy: { fullName: string } | null;
  files: Array<{
    id: number;
    kind: string;
    originalName: string;
    mimeType: string;
    fileSize: number;
  }>;
  participants: Array<{ student: { id: number; fullName: string; isActive: boolean } }>;
  submissions: Array<{
    id: number;
    status: string;
    lastSubmittedAt: Date;
    student: { id: number; fullName: string; username: string };
    versions: Array<{
      id: number;
      versionNo: number;
      note: string;
      submittedAt: Date;
      isFinal: boolean;
      files: Array<{
        id: number;
        originalName: string;
        mimeType: string;
        fileSize: number;
      }>;
    }>;
    judgments: Array<{
      id: number;
      score: number;
      maxScore: number;
      feedback: string;
      judgeName: string;
      judgedAt: Date;
      isCurrent: boolean;
    }>;
  }>;
  auditLogs: Array<{
    id: number;
    action: string;
    actorName: string;
    details: string;
    createdAt: Date;
  }>;
}

/** نمای کامل مدیریت داوری و پاسخ‌ها — مشترک پنل ادمین و مدرس */
export function CompetitionManageView({
  competition,
  phase,
  serverNow,
  basePath,
  audienceCount,
}: {
  competition: ManageCompetition;
  phase: string;
  serverNow: string;
  basePath: string;
  audienceCount: number;
}) {
  const allowed = parseExtensionsField(competition.allowedExtensions);
  const graded = competition.submissions.filter((s) => s.status === "GRADED").length;
  const pending = competition.submissions.length - graded;
  const scores = competition.submissions
    .map((s) => s.judgments.find((j) => j.isCurrent))
    .filter((j): j is NonNullable<typeof j> => Boolean(j));
  const average =
    scores.length > 0 ? scores.reduce((sum, j) => sum + j.score, 0) / scores.length : 0;

  // پایان دستی فقط برای مسابقه منتشرشده و پایان‌نیافته (SCHEDULED/ACTIVE)
  const canEnd =
    !competition.isArchived &&
    competition.status !== "CANCELLED" &&
    (phase === "ACTIVE" || phase === "SCHEDULED");
  const endUnavailableReason = canEnd
    ? null
    : competition.isArchived
      ? "این مسابقه در آرشیو است؛ برای پایان دستی ابتدا آن را بازیابی کنید."
      : competition.status === "CANCELLED"
        ? "این مسابقه لغو شده است و پایان دستی ندارد."
        : phase === "COMPLETED"
          ? "این مسابقه پایان یافته است؛ پایان دوباره انجام نمی‌شود."
          : phase === "DRAFT"
            ? "مسابقه پیش‌نویس است؛ پس از انتشار، پایان دستی فعال می‌شود."
            : null;

  const problemFiles = competition.files.filter((f) => f.kind === "PROBLEM");
  const guideFiles = competition.files.filter((f) => f.kind === "GUIDE");
  const cover = competition.files.find((f) => f.kind === "COVER") ?? null;

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden">
        <div className="grid gap-4 p-5 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <CompetitionPhaseBadge phase={phase} />
              <Badge variant="outline">
                {COMPETITION_AUDIENCE_LABELS[competition.audienceType] ?? competition.audienceType}
              </Badge>
              {competition.gamificationEnabled ? (
                <Badge variant="info">
                  <Sparkles />
                  متصل به گیمیفیکیشن
                </Badge>
              ) : (
                <Badge variant="secondary">مستقل از گیمیفیکیشن</Badge>
              )}
              {competition.isArchived ? <Badge variant="secondary">آرشیو</Badge> : null}
            </div>

            <h1 className="text-xl font-extrabold text-foreground">{competition.title}</h1>
            <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
              {competition.description || "توضیحی ثبت نشده است."}
            </p>

            <dl className="grid gap-2 text-[11px] sm:grid-cols-2">
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <CalendarClock className="size-3" aria-hidden="true" />
                  شروع
                </dt>
                <dd className="mt-0.5 font-bold text-foreground">
                  {formatJalaliDateTime(competition.startsAt)}
                </dd>
              </div>
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <CalendarClock className="size-3" aria-hidden="true" />
                  پایان
                </dt>
                <dd className="mt-0.5 font-bold text-foreground">
                  {formatJalaliDateTime(competition.endsAt)}
                </dd>
              </div>
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <dt className="text-muted-foreground">برگزارکننده</dt>
                <dd className="mt-0.5 font-bold text-foreground">
                  {competition.organizerName}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({competition.organizerRole === "ADMIN" ? "مدیر" : "مدرس"})
                  </span>
                </dd>
              </div>
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <dt className="text-muted-foreground">دوره</dt>
                <dd className="mt-0.5 font-bold text-foreground">
                  {competition.course?.title ?? "—"}
                </dd>
              </div>
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <Coins className="size-3" aria-hidden="true" />
                  سقف امتیاز
                </dt>
                <dd className="mt-0.5 font-bold text-foreground">
                  {faNumber(competition.maxScore)}
                </dd>
              </div>
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <dt className="text-muted-foreground">انتشار نتیجه</dt>
                <dd className="mt-0.5 font-bold text-foreground">
                  {competition.resultsAt
                    ? formatJalaliDateTime(competition.resultsAt)
                    : "بلافاصله پس از داوری"}
                </dd>
              </div>
              {competition.endedAt ? (
                <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                  <dt className="text-muted-foreground">
                    پایان واقعی ({competition.endSource === "MANUAL" ? "دستی" : "خودکار"})
                  </dt>
                  <dd className="mt-0.5 font-bold text-foreground">
                    {formatJalaliDateTime(competition.endedAt)}
                    {competition.endSource === "MANUAL" && competition.endedByName ? (
                      <span className="ms-1 font-normal text-muted-foreground">
                        توسط {competition.endedByName}
                      </span>
                    ) : null}
                  </dd>
                </div>
              ) : null}
            </dl>

            {competition.cancelReason ? (
              <p className="rounded-xl bg-destructive/8 px-3 py-2 text-[11px] font-semibold text-destructive">
                علت لغو: {competition.cancelReason}
              </p>
            ) : null}

            {competition.endReason ? (
              <p className="rounded-xl bg-surface-inset px-3 py-2 text-[11px] font-semibold text-muted-foreground">
                توضیح پایان دستی: {competition.endReason}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button asChild size="sm" variant="outline">
                <Link href={`${basePath}/${competition.id}/edit`}>
                  <Pencil />
                  ویرایش مسابقه
                </Link>
              </Button>
              {/* پایان دستی در بالای صفحه: بدون نیاز به اسکرول تا انتهای صفحه */}
              {canEnd ? <ManualEndAction competitionId={competition.id} title={competition.title} /> : null}
            </div>
          </div>

          <div className="space-y-3">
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
                serverNowIso={serverNow}
                label="تا شروع مسابقه (ساعت سرور)"
              />
            ) : phase === "ACTIVE" ? (
              <Countdown
                targetIso={competitionEffectiveEnd(competition).toISOString()}
                serverNowIso={serverNow}
                label="تا پایان مسابقه (ساعت سرور)"
                tone="danger"
              />
            ) : null}
            <div className="rounded-xl bg-surface-inset p-3 text-[11px] leading-relaxed text-muted-foreground">
              <p className="font-bold text-foreground">محدودیت ارسال</p>
              <p>حجم هر فایل: {faNumber(competition.maxFileSizeMb)} مگابایت</p>
              <p>
                فرمت‌های مجاز:{" "}
                {allowed.map((ext) => COMPETITION_EXTENSION_LABELS[ext] ?? ext).join("، ")}
              </p>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatBox label="شرکت‌کنندگان" value={faNumber(audienceCount)} icon={<Users className="size-4" />} />
        <StatBox label="ارسال‌ها" value={faNumber(competition.submissions.length)} icon={<FileText className="size-4" />} />
        <StatBox label="در انتظار داوری" value={faNumber(pending)} icon={<Gavel className="size-4" />} />
        <StatBox
          label="میانگین امتیاز"
          value={scores.length > 0 ? faNumber(Math.round(average * 10) / 10) : "—"}
          icon={<Coins className="size-4" />}
        />
      </div>

      {problemFiles.length > 0 || guideFiles.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">صورت‌مسئله و فایل‌های راهنما</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <FileGroup title="صورت‌مسئله" files={problemFiles} />
            <FileGroup title="راهنما و منابع" files={guideFiles} />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Users className="size-4 text-primary" aria-hidden="true" />
            پاسخ‌ها و داوری
          </CardTitle>
          <CardDescription>
            آخرین نسخه هر هنرجو مبنای داوری است؛ نسخه‌های قبلی حفظ می‌شوند.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {competition.submissions.length === 0 ? (
            <p className="rounded-xl bg-surface-inset px-3 py-4 text-center text-xs text-muted-foreground">
              هنوز پاسخی ارسال نشده است.
            </p>
          ) : (
            competition.submissions.map((submission) => {
              const latest = submission.versions[0] ?? null;
              const current = submission.judgments.find((j) => j.isCurrent) ?? null;
              return (
                <div key={submission.id} className="rounded-xl border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-foreground">
                        {submission.student.fullName}
                      </span>
                      <span dir="ltr" className="text-[11px] text-muted-foreground">
                        @{submission.student.username}
                      </span>
                      <CompetitionJudgmentBadge status={submission.status} />
                      <Badge variant="outline">
                        نسخه {faNumber(latest?.versionNo ?? 0)} از{" "}
                        {faNumber(submission.versions.length)}
                      </Badge>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      آخرین ارسال: {formatJalaliDateTime(submission.lastSubmittedAt)}
                    </span>
                  </div>

                  {latest ? (
                    <div className="mt-2 space-y-1.5">
                      {latest.note ? (
                        <p className="rounded-lg bg-surface-inset px-2.5 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
                          {latest.note}
                        </p>
                      ) : null}
                      <ul className="flex flex-wrap gap-1.5">
                        {latest.files.map((file) => (
                          <li key={file.id}>
                            <a
                              href={`/api/competition-submission-files/${file.id}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-surface-inset px-2 py-1 text-[11px] font-semibold text-foreground hover:text-primary"
                            >
                              <Download className="size-3" />
                              <span dir="ltr" className="max-w-40 truncate">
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
                  ) : null}

                  {current ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50/60 px-2.5 py-2">
                      <CompetitionScorePill score={current.score} maxScore={current.maxScore} />
                      <span className="text-[11px] text-muted-foreground">
                        داور: {current.judgeName} — {formatJalaliDateTime(current.judgedAt)}
                      </span>
                      {current.feedback ? (
                        <p className="w-full whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">
                          {current.feedback}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="mt-2">
                    <CompetitionJudgmentForm
                      competitionId={competition.id}
                      submissionId={submission.id}
                      maxScore={competition.maxScore}
                      currentScore={current?.score ?? null}
                      currentFeedback={current?.feedback ?? ""}
                      alreadyGraded={Boolean(current)}
                    />
                  </div>

                  {submission.judgments.length > 1 ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[11px] font-semibold text-muted-foreground">
                        تاریخچه داوری ({faNumber(submission.judgments.length)})
                      </summary>
                      <ul className="mt-1.5 space-y-1">
                        {submission.judgments.map((judgment) => (
                          <li
                            key={judgment.id}
                            className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-inset px-2 py-1 text-[11px]"
                          >
                            <span className="font-bold text-foreground">
                              {faNumber(judgment.score)} از {faNumber(judgment.maxScore)}
                            </span>
                            <span className="text-muted-foreground">
                              {judgment.judgeName} — {formatJalaliDateTime(judgment.judgedAt)}
                            </span>
                            {judgment.isCurrent ? <Badge variant="success">جاری</Badge> : null}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">مدیریت وضعیت مسابقه</CardTitle>
            <CardDescription>
              پایان دستی، لغو یا آرشیو — با حفظ کامل پاسخ‌ها و سوابق داوری.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {endUnavailableReason ? (
              <p className="mb-3 rounded-xl bg-surface-inset px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                {endUnavailableReason}
              </p>
            ) : null}
            <CompetitionManageActions
              competitionId={competition.id}
              isCancelled={competition.status === "CANCELLED"}
              isArchived={competition.isArchived}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <History className="size-4 text-primary" aria-hidden="true" />
              تاریخچه تغییرات
            </CardTitle>
          </CardHeader>
          <CardContent>
            {competition.auditLogs.length === 0 ? (
              <p className="text-xs text-muted-foreground">تغییری ثبت نشده است.</p>
            ) : (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto">
                {competition.auditLogs.map((log) => (
                  <li
                    key={log.id}
                    className="rounded-lg bg-surface-inset px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="font-bold text-foreground">{log.action}</span>
                    <span className="ms-1 text-muted-foreground">— {log.actorName}</span>
                    <span className="ms-1 text-muted-foreground">
                      · {formatJalaliDateTime(log.createdAt)}
                    </span>
                    {log.details ? (
                      <p className="mt-0.5 text-muted-foreground">{log.details}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {competition.participants.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">مخاطبان انتخابی</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {competition.participants.map((participant) => (
              <span
                key={participant.student.id}
                className="rounded-full bg-surface-inset px-2.5 py-1 text-[11px] font-semibold text-foreground"
              >
                {participant.student.fullName}
                {!participant.student.isActive ? (
                  <span className="ms-1 text-destructive">(غیرفعال)</span>
                ) : null}
              </span>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function StatBox({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <Card variant="inset">
      <CardContent className="flex items-center gap-2 p-3">
        <span className="icon-tile size-8 bg-[linear-gradient(140deg,#a99aff,#7657f6)] text-white">
          {icon}
        </span>
        <div>
          <p className="text-[11px] text-muted-foreground">{label}</p>
          <p className="text-sm font-extrabold text-foreground">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function FileGroup({
  title,
  files,
}: {
  title: string;
  files: Array<{ id: number; originalName: string; mimeType: string; fileSize: number }>;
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
