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
        <StatCard icon={Send} value={faNumber(result.stats.open)} label="تکلیف باز" tone="violet" />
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

      <nav className="flex flex-wrap items-center gap-2" aria-label="فیلتر وضعیت تکالیف">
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
                  ? "rounded-full bg-violet-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm"
                  : "rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-bold text-slate-600 transition-colors hover:bg-violet-50 hover:text-violet-600"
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
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
