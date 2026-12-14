import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ClipboardCheck, Star, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { canManageCourse } from "@/lib/assignments";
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
    include: {
      assignment: {
        select: {
          id: true,
          title: true,
          courseId: true,
          groupId: true,
          maxScore: true,
          isArchived: true,
          allowLate: true,
          course: { select: { title: true } },
        },
      },
      student: { select: { id: true, fullName: true } },
      versions: {
        orderBy: { versionNo: "desc" },
        include: {
          attachments: { orderBy: { id: "asc" } },
          evaluations: {
            orderBy: { evaluatedAt: "desc" },
            include: { attachments: { orderBy: { id: "asc" } } },
          },
        },
      },
      evaluations: {
        orderBy: { evaluatedAt: "desc" },
        include: { attachments: { orderBy: { id: "asc" } } },
      },
      score: true,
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
    <div className="space-y-6">
      <header className="space-y-2">
        <Link
          href={`/teacher/assignments/${assignmentId}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-violet-600"
        >
          <ArrowRight className="size-3.5" />
          بازگشت به تکلیف «{submission.assignment.title}»
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-extrabold text-slate-900">بررسی پاسخ هنرجو</h1>
          <SubmissionStatusBadge status={submission.status} />
          {latestVersion?.isLate ? <LateSubmissionBadge /> : null}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="flex items-center gap-3">
                <div className="flex size-11 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                  <UserRound className="size-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">{submission.student.fullName}</p>
                  <p className="text-[11px] text-slate-400">
                    {submission.assignment.course.title} — نسخه{" "}
                    {faNumber(latestVersion?.versionNo ?? 0)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                {submission.score ? (
                  <ScorePill
                    score={submission.score.score}
                    maxScore={submission.score.maxScore}
                  />
                ) : null}
                <span>آخرین ارسال: {formatJalaliDateTime(submission.lastSubmittedAt)}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Star className="size-4 text-amber-500" />
                تاریخچه نسخه‌ها و ارزیابی‌ها
              </CardTitle>
            </CardHeader>
            <CardContent>
              <SubmissionHistory versions={versionsForHistory} />
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <ClipboardCheck className="size-4 text-violet-500" />
                ثبت ارزیابی
              </CardTitle>
            </CardHeader>
            <CardContent>
              {submission.assignment.isArchived ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">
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

          <Card className="bg-slate-50/60">
            <CardContent className="space-y-1 p-4 text-[11px] leading-relaxed text-slate-500">
              <p className="font-bold text-slate-700">نکته</p>
              <p>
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
