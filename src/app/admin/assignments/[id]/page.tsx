import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Inbox,
  RotateCcw,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/guards";
import { loadAssignmentForStaff } from "@/lib/assignments";
import { AssignmentSummary } from "@/components/assignments/assignment-summary";
import { AssignmentActions } from "@/components/assignments/assignment-actions";
import {
  ScorePill,
  SubmissionStatusBadge,
} from "@/components/assignments/status-badges";
import { AdminScoreForm } from "@/components/assignments/admin-score-form";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "جزئیات تکلیف" };

export default async function AdminAssignmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const admin = await requireAdmin();
  const { id } = await params;
  const assignmentId = Number(id);
  if (!Number.isInteger(assignmentId) || assignmentId <= 0) notFound();

  const assignment = await loadAssignmentForStaff(admin, assignmentId);
  if (!assignment) notFound();

  const submissions = await db.submission.findMany({
    where: { assignmentId },
    orderBy: { lastSubmittedAt: "desc" },
    include: {
      student: { select: { id: true, fullName: true } },
      versions: { orderBy: { versionNo: "desc" }, include: { attachments: true } },
      evaluations: { orderBy: { evaluatedAt: "desc" }, include: { attachments: true } },
      score: true,
    },
  });

  const pending = submissions.filter((s) => s.status === "SUBMITTED").length;
  const revision = submissions.filter((s) => s.status === "NEEDS_REVISION").length;
  const evaluated = submissions.filter((s) => s.status === "EVALUATED").length;
  const late = submissions.filter((s) => s.versions[0]?.isLate).length;

  return (
    <div className="admin-page admin-work">
      <header className="admin-heading space-y-2">
        <Link
          href="/admin/assignments"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-violet-600"
        >
          <ArrowRight className="size-3.5" />
          بازگشت به فهرست تکالیف
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1>جزئیات تکلیف</h1>
          {!assignment.isArchived ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/admin/assignments/${assignment.id}/edit`}>ویرایش تکلیف</Link>
            </Button>
          ) : null}
        </div>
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
          recipientsCount: assignment.recipients.length,
        }}
      >
        <AssignmentActions
          assignmentId={assignment.id}
          isActive={assignment.isActive}
          isArchived={assignment.isArchived}
        />
      </AssignmentSummary>

      <section className="admin-metrics">
        <StatCard icon={Clock} value={faNumber(pending)} label="در انتظار ارزیابی" tone="amber" />
        <StatCard icon={RotateCcw} value={faNumber(revision)} label="نیازمند اصلاح" tone="blue" />
        <StatCard icon={CheckCircle2} value={faNumber(evaluated)} label="ارزیابی‌شده" tone="emerald" />
        <StatCard icon={Users} value={faNumber(late)} label="ارسال دیرهنگام" tone="violet" />
      </section>

      <section className="admin-answers space-y-3">
        <h2 className="text-lg font-bold text-slate-900">پاسخ‌های هنرجویان</h2>
        {submissions.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="هنوز پاسخی ثبت نشده است"
            description="پس از ارسال پاسخ توسط هنرجویان، این‌جا نمایش داده می‌شود."
          />
        ) : (
          <Table aria-label="پاسخ‌های هنرجویان">
            <TableHeader>
              <TableRow>
                <TableHead>هنرجو</TableHead>
                <TableHead>آخرین ارسال</TableHead>
                <TableHead>نسخه</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead>امتیاز</TableHead>
                <TableHead>مسئول ارزیابی</TableHead>
                <TableHead className="text-end">جزئیات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {submissions.map((submission) => (
                <TableRow key={submission.id}>
                  <TableCell className="wrap-anywhere font-semibold text-foreground">
                    {submission.student.fullName}
                  </TableCell>
                  <TableCell data-label="آخرین ارسال" className="answer-date text-xs text-muted-foreground">
                    {formatJalaliDateTime(submission.lastSubmittedAt)}
                  </TableCell>
                  <TableCell data-label="نسخه" className="text-xs text-foreground">
                    {faNumber(submission.versions[0]?.versionNo ?? 0)}
                  </TableCell>
                  <TableCell className="answer-status">
                    <SubmissionStatusBadge status={submission.status} />
                  </TableCell>
                  <TableCell data-label="امتیاز" className="answer-score whitespace-nowrap">
                    {submission.score ? (
                      <ScorePill
                        score={submission.score.score}
                        maxScore={submission.score.maxScore}
                      />
                    ) : (
                      <span className="text-[11px] text-slate-500">—</span>
                    )}
                  </TableCell>
                  <TableCell data-label="مسئول ارزیابی" className="answer-evaluator wrap-anywhere text-xs text-muted-foreground">
                    {submission.evaluations[0]?.evaluatorName ?? "—"}
                  </TableCell>
                  <TableCell className="answer-review text-end whitespace-nowrap">
                    <Button asChild size="sm" variant="ghost">
                      <Link
                        href={`/admin/assignments/${assignment.id}/submissions/${submission.id}`}
                      >
                        مشاهده و اصلاح
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      {submissions.some((s) => s.score) ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">اصلاح نمرات ثبت‌شده</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-[11px] leading-relaxed text-slate-400">
              هر اصلاح نمره با علت و نام شما در تاریخچه ثبت می‌شود و امتیاز قبلی حفظ می‌گردد.
            </p>
            {submissions
              .filter((s) => s.score)
              .map((submission) => (
                <div key={submission.id} className="rounded-lg border border-border p-3">
                  <p className="mb-2 text-xs font-bold text-slate-700">
                    {submission.student.fullName}
                  </p>
                  <AdminScoreForm
                    studentScoreId={submission.score!.id}
                    currentScore={submission.score!.score}
                    maxScore={submission.score!.maxScore}
                  />
                </div>
              ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
