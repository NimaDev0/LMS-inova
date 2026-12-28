import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, ClipboardList, Clock, RotateCcw, Send, Timer } from "lucide-react";
import { requireStudent } from "@/lib/guards";
import { assignmentState } from "@/lib/assignments";
import { notifyAssignmentsPublished } from "@/lib/notifications";
import {
  STUDENT_ASSIGNMENT_PAGE_SIZE,
  STUDENT_ASSIGNMENT_STATUS_LABELS,
  loadStudentAssignmentsPage,
  parseStudentAssignmentStatus,
  type StudentAssignmentRow,
  type StudentAssignmentStatus,
} from "@/lib/student-assignments";
import { parseServerPage } from "@/lib/pagination";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { ServerPagination } from "@/components/shared/server-pagination";
import { AssignmentStateBadge, ScorePill } from "@/components/assignments/status-badges";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تکالیف من" };

const BASE_PATH = "/dashboard/assignments";

const STATUS_CHIPS: { value: StudentAssignmentStatus; icon: typeof Clock }[] = [
  { value: "all", icon: ClipboardList },
  { value: "open", icon: Send },
  { value: "submitted", icon: Clock },
  { value: "revision", icon: RotateCcw },
  { value: "evaluated", icon: CheckCircle2 },
];

function StudentAssignmentCard({ row }: { row: StudentAssignmentRow }) {
  const state = assignmentState(row);
  const submission = row.submission;
  const latestVersion = submission?.versions[0] ?? null;

  return (
    <Link
      href={`/dashboard/assignments/${row.id}`}
      className="student-assignment group card-lift"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-bold text-primary">{row.course.title}</p>
          <h3 className="text-base font-bold leading-relaxed text-foreground">{row.title}</h3>
        </div>
        {submission?.score ? (
          <ScorePill score={submission.score.score} maxScore={submission.score.maxScore} />
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <AssignmentStateBadge state={state} />
        {latestVersion?.isLate ? (
          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">
            ارسال دیرهنگام
          </span>
        ) : null}
        {!submission ? (
          <span className="rounded-full bg-surface-inset px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
            ارسال نشده
          </span>
        ) : null}
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
        <span className="flex items-center gap-1 text-muted-foreground">
          <Timer className="size-3" />
          مهلت: {formatJalaliDateTime(row.dueAt)}
        </span>
        <span className="font-bold text-primary group-hover:underline">
          {submission ? "مشاهده پاسخ" : "مشاهده تکلیف"}
        </span>
      </div>
    </Link>
  );
}

/**
 * آپدیت ۲۰ — «تکالیف و تمرین‌ها» پنل هنرجو
 *
 * صفحه‌بندی کاملاً سمت سرور است: هر صفحه فقط ۱۰ تکلیف از دیتابیس خوانده می‌شود
 * (پیش‌تر تا ۱۲۰ تکلیف با پاسخ‌ها و نسخه‌ها یک‌جا بارگذاری می‌شد). فیلتر وضعیت و
 * شماره صفحه در همه لینک‌ها حفظ می‌شوند و مرتب‌سازی (مهلت نزدیک‌تر اول) تغییر
 * نکرده است. دامنه دسترسی همان قبلی است و در سرور اعمال می‌شود.
 */
export default async function StudentAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const student = await requireStudent();
  const params = await searchParams;
  const status = parseStudentAssignmentStatus(params.status);

  const result = await loadStudentAssignmentsPage({
    studentId: student.id,
    status,
    page: parseServerPage(params.page),
  });

  // اعلان انتشار تکالیف این صفحه (بدون تکرار، به‌کمک dedupeKey)
  await notifyAssignmentsPublished(
    student.id,
    result.items.map((assignment) => ({
      id: assignment.id,
      title: assignment.title,
      publishedAt: assignment.publishedAt,
    }))
  );

  return (
    <div className="student-page student-assignments">
      <header className="student-heading">
        <h1>
          <ClipboardList className="size-6 text-primary" />
          تکالیف و تمرین‌ها
        </h1>
        <p className="text-sm text-muted-foreground">
          تکالیف دوره‌های شما، وضعیت ارسال و بازخورد مدرس — همه در یک نگاه
        </p>
      </header>

      <section className="student-stats">
        <StatCard icon={Send} value={faNumber(result.stats.open)} label="تکلیف باز" tone="cyan" />
        <StatCard
          icon={Clock}
          value={faNumber(result.stats.submitted)}
          label="در انتظار ارزیابی"
          tone="amber"
        />
        <StatCard
          icon={RotateCcw}
          value={faNumber(result.stats.revision)}
          label="نیازمند اصلاح"
          tone="blue"
        />
        <StatCard
          icon={CheckCircle2}
          value={faNumber(result.stats.evaluated)}
          label="ارزیابی‌شده"
          tone="emerald"
        />
      </section>

      <nav className="student-filters" aria-label="فیلتر وضعیت تکالیف">
        {STATUS_CHIPS.map((chip) => {
          const active = chip.value === status;
          const href =
            chip.value === "all" ? BASE_PATH : `${BASE_PATH}?status=${chip.value}`;
          return (
            <Link
              key={chip.value}
              href={href}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "bg-brand-gradient text-white shadow-soft"
                  : "bg-card text-muted-foreground hover:bg-accent hover:text-primary"
              }
            >
              {STUDENT_ASSIGNMENT_STATUS_LABELS[chip.value]}
            </Link>
          );
        })}
      </nav>

      {result.items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={
            status === "all"
              ? "هنوز تکلیفی ندارید"
              : `تکلیفی در «${STUDENT_ASSIGNMENT_STATUS_LABELS[status]}» نیست`
          }
          description="با انتشار تکلیف توسط مدرس، این‌جا نمایش داده می‌شود."
        />
      ) : (
        <div className="space-y-3">
          <div className="student-grid">
            {result.items.map((row) => (
              <StudentAssignmentCard key={row.id} row={row} />
            ))}
          </div>

          {result.totalPages > 1 ? (
            <div className="rounded-xl border border-border bg-card">
              <ServerPagination
                basePath={BASE_PATH}
                params={{ status: status === "all" ? "" : status }}
                page={result.page}
                totalPages={result.totalPages}
                total={result.total}
                pageSize={STUDENT_ASSIGNMENT_PAGE_SIZE}
                itemLabel="تکلیف"
                ariaLabel="صفحه‌بندی تکالیف من"
              />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
