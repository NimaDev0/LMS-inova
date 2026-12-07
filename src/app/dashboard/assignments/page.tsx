import type { Metadata } from "next";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  RotateCcw,
  Send,
  Timer,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireStudent } from "@/lib/guards";
import { assignmentState, STUDENT_ASSIGNMENT_WHERE } from "@/lib/assignments";
import { notifyAssignmentsPublished } from "@/lib/notifications";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { AssignmentStateBadge, ScorePill } from "@/components/assignments/status-badges";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تکالیف من" };

interface AssignmentRow {
  id: number;
  title: string;
  dueAt: Date;
  publishedAt: Date;
  maxScore: number;
  isActive: boolean;
  isArchived: boolean;
  course: { id: number; title: string };
  submission: {
    status: string;
    lastSubmittedAt: Date;
    score: { score: number; maxScore: number } | null;
    versions: { versionNo: number; isLate: boolean }[];
  } | null;
}

function StudentAssignmentCard({ row }: { row: AssignmentRow }) {
  const state = assignmentState(row);
  const submission = row.submission;
  const latestVersion = submission?.versions[0] ?? null;

  return (
    <Link
      href={`/dashboard/assignments/${row.id}`}
      className="group flex flex-col gap-3 rounded-xl border border-border bg-card p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-soft-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-bold text-violet-500">{row.course.title}</p>
          <h3 className="text-sm font-bold leading-snug text-slate-900">{row.title}</h3>
        </div>
        {submission?.score ? (
          <ScorePill score={submission.score.score} maxScore={submission.score.maxScore} />
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <AssignmentStateBadge state={state} />
        {latestVersion?.isLate ? (
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600">
            ارسال دیرهنگام
          </span>
        ) : null}
        {!submission ? (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
            ارسال نشده
          </span>
        ) : null}
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/70 pt-3 text-[11px]">
        <span className="flex items-center gap-1 text-slate-400">
          <Timer className="size-3" />
          مهلت: {formatJalaliDateTime(row.dueAt)}
        </span>
        <span className="font-bold text-violet-600 group-hover:underline">
          {submission ? "مشاهده پاسخ" : "مشاهده تکلیف"}
        </span>
      </div>
    </Link>
  );
}

function Section({
  title,
  description,
  icon: Icon,
  rows,
  emptyText,
}: {
  title: string;
  description: string;
  icon: typeof Clock;
  rows: AssignmentRow[];
  emptyText: string;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Icon className="size-4 text-violet-500" />
          {title}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
            {faNumber(rows.length)}
          </span>
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">{description}</p>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={Icon} title={emptyText} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => (
            <StudentAssignmentCard key={row.id} row={row} />
          ))}
        </div>
      )}
    </section>
  );
}

export default async function StudentAssignmentsPage() {
  const student = await requireStudent();

  const assignments = await db.assignment.findMany({
    where: STUDENT_ASSIGNMENT_WHERE(student.id),
    orderBy: [{ dueAt: "asc" }],
    take: 120,
    include: {
      course: { select: { id: true, title: true } },
      submissions: {
        where: { studentId: student.id },
        include: {
          versions: {
            orderBy: { versionNo: "desc" },
            take: 1,
            select: { versionNo: true, isLate: true },
          },
          score: { select: { score: true, maxScore: true } },
        },
      },
    },
  });

  // اعلان انتشار تکالیفی که زمانشان فرا رسیده (بدون تکرار، به‌کمک dedupeKey)
  // آپدیت ۱۲ — یک کوئری dedupe برای همه تکالیف؛ قبلاً هر تکلیف یک findUnique داشت
  await notifyAssignmentsPublished(
    student.id,
    assignments.slice(0, 30).map((assignment) => ({
      id: assignment.id,
      title: assignment.title,
      publishedAt: assignment.publishedAt,
    }))
  );

  const rows: AssignmentRow[] = assignments.map((assignment) => ({
    id: assignment.id,
    title: assignment.title,
    dueAt: assignment.dueAt,
    publishedAt: assignment.publishedAt,
    maxScore: assignment.maxScore,
    isActive: assignment.isActive,
    isArchived: assignment.isArchived,
    course: assignment.course,
    submission: assignment.submissions[0]
      ? {
          status: assignment.submissions[0].status,
          lastSubmittedAt: assignment.submissions[0].lastSubmittedAt,
          score: assignment.submissions[0].score,
          versions: assignment.submissions[0].versions,
        }
      : null,
  }));

  const openRows = rows.filter((row) => !row.submission);
  const submittedRows = rows.filter((row) => row.submission?.status === "SUBMITTED");
  const revisionRows = rows.filter((row) => row.submission?.status === "NEEDS_REVISION");
  const evaluatedRows = rows.filter((row) => row.submission?.status === "EVALUATED");

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <ClipboardList className="size-6 text-violet-500" />
          تکالیف و تمرین‌ها
        </h1>
        <p className="text-sm text-slate-500">
          تکالیف دوره‌های شما، وضعیت ارسال و بازخورد مدرس — همه در یک نگاه
        </p>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Send} value={faNumber(openRows.length)} label="تکلیف باز" tone="violet" />
        <StatCard icon={Clock} value={faNumber(submittedRows.length)} label="در انتظار ارزیابی" tone="amber" />
        <StatCard icon={RotateCcw} value={faNumber(revisionRows.length)} label="نیازمند اصلاح" tone="blue" />
        <StatCard icon={CheckCircle2} value={faNumber(evaluatedRows.length)} label="ارزیابی‌شده" tone="emerald" />
      </section>

      {revisionRows.length > 0 ? (
        <Section
          title="نیازمند اصلاح"
          description="مدرس درخواست اصلاح داده است؛ نسخه جدید پاسخ خود را ارسال کنید."
          icon={RotateCcw}
          rows={revisionRows}
          emptyText="تکلیفی نیازمند اصلاح نیست."
        />
      ) : null}

      <Section
        title="تکالیف باز"
        description="تکالیفی که هنوز پاسخی برای آن‌ها ارسال نکرده‌اید."
        icon={Send}
        rows={openRows}
        emptyText="تکلیف بازی ندارید."
      />

      <Section
        title="ارسال‌شده"
        description="پاسخ‌های ارسال‌شده که در انتظار ارزیابی مدرس هستند."
        icon={Clock}
        rows={submittedRows}
        emptyText="پاسخی در انتظار ارزیابی نیست."
      />

      <Section
        title="ارزیابی‌شده"
        description="تکالیفی که امتیاز و بازخورد مدرس ثبت شده است."
        icon={CheckCircle2}
        rows={evaluatedRows}
        emptyText="هنوز تکلیف ارزیابی‌شده‌ای ندارید."
      />
    </div>
  );
}
