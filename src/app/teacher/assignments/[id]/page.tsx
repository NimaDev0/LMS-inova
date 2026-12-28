import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Inbox,
  Pencil,
  RotateCcw,
  UserRound,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { loadAssignmentForStaff } from "@/lib/assignments";
import { AssignmentSummary } from "@/components/assignments/assignment-summary";
import { AssignmentActions } from "@/components/assignments/assignment-actions";
import {
  NotSubmittedBadge,
  ScorePill,
  SubmissionStatusBadge,
} from "@/components/assignments/status-badges";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Card } from "@/components/ui/card";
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

export default async function TeacherAssignmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const teacher = await requireTeacher();
  const { id } = await params;
  const assignmentId = Number(id);
  if (!Number.isInteger(assignmentId) || assignmentId <= 0) notFound();

  const assignment = await loadAssignmentForStaff(teacher, assignmentId);
  if (!assignment) notFound();

  const submissions = await db.submission.findMany({
    where: { assignmentId },
    orderBy: { lastSubmittedAt: "desc" },
    include: {
      student: { select: { id: true, fullName: true } },
      versions: {
        orderBy: { versionNo: "desc" },
        include: { attachments: true },
      },
      evaluations: { orderBy: { evaluatedAt: "desc" }, include: { attachments: true } },
      score: true,
    },
  });

  const pending = submissions.filter((s) => s.status === "SUBMITTED").length;
  const revision = submissions.filter((s) => s.status === "NEEDS_REVISION").length;
  const evaluated = submissions.filter((s) => s.status === "EVALUATED").length;
  const late = submissions.filter((s) => s.versions[0]?.isLate).length;

  return (
    <div className="teacher-page teacher-work">
      <header className="teacher-heading space-y-2">
        <Link
          href="/teacher/assignments"
          className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
        >
          <ArrowRight className="size-3.5" />
          بازگشت به فهرست تکالیف
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1>جزئیات تکلیف</h1>
          {!assignment.isArchived ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/teacher/assignments/${assignment.id}/edit`}>
                <Pencil />
                ویرایش تکلیف
              </Link>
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

      <section className="teacher-metrics">
        <StatCard icon={Clock} value={faNumber(pending)} label="در انتظار ارزیابی" tone="amber" />
        <StatCard icon={RotateCcw} value={faNumber(revision)} label="نیازمند اصلاح" tone="blue" />
        <StatCard icon={CheckCircle2} value={faNumber(evaluated)} label="ارزیابی‌شده" tone="emerald" />
        <StatCard icon={Users} value={faNumber(late)} label="ارسال دیرهنگام" tone="cyan" />
      </section>

      <section className="teacher-records space-y-3">
        <h2 className="text-lg font-bold text-foreground">پاسخ‌های هنرجویان</h2>

        {submissions.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="هنوز پاسخی ثبت نشده است"
            description="پس از ارسال پاسخ توسط هنرجویان، فهرست آن‌ها این‌جا نمایش داده می‌شود."
          />
        ) : (
          <Table className="teacher-answers" aria-label="پاسخ‌های هنرجویان">
            <TableHeader>
              <TableRow>
                <TableHead>هنرجو</TableHead>
                <TableHead>آخرین ارسال</TableHead>
                <TableHead>نسخه</TableHead>
                <TableHead>ارسال دیرهنگام</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead>امتیاز</TableHead>
                <TableHead className="text-end">جزئیات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {submissions.map((submission) => {
                const latest = submission.versions[0];
                return (
                  <TableRow key={submission.id}>
                    <TableCell className="record-name font-semibold text-foreground">
                      <UserRound aria-hidden="true" />
                      {submission.student.fullName}
                    </TableCell>
                    <TableCell className="answer-date text-xs text-muted-foreground">
                      <CalendarClock aria-hidden="true" />
                      {formatJalaliDateTime(submission.lastSubmittedAt)}
                    </TableCell>
                    <TableCell data-label="نسخه" className="text-xs text-muted-foreground">
                      {faNumber(latest?.versionNo ?? 0)}
                    </TableCell>
                    <TableCell className="answer-late">
                      {latest?.isLate ? (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600">
                          دیرهنگام
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">—</span>
                      )}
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
                        <span className="text-[11px] text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="answer-review text-end whitespace-nowrap">
                      <Button asChild size="sm" variant="ghost">
                        <Link
                          href={`/teacher/assignments/${assignment.id}/submissions/${submission.id}`}
                        >
                          بررسی و ارزیابی
                          <ArrowLeft aria-hidden="true" />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>

      {assignment.recipients.length > 0 ? (
        <Card className="p-5">
          <h2 className="text-sm font-bold text-foreground">مخاطبان اختصاصی</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {assignment.recipients.map((recipient) => (
              <span
                key={recipient.id}
                className="rounded-full bg-surface-inset px-2.5 py-1 text-[11px] font-semibold text-secondary-foreground"
              >
                {recipient.student.fullName}
              </span>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
