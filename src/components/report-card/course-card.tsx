/**
 * آپدیت ۱۶ — کارت هر دوره در کارنامه
 */
import Link from "next/link";
import {
  Award,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  Download,
  MessageSquareText,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { AttendanceSummary, ReportStatusBadge, ScorePercent } from "@/components/report-card/bits";
import { faNumber } from "@/lib/utils";
import type { ReportCardCourse } from "@/lib/report-card";

export function ReportCourseCard({
  course,
  detailsHref,
  pdfHref,
}: {
  course: ReportCardCourse;
  detailsHref: string;
  pdfHref?: string | null;
}) {
  return (
    <Card className="flex h-full min-w-0 flex-col">
      <CardHeader className="gap-2.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-52 items-start gap-2.5">
            <span
              aria-hidden="true"
              className="icon-tile size-9 shrink-0 rounded-xl bg-[linear-gradient(140deg,#8f74ff,#4d8dff)] text-white"
            >
              <BookOpen className="size-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="min-w-0 break-words text-[13px] font-bold leading-snug text-foreground sm:text-sm">
                  {course.title}
                </p>
                {course.groupCode ? (
                  <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                    {course.groupCode}
                  </span>
                ) : null}
              </div>
              <p className="flex items-start gap-1 text-[11px] font-medium leading-snug text-muted-foreground">
                <UserRound className="mt-0.5 size-3 shrink-0" />
                <span className="min-w-0 break-words">
                  {course.teacherName
                    ? `مدرس: ${course.teacherName}`
                    : "مدرسی تخصیص داده نشده"}
                </span>
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1 sm:flex-col sm:items-end">
            <ReportStatusBadge status={course.status} />
            {!course.isActive ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                دوره غیرفعال
              </span>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-3 p-4 pt-0 sm:gap-4 sm:p-5 sm:pt-0">
        <div className="flex flex-wrap items-end justify-between gap-2 rounded-xl bg-surface-inset px-3 py-2.5">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[10px] font-bold text-muted-foreground">درصد کارنامه دوره</p>
            <ScorePercent
              percent={course.percent}
              total={course.scoreTotal}
              maxTotal={course.scoreMaxTotal}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
              <ClipboardCheck className="size-3 text-violet-500" />
              تکالیف {faNumber(course.assignmentCount)}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
              <Award className="size-3 text-emerald-500" />
              ارزیابی {faNumber(course.evaluatedCount)}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
              <MessageSquareText className="size-3 text-blue-500" />
              بازخورد {faNumber(course.feedbackCount)}
            </span>
          </div>
        </div>

        <div className="min-w-0 space-y-1.5">
          <p className="flex items-center gap-1 text-[11px] font-bold text-muted-foreground">
            <CalendarCheck className="size-3 text-emerald-500" />
            حضور و غیاب
          </p>
          <AttendanceSummary attendance={course.attendance} />
        </div>

        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <Button asChild variant="gradient" size="sm" className="flex-1 basis-32 sm:flex-none">
            <Link href={detailsHref}>مشاهده جزئیات</Link>
          </Button>
          {pdfHref ? (
            <Button asChild variant="outline" size="sm" className="flex-1 basis-32 sm:flex-none">
              <a href={pdfHref}>
                <Download />
                PDF این دوره
              </a>
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
