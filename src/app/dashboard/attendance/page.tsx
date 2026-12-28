import type { Metadata } from "next";
import Link from "next/link";
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileQuestion,
  QrCode,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { requireStudent } from "@/lib/guards";
import { db } from "@/lib/db";
import { emptyAttendanceCounts, sweepExpiredSessions } from "@/lib/attendance";
import { AttendanceStatusBadge } from "@/components/attendance/status-badge";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
export const metadata: Metadata = { title: "حضور و غیاب" };

export default async function StudentAttendancePage() {
  const student = await requireStudent();
  await sweepExpiredSessions();

  const enrollments = await db.courseEnrollment.findMany({
    where: { studentId: student.id },
    orderBy: { course: { title: "asc" } },
    include: {
      course: {
        select: {
          id: true,
          title: true,
          isActive: true,
          sessions: {
            // فقط جلسه‌های گروه خود هنرجو
            where: {
              OR: [
                { groupId: null },
                { group: { enrollments: { some: { studentId: student.id } } } },
              ],
            },
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            select: {
              id: true,
              title: true,
              sortOrder: true,
              attendance: {
                select: {
                  status: true,
                  startedAt: true,
                  endedAt: true,
                  records: {
                    where: { studentId: student.id },
                    select: { status: true, recordedAt: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  const overall = emptyAttendanceCounts();
  const courses = enrollments.map(({ course }) => {
    const rows = course.sessions.map((session) => {
      const status = session.attendance?.records[0]?.status ?? "UNRECORDED";
      const recordedAt = session.attendance?.records[0]?.recordedAt ?? null;
      if (status in overall) overall[status as keyof typeof overall] += 1;
      return {
        id: session.id,
        label: `جلسه ${session.sortOrder + 1}`,
        title: session.title,
        status,
        date: session.attendance?.startedAt ?? null,
        recordedAt,
        sessionState: session.attendance?.status ?? "SCHEDULED",
      };
    });
    return { course, rows };
  });

  return (
    <div className="student-page student-attendance">
      <header className="student-heading student-row">
        <div className="space-y-1">
          <h1>
            <CalendarCheck className="size-6 text-primary" />
            حضور و غیاب
          </h1>
          <p className="text-sm text-muted-foreground">
            سابقه کامل وضعیت حضور شما در همه جلسات دوره‌هایتان — بدون درصد و امتیاز
          </p>
        </div>
        <Button asChild variant="gradient">
          <Link href="/dashboard/attendance/scan">
            <QrCode />
            ثبت حضور با QR
          </Link>
        </Button>
      </header>

      <section className="student-stats student-stats-five">
        <StatCard icon={CheckCircle2} value={faNumber(overall.PRESENT)} label="حاضر" tone="emerald" />
        <StatCard icon={XCircle} value={faNumber(overall.ABSENT)} label="غایب" tone="rose" />
        <StatCard icon={Clock} value={faNumber(overall.LATE)} label="تأخیر" tone="amber" />
        <StatCard icon={ShieldCheck} value={faNumber(overall.EXCUSED)} label="غیبت موجه" tone="blue" />
        <StatCard
          icon={FileQuestion}
          value={faNumber(overall.UNRECORDED)}
          label="ثبت‌نشده"
          tone="cyan"
        />
      </section>

      {courses.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="هنوز در دوره‌ای ثبت‌نام نکرده‌اید"
          description="پس از تخصیص دوره توسط مدیریت، سوابق حضور و غیاب شما این‌جا نمایش داده می‌شود."
        />
      ) : (
        <div className="space-y-6">
          {courses.map(({ course, rows }) => {
            const courseCounts = emptyAttendanceCounts();
            for (const row of rows) {
              if (row.status in courseCounts) {
                courseCounts[row.status as keyof typeof courseCounts] += 1;
              }
            }
            return (
              <Card key={course.id}>
                <CardHeader className="gap-2">
                  <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
                    {course.title}
                    {!course.isActive ? (
                      <span className="rounded-full bg-surface-inset px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                        غیرفعال
                      </span>
                    ) : null}
                  </CardTitle>
                  <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-muted-foreground">
                    <span className="rounded-full bg-success/10 px-2 py-0.5 text-success">
                      حاضر {faNumber(courseCounts.PRESENT)}
                    </span>
                    <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-destructive">
                      غایب {faNumber(courseCounts.ABSENT)}
                    </span>
                    <span className="rounded-full bg-warning/10 px-2 py-0.5 text-warning">
                      تأخیر {faNumber(courseCounts.LATE)}
                    </span>
                    <span className="rounded-full bg-info/10 px-2 py-0.5 text-info">
                      موجه {faNumber(courseCounts.EXCUSED)}
                    </span>
                    <span className="rounded-full bg-surface-inset px-2 py-0.5 text-secondary-foreground">
                      ثبت‌نشده {faNumber(courseCounts.UNRECORDED)}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {rows.length === 0 ? (
                    <p className="px-5 py-6 text-center text-xs text-muted-foreground">
                      برای این دوره هنوز جلسه‌ای ثبت نشده است.
                    </p>
                  ) : (
                    <>
                      {/* موبایل: کارت به‌جای جدول تا هیچ ستونی بیرون از عرض صفحه نماند */}
                      <ul className="divide-y divide-border/70 md:hidden">
                        {rows.map((row) => (
                          <li key={row.id} className="min-w-0 space-y-1.5 px-4 py-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-muted-foreground">
                                {row.label}
                              </span>
                              <AttendanceStatusBadge status={row.status} />
                            </div>
                            <p className="break-words text-[13px] font-semibold text-foreground">
                              {row.title}
                            </p>
                            <p className="text-[11px] leading-relaxed text-muted-foreground">
                              تاریخ جلسه: {row.date ? formatJalaliDateTime(row.date) : "—"}
                              {row.recordedAt
                                ? ` · زمان ثبت: ${formatJalaliDateTime(row.recordedAt)}`
                                : ""}
                            </p>
                          </li>
                        ))}
                      </ul>

                      {/* دسکتاپ و تبلت: جدول کامل */}
                      <div className="hidden md:block">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>جلسه</TableHead>
                              <TableHead>عنوان</TableHead>
                              <TableHead>تاریخ جلسه</TableHead>
                              <TableHead>وضعیت</TableHead>
                              <TableHead>زمان ثبت</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {rows.map((row) => (
                              <TableRow key={row.id}>
                                <TableCell className="text-xs font-bold text-foreground">
                                  {row.label}
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground">
                                  {row.title}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                  {row.date ? formatJalaliDateTime(row.date) : "—"}
                                </TableCell>
                                <TableCell>
                                  <AttendanceStatusBadge status={row.status} />
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                  {row.recordedAt ? formatJalaliDateTime(row.recordedAt) : "—"}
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
            );
          })}
        </div>
      )}
    </div>
  );
}
