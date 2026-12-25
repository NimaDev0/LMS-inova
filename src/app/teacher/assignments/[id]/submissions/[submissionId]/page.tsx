import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ClipboardCheck, Star, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { ATTACHMENT_PUBLIC_SELECT, canManageCourse } from "@/lib/assignments";
import { SubmissionHistory } from "@/components/assignments/submission-history";
import { EvaluationForm } from "@/components/assignments/evaluation-form";
import {
  LateSubmissionBadge,
  ScorePill,
  SubmissionStatusBadge,
} from "@/components/assignments/status-badges";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ارزیابی پاسخ" };

export default async function TeacherSubmissionPage({
  params,
}: {
  params: Promise<{ id: string; submissionId: string }>;
}) {
  const teacher = await requireTeacher();
  const { id, submissionId } = await params;
  const assignmentId = Number(id);
  const submissionKey = Number(submissionId);
  if (!Number.isInteger(assignmentId) || !Number.isInteger(submissionKey)) notFound();

  const submission = await db.submission.findUnique({
    where: { id: submissionKey },
    select: {
      id: true,
      assignmentId: true,
      status: true,
      lastSubmittedAt: true,
      assignment: {
        select: {
          id: true,
          title: true,
          courseId: true,
          groupId: true,
          maxScore: true,
          isArchived: true,
          course: { select: { title: true } },
        },
      },
      student: { select: { fullName: true } },
      versions: {
        orderBy: { versionNo: "desc" },
        select: {
          id: true,
          versionNo: true,
          note: true,
          submittedAt: true,
          isLate: true,
          attachments: { orderBy: { id: "asc" }, select: ATTACHMENT_PUBLIC_SELECT },
        },
      },
      evaluations: {
        orderBy: { evaluatedAt: "desc" },
        select: {
          id: true,
          versionId: true,
          score: true,
          maxScore: true,
          feedback: true,
          decision: true,
          reason: true,
          evaluatorName: true,
          evaluatedAt: true,
          attachments: { orderBy: { id: "asc" }, select: ATTACHMENT_PUBLIC_SELECT },
        },
      },
      score: { select: { score: true, maxScore: true } },
    },
  });

  if (!submission || submission.assignmentId !== assignmentId) notFound();
  if (!(await canManageCourse(teacher, submission.assignment.courseId, submission.assignment.groupId)))
    notFound();

  const latestEvaluation = submission.evaluations[0] ?? null;
  const latestVersion = submission.versions[0] ?? null;

  // ارزیابی‌ها به نسخه‌ی مربوطه در تاریخچه منتقل می‌شوند
  const versionsForHistory = submission.versions.map((version) => ({
    id: version.id,
    versionNo: version.versionNo,
    note: version.note,
    submittedAt: version.submittedAt,
    isLate: version.isLate,
    attachments: version.attachments,
    evaluations: submission.evaluations.filter((e) => e.versionId === version.id),
  }));

  return (
    <div className="min-w-0 space-y-6">
      <header className="min-w-0 space-y-2">
        <Link
          href={`/teacher/assignments/${assignmentId}`}
          className="inline-flex min-h-11 max-w-full items-start gap-1 text-xs font-semibold text-slate-400 hover:text-violet-600 sm:min-h-0 sm:py-1"
        >
          <ArrowRight className="mt-0.5 size-3.5 shrink-0" />
          <span className="break-words">
            بازگشت به تکلیف «{submission.assignment.title}»
          </span>
        </Link>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="break-words text-xl font-extrabold text-slate-900 sm:text-2xl">
            بررسی پاسخ هنرجو
          </h1>
          <SubmissionStatusBadge status={submission.status} />
          {latestVersion?.isLate ? <LateSubmissionBadge /> : null}
        </div>
      </header>

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <Card className="min-w-0">
            <CardContent className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                  <UserRound className="size-5" />
                </div>
                <div className="min-w-0">
                  <p className="break-words text-sm font-bold text-slate-900">
                    {submission.student.fullName}
                  </p>
                  <p className="break-words text-[11px] text-slate-400">
                    {submission.assignment.course.title} — نسخه{" "}
                    {faNumber(latestVersion?.versionNo ?? 0)}
                  </p>
                </div>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-slate-500">
                {submission.score ? (
                  <ScorePill
                    score={submission.score.score}
                    maxScore={submission.score.maxScore}
                  />
                ) : null}
                <span className="break-words">
                  آخرین ارسال: {formatJalaliDateTime(submission.lastSubmittedAt)}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Star className="size-4 shrink-0 text-amber-500" />
                تاریخچه نسخه‌ها و ارزیابی‌ها
              </CardTitle>
            </CardHeader>
            <CardContent className="min-w-0">
              <SubmissionHistory versions={versionsForHistory} />
            </CardContent>
          </Card>
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto lg:pe-1">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <ClipboardCheck className="size-4 shrink-0 text-violet-500" />
                ثبت ارزیابی
              </CardTitle>
            </CardHeader>
            <CardContent className="min-w-0">
              {submission.assignment.isArchived ? (
                <p className="break-words rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">
                  این تکلیف آرشیو شده است؛ امکان ثبت ارزیابی جدید وجود ندارد.
                </p>
              ) : (
                <EvaluationForm
                  submissionId={submission.id}
                  maxScore={submission.assignment.maxScore}
                  studentName={submission.student.fullName}
                  defaultScore={latestEvaluation?.score ?? submission.score?.score ?? null}
                  defaultFeedback={latestEvaluation?.feedback ?? null}
                  hasPreviousScore={Boolean(submission.score)}
                />
              )}
            </CardContent>
          </Card>

          <Card className="min-w-0 bg-slate-50/60">
            <CardContent className="space-y-1 p-4 text-xs leading-relaxed text-slate-500">
              <p className="font-bold text-slate-700">نکته</p>
              <p className="break-words">
                ارزیابی هر پاسخ یک رکورد جدید در تاریخچه می‌سازد؛ امتیاز قبلی هرگز حذف نمی‌شود و
                امتیاز هنرجو پس از ثبت، دوباره‌شماری نمی‌شود.
              </p>
              <p>سقف امتیاز این تکلیف: {faNumber(submission.assignment.maxScore)}</p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
