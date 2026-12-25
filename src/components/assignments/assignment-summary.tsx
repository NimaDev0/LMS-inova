import { CalendarClock, ClipboardList, Info, TimerOff, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AttachmentList, type AttachmentItem } from "@/components/assignments/attachments";
import { AssignmentStateBadge, LateSubmissionBadge } from "@/components/assignments/status-badges";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";
import { assignmentState } from "@/lib/assignments";

export interface AssignmentSummaryData {
  id: number;
  title: string;
  description: string;
  maxScore: number;
  publishedAt: Date;
  dueAt: Date;
  allowLate: boolean;
  audienceAll: boolean;
  isActive: boolean;
  isArchived: boolean;
  course: { title: string };
  attachments: AttachmentItem[];
  recipientsCount?: number;
}

/** خلاصه خوانای تکلیف — مشترک بین پنل مدرس، ادمین و هنرجو */
export function AssignmentSummary({
  assignment,
  children,
}: {
  assignment: AssignmentSummaryData;
  children?: React.ReactNode;
}) {
  const state = assignmentState(assignment);

  return (
    <Card className="@container min-w-0">
      <CardHeader className="gap-3">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 basis-60 space-y-1">
            <p className="break-words text-[11px] font-bold text-violet-500">
              {assignment.course.title}
            </p>
            <CardTitle className="break-words text-base sm:text-lg">{assignment.title}</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <AssignmentStateBadge state={state} />
            {!assignment.isActive && !assignment.isArchived ? (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-500">
                غیرفعال
              </span>
            ) : null}
            {assignment.isArchived ? (
              <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-600">
                آرشیوشده
              </span>
            ) : null}
            {assignment.allowLate ? <LateSubmissionBadge /> : null}
          </div>
        </div>
        {children ? <div className="min-w-0">{children}</div> : null}
      </CardHeader>

      <CardContent className="min-w-0 space-y-5">
        {assignment.description ? (
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">
            {assignment.description}
          </p>
        ) : (
          <p className="flex items-center gap-1.5 text-xs text-slate-400">
            <Info className="size-3.5 shrink-0" />
            توضیحی برای این تکلیف ثبت نشده است.
          </p>
        )}

        <div className="grid gap-3 @sm:grid-cols-2 @2xl:grid-cols-4">
          <div className="min-w-0 rounded-lg bg-slate-50/70 px-3 py-2.5">
            <p className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
              <ClipboardList className="size-3 shrink-0" />
              سقف امتیاز
            </p>
            <p className="mt-0.5 break-words text-sm font-extrabold text-slate-800">
              {faNumber(assignment.maxScore)}
            </p>
          </div>
          <div className="min-w-0 rounded-lg bg-slate-50/70 px-3 py-2.5">
            <p className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
              <CalendarClock className="size-3 shrink-0" />
              انتشار
            </p>
            <p className="mt-0.5 break-words text-xs font-bold text-slate-700">
              {formatJalaliDateTime(assignment.publishedAt)}
            </p>
          </div>
          <div className="min-w-0 rounded-lg bg-slate-50/70 px-3 py-2.5">
            <p className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
              <TimerOff className="size-3 shrink-0" />
              پایان مهلت
            </p>
            <p className="mt-0.5 break-words text-xs font-bold text-slate-700">
              {formatJalaliDateTime(assignment.dueAt)}
            </p>
          </div>
          <div className="min-w-0 rounded-lg bg-slate-50/70 px-3 py-2.5">
            <p className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
              <Users className="size-3 shrink-0" />
              مخاطبان
            </p>
            <p className="mt-0.5 break-words text-xs font-bold text-slate-700">
              {assignment.audienceAll
                ? "همه هنرجویان دوره"
                : `${faNumber(assignment.recipientsCount ?? 0)} هنرجوی انتخاب‌شده`}
            </p>
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <p className="text-xs font-bold text-slate-700">فایل‌های راهنما</p>
          <AttachmentList items={assignment.attachments} hrefBase="/api/assignment-attachments" />
        </div>
      </CardContent>
    </Card>
  );
}
