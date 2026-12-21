/**
 * آپدیت ۱۶ — جزئیات کارنامه یک دوره (نمرات، بازخوردها، حضور و غیاب)
 * این کامپوننت فقط داده‌ای را نمایش می‌دهد که سرور از قبل مجاز دانسته است.
 */
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  ClipboardCheck,
  Download,
  FileText,
  MessageSquareText,
  Paperclip,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/shared/stat-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AttendanceSummary,
  GradeStatusBadge,
  ReportStatusBadge,
  ScorePercent,
} from "@/components/report-card/bits";
import { faNumber, formatFileSize, formatJalaliDateTime } from "@/lib/utils";
import type { ReportCardCourse } from "@/lib/report-card";

function rowPercent(score: number, maxScore: number): string {
  if (!Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0) return "—";
  return `${faNumber(Math.round((score / maxScore) * 1000) / 10)}٪`;
}

export function CourseReportDetail({
  course,
  backHref,
  pdfHref,
}: {
  course: ReportCardCourse;
  backHref: string;
  pdfHref?: string | null;
}) {
  const grades = course.grades ?? [];
  const feedbackRows = grades.filter((grade) => grade.feedback.trim().length > 0);

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64 space-y-1.5">
          <Button asChild variant="ghost" size="sm" className="-ms-2">
            <Link href={backHref}>
              <ArrowRight />
              بازگشت به کارنامه
            </Link>
          </Button>
          <h1 className="break-words text-xl font-extrabold leading-tight text-foreground sm:text-2xl">
            {course.title}
            {course.groupCode ? (
              <span className="ms-2 inline-block rounded-full bg-blue-50 px-2.5 py-1 align-middle text-xs font-bold text-blue-700">
                گروه {course.groupCode}
              </span>
            ) : null}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-muted-foreground">
            <ReportStatusBadge status={course.status} />
            <span className="inline-flex min-w-0 items-start gap-1">
              <UserRound className="mt-0.5 size-3 shrink-0" />
              <span className="min-w-0 break-words">
                {course.teacherName
                  ? `مدرس: ${course.teacherName}`
                  : "مدرسی تخصیص داده نشده"}
              </span>
            </span>
            {!course.isActive ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-bold text-slate-500">
                دوره غیرفعال
              </span>
            ) : null}
          </div>
        </div>
        {pdfHref ? (
          <Button asChild variant="gradient" size="sm" className="w-full sm:w-auto">
            <a href={pdfHref}>
              <Download />
              PDF کارنامه این دوره
            </a>
          </Button>
        ) : null}
      </header>

      <section className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
        <StatCard
          icon={ClipboardCheck}
          value={faNumber(course.assignmentCount)}
          label="تکالیف دوره"
          tone="violet"
          className="min-w-0 p-3 sm:p-5"
        />
        <StatCard
          icon={ClipboardCheck}
          value={faNumber(course.evaluatedCount)}
          label="ارزیابی معتبر"
          tone="emerald"
          className="min-w-0 p-3 sm:p-5"
        />
        <StatCard
          icon={MessageSquareText}
          value={faNumber(course.feedbackCount)}
          label="بازخورد ثبت‌شده"
          tone="blue"
          className="min-w-0 p-3 sm:p-5"
        />
        <StatCard
          icon={CalendarCheck}
          value={faNumber(course.attendance.heldSessions)}
          label="جلسه برگزارشده"
          tone="cyan"
          className="min-w-0 p-3 sm:p-5"
        />
      </section>

      <Card className="min-w-0">
        <CardHeader className="flex flex-wrap items-end justify-between gap-2 p-4 pb-2 sm:p-5 sm:pb-2">
          <CardTitle className="text-sm">درصد کارنامه دوره</CardTitle>
          <ScorePercent
            percent={course.percent}
            total={course.scoreTotal}
            maxTotal={course.scoreMaxTotal}
            size="lg"
          />
        </CardHeader>
        <CardContent className="space-y-1 p-4 pt-0 text-[11px] text-muted-foreground sm:p-5 sm:pt-0">
          <p>
            فقط ارزیابی‌های معتبر ثبت‌شده در محاسبه می‌آیند: مجموع نمرات کسب‌شده تقسیم بر
            مجموع سقف نمره همان تکالیف.
          </p>
          {course.pendingCount > 0 || course.notSubmittedCount > 0 ? (
            <p className="font-semibold text-amber-700">
              {faNumber(course.pendingCount)} تکلیف در انتظار ارزیابی و{" "}
              {faNumber(course.notSubmittedCount)} تکلیف ارسال‌نشده — این موارد صفر محسوب
              نمی‌شوند.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="p-4 pb-2 sm:p-5 sm:pb-2">
          <CardTitle className="text-sm">جزئیات نمرات</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {grades.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-muted-foreground">
              هنوز تکلیفی برای این دوره منتشر نشده است.
            </p>
          ) : (
            <>
              {/* موبایل: کارت به‌جای جدول — بدون اسکرول افقی */}
              <ul className="divide-y divide-border/70 md:hidden">
                {grades.map((grade) => (
                  <li key={grade.assignmentId} className="min-w-0 space-y-2 px-3 py-3 sm:px-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 flex-1 basis-40 break-words text-[13px] font-bold leading-snug text-foreground">
                        {grade.title}
                      </p>
                      <span className="shrink-0">
                        <GradeStatusBadge grade={grade} />
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="font-bold text-foreground">
                        {grade.score === null
                          ? "—"
                          : `${faNumber(grade.score)} از ${faNumber(grade.maxScore)}`}
                      </span>
                      <span>
                        {grade.score === null
                          ? "بدون نمره معتبر"
                          : `${rowPercent(grade.score, grade.maxScore)} درصد`}
                      </span>
                      <span>
                        {grade.evaluatedAt
                          ? `ارزیابی: ${formatJalaliDateTime(grade.evaluatedAt)}`
                          : grade.submittedAt
                            ? `ارسال: ${formatJalaliDateTime(grade.submittedAt)}`
                            : "ارسال نشده"}
                      </span>
                    </div>
                    {grade.feedback.trim() ? (
                      <p className="rounded-lg bg-surface-inset px-2.5 py-2 text-[11px] leading-relaxed text-foreground">
                        <MessageSquareText className="me-1 inline size-3 text-blue-500" />
                        {grade.feedback}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>

              {/* دسکتاپ: جدول کامل */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>تکلیف</TableHead>
                      <TableHead>تاریخ ارزیابی</TableHead>
                      <TableHead>نمره</TableHead>
                      <TableHead>سقف نمره</TableHead>
                      <TableHead>درصد</TableHead>
                      <TableHead>وضعیت</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {grades.map((grade) => (
                      <TableRow key={grade.assignmentId}>
                        <TableCell className="max-w-[14rem] text-xs font-bold text-foreground">
                          <span className="break-words">{grade.title}</span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {grade.evaluatedAt ? formatJalaliDateTime(grade.evaluatedAt) : "—"}
                        </TableCell>
                        <TableCell className="text-xs font-bold tabular-nums text-foreground">
                          {grade.score === null ? "—" : faNumber(grade.score)}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-muted-foreground">
                          {faNumber(grade.maxScore)}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-muted-foreground">
                          {grade.score === null ? "—" : rowPercent(grade.score, grade.maxScore)}
                        </TableCell>
                        <TableCell>
                          <GradeStatusBadge grade={grade} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader className="p-4 pb-2 sm:p-5 sm:pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <MessageSquareText className="size-4 shrink-0 text-blue-500" />
              بازخورد مدرس
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 p-4 pt-0 sm:p-5 sm:pt-0">
            {feedbackRows.length === 0 ? (
              <p className="rounded-xl bg-surface-inset px-3 py-3 text-[11px] text-muted-foreground">
                هنوز بازخوردی ثبت نشده است.
              </p>
            ) : (
              <ul className="space-y-3">
                {feedbackRows.map((grade) => (
                  <li
                    key={grade.assignmentId}
                    className="min-w-0 space-y-1.5 rounded-xl bg-surface-inset px-3 py-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <p className="min-w-0 break-words text-[12px] font-bold text-foreground">
                        {grade.title}
                      </p>
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {grade.evaluatedAt ? formatJalaliDateTime(grade.evaluatedAt) : ""}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-[11px] leading-relaxed text-foreground">
                      {grade.feedback}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                      {grade.score !== null ? (
                        <span className="font-bold text-emerald-700">
                          نمره: {faNumber(grade.score)} از {faNumber(grade.maxScore)}
                        </span>
                      ) : null}
                      {grade.submissionStatus === "NEEDS_REVISION" ? (
                        <span className="font-bold text-blue-700">درخواست اصلاح</span>
                      ) : null}
                    </div>
                    {grade.attachments.length > 0 ? (
                      <ul className="flex flex-wrap gap-1.5">
                        {grade.attachments.map((file) => (
                          <li key={file.id}>
                            <a
                              href={`/api/evaluation-attachments/${file.id}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-card px-2 py-1 text-[10px] font-bold text-violet-600 hover:text-violet-700"
                            >
                              <Paperclip className="size-3 shrink-0" />
                              <span className="max-w-[9rem] truncate sm:max-w-[12rem]">
                                {file.originalName}
                              </span>
                              {file.fileSize > 0 ? (
                                <span className="font-medium text-muted-foreground">
                                  ({formatFileSize(file.fileSize)})
                                </span>
                              ) : null}
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <FileText className="size-3" />
              فایل‌های بازخورد فقط از مسیر امن سرور و برای صاحب کارنامه قابل دریافت‌اند.
            </p>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="p-4 pb-2 sm:p-5 sm:pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <CalendarCheck className="size-4 shrink-0 text-emerald-500" />
              حضور و غیاب دوره
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 p-4 pt-0 sm:p-5 sm:pt-0">
            <AttendanceSummary attendance={course.attendance} />
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              وضعیت‌ها بدون تغییر و بدون درصد از سیستم حضور و غیاب نمایش داده می‌شوند؛
              جلسه‌های شروع‌نشده در آمار جلسه‌های برگزارشده شمرده نمی‌شوند و هیچ امتیازی از
              حضور محاسبه نمی‌شود.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
