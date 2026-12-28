import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ClipboardList, History, Send, Star } from "lucide-react";
import { requireStudent } from "@/lib/guards";
import { canStudentSubmit, loadStudentAssignment } from "@/lib/assignments";
import { AssignmentSummary } from "@/components/assignments/assignment-summary";
import { SubmissionHistory } from "@/components/assignments/submission-history";
import { SubmissionForm } from "@/components/assignments/submission-form";
import {
  LateSubmissionBadge,
  ScorePill,
  SubmissionStatusBadge,
} from "@/components/assignments/status-badges";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "جزئیات تکلیف" };

export default async function StudentAssignmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const student = await requireStudent();
  const { id } = await params;
  const assignmentId = Number(id);
  if (!Number.isInteger(assignmentId) || assignmentId <= 0) notFound();

  // کنترل دسترسی کامل در کوئری اعمال می‌شود؛ دسترسی مستقیم به URL بی‌اثر است
  const assignment = await loadStudentAssignment(student.id, assignmentId);
  if (!assignment) notFound();

  const submission = assignment.submissions[0] ?? null;
  const latestVersion = submission?.versions[0] ?? null;
  const latestEvaluation = submission?.evaluations[0] ?? null;
  const nextVersionNo = (latestVersion?.versionNo ?? 0) + 1;

  const submitState = canStudentSubmit({
    assignment,
    submissionStatus: submission?.status ?? null,
  });

  const versionsForHistory = (submission?.versions ?? []).map((version) => ({
    id: version.id,
    versionNo: version.versionNo,
    note: version.note,
    submittedAt: version.submittedAt,
    isLate: version.isLate,
    attachments: version.attachments,
    evaluations: (submission?.evaluations ?? []).filter((e) => e.versionId === version.id),
  }));

  return (
    <div className="student-page student-work">
      <header className="student-heading">
        <Link
          href="/dashboard/assignments"
          className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary sm:min-h-0 sm:py-1"
        >
          <ArrowRight className="size-3.5 shrink-0" />
          بازگشت به تکالیف من
        </Link>
        <h1>
          <ClipboardList className="size-5 shrink-0 text-primary sm:size-6" />
          جزئیات تکلیف
        </h1>
      </header>

      <AssignmentSummary
        assignment={{
          id: assignment.id,
          title: assignment.title,
          description: assignment.description,
          maxScore: assignment.maxScore,
          publishedAt: assignment.publishedAt,
          dueAt: assignment.dueAt,
          allowLate: assignment.allowLate,
          audienceAll: assignment.audienceAll,
          isActive: assignment.isActive,
          isArchived: assignment.isArchived,
          course: { title: assignment.course.title },
          attachments: assignment.attachments,
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          {submission ? (
            <SubmissionStatusBadge status={submission.status} />
          ) : (
            <span className="rounded-full bg-surface-inset px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
              هنوز پاسخی ارسال نکرده‌اید
            </span>
          )}
          {latestVersion?.isLate ? <LateSubmissionBadge /> : null}
          {submission?.score ? (
            <ScorePill score={submission.score.score} maxScore={submission.score.maxScore} />
          ) : null}
        </div>
      </AssignmentSummary>

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          {latestEvaluation && submission?.status === "EVALUATED" ? (
            <Card className="min-w-0 border-success/20 bg-gradient-to-br from-card to-success/10">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Star className="size-4 shrink-0 text-success" />
                  آخرین ارزیابی مدرس
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ScorePill
                    score={latestEvaluation.score}
                    maxScore={latestEvaluation.maxScore}
                  />
                  <span className="break-words text-xs text-muted-foreground">
                    {latestEvaluation.evaluatorName}
                  </span>
                </div>
                {latestEvaluation.feedback ? (
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-secondary-foreground">
                    {latestEvaluation.feedback}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {submission?.status === "NEEDS_REVISION" && latestEvaluation ? (
            <Card className="min-w-0 border-warning/20 bg-warning/10">
              <CardHeader>
                <CardTitle className="text-sm text-warning">درخواست اصلاح مدرس</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-warning">
                  {latestEvaluation.feedback || "لطفاً نسخه اصلاح‌شده پاسخ را ارسال کنید."}
                </p>
              </CardContent>
            </Card>
          ) : null}

          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <History className="size-4 shrink-0 text-muted-foreground" />
                تاریخچه پاسخ‌ها و بازخوردها
              </CardTitle>
            </CardHeader>
            <CardContent className="min-w-0">
              <SubmissionHistory versions={versionsForHistory} />
            </CardContent>
          </Card>
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto lg:pe-1">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Send className="size-4 shrink-0 text-primary" />
                {nextVersionNo > 1 ? "ارسال نسخه جدید" : "ارسال پاسخ"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <SubmissionForm
                assignmentId={assignment.id}
                allowed={submitState.allowed}
                reason={submitState.reason}
                nextVersionNo={nextVersionNo}
                isRevision={submission?.status === "NEEDS_REVISION"}
              />
            </CardContent>
          </Card>

          <Card className="bg-surface-inset/60">
            <CardContent className="space-y-1 p-4 text-xs leading-relaxed text-muted-foreground">
              <p className="font-bold text-secondary-foreground">نکته</p>
              <p>
                تا قبل از پایان مهلت می‌توانید پاسخ خود را با نسخه جدید جایگزین کنید؛ همه نسخه‌های
                قبلی در تاریخچه حفظ می‌شوند.
              </p>
              <p>سقف امتیاز این تکلیف: {faNumber(assignment.maxScore)}</p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
