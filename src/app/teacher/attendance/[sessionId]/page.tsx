import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import QRCode from "qrcode";
import {
  ArrowRight,
  CalendarCheck,
  Download,
  ListChecks,
  Timer,
  UserCheck,
} from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { db } from "@/lib/db";
import {
  countAttendanceStatuses,
  ensureAttendanceRecords,
  ensureAttendanceSession,
  getActiveQrToken,
  getDefaultDurationMinutes,
  sweepExpiredSessions,
} from "@/lib/attendance";
import { ATTENDANCE_STATUS_LABELS, ATTENDANCE_END_MODE_LABELS } from "@/lib/validation";
import { AttendanceSessionStatusBadge } from "@/components/attendance/status-badge";
import { SessionControls } from "@/components/attendance/session-controls";
import { QrPanel } from "@/components/attendance/qr-panel";
import { AttendanceRoster } from "@/components/attendance/attendance-roster";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مدیریت جلسه" };

export default async function TeacherAttendanceSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const teacher = await requireTeacher();
  const { sessionId: rawSessionId } = await params;
  const sessionId = Number(rawSessionId);
  if (!Number.isInteger(sessionId) || sessionId <= 0) notFound();

  await sweepExpiredSessions();
  await ensureAttendanceSession(sessionId);

  const attendance = await db.attendanceSession.findUnique({
    where: { sessionId },
    select: {
      id: true, courseId: true, groupId: true, durationMinutes: true, status: true,
      startedAt: true, endedAt: true, endMode: true, expiresAt: true,
      group: { select: { isActive: true } },
      session: { select: { title: true, sortOrder: true } },
      course: { select: { title: true, isActive: true } },
    },
  });
  if (!attendance) notFound();

  // کنترل دسترسی سرور: مدرس فقط گروه تخصیص‌یافته (و برای داده قدیمی بدون گروه، سطح دوره)
  const assigned = await db.teacherCourse.findFirst({
    where: {
      teacherId: teacher.id,
      courseId: attendance.courseId,
      ...(attendance.groupId ? { groupId: attendance.groupId } : {}),
    },
    select: { id: true },
  });
  if (!assigned) notFound();

  if (attendance.status !== "SCHEDULED") {
    await ensureAttendanceRecords(attendance.id);
  }

  const [records, enrollments, defaultDuration, positives] = await Promise.all([
    db.attendanceRecord.findMany({
      where: { attendanceSessionId: attendance.id },
      select: {
        studentId: true,
        status: true,
        source: true,
        recordedAt: true,
      },
    }),
    db.courseEnrollment.findMany({
      where: {
        courseId: attendance.courseId,
        ...(attendance.groupId ? { groupId: attendance.groupId } : {}),
      },
      orderBy: { student: { fullName: "asc" } },
      select: { student: { select: { id: true, fullName: true, isActive: true, role: true } } },
    }),
    getDefaultDurationMinutes(),
    db.attendancePositive.groupBy({
      by: ["studentId"],
      where: { attendanceSessionId: attendance.id },
      _count: { _all: true },
    }),
  ]);

  const positiveCounts = new Map(positives.map(row => [row.studentId, row._count._all]));

  const recordByStudent = new Map(records.map((record) => [record.studentId, record]));
  const roster = enrollments
    .map(({ student }) => {
      const record = recordByStudent.get(student.id);
      return {
        id: student.id,
        fullName: student.fullName,
        positiveCount: positiveCounts.get(student.id) ?? 0,
        canReceive: student.isActive && student.role === "STUDENT" && attendance.course.isActive && attendance.group?.isActive === true,
        status: record?.status ?? "UNRECORDED",
        source: record?.source ?? null,
        recordedAtISO: record?.recordedAt ? record.recordedAt.toISOString() : null,
      };
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "fa"));

  const counts = countAttendanceStatuses(records);
  const effectiveDuration = attendance.durationMinutes ?? defaultDuration;
  const isActive = attendance.status === "ACTIVE";

  let qr: { svg: string; scanUrl: string; expiresAtISO: string } | null = null;
  if (isActive && attendance.expiresAt && attendance.expiresAt.getTime() > Date.now()) {
    const activeToken = await getActiveQrToken(attendance.id);
    if (activeToken) {
      const headerList = await headers();
      const host =
        headerList.get("x-forwarded-host") ?? headerList.get("host") ?? "localhost:3000";
      const proto =
        headerList.get("x-forwarded-proto") ??
        (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
      const scanUrl = `${proto}://${host}/dashboard/attendance/scan?code=${encodeURIComponent(
        activeToken.token
      )}`;
      const svg = await QRCode.toString(scanUrl, {
        type: "svg",
        margin: 1,
        width: 320,
        errorCorrectionLevel: "M",
        color: { dark: "#10111B", light: "#ffffff" },
      });
      qr = { svg, scanUrl, expiresAtISO: attendance.expiresAt.toISOString() };
    }
  }

  return (
    <div className="teacher-page teacher-attendance">
      <header className="teacher-heading space-y-2">
        <Link
          href={`/teacher/attendance/course/${attendance.courseId}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
        >
          <ArrowRight className="size-3.5" />
          بازگشت به جلسات دوره
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1>
            <CalendarCheck aria-hidden="true" />
            جلسه {faNumber(attendance.session.sortOrder + 1)} — {attendance.session.title}
          </h1>
          <AttendanceSessionStatusBadge status={attendance.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          دوره {attendance.course.title} — ثبت حضور و غیاب، QR زنده و گزارش جلسه
        </p>
        {attendance.startedAt ? (
          <p className="text-xs text-muted-foreground">
            شروع: {formatJalaliDateTime(attendance.startedAt)}
            {attendance.endedAt
              ? ` — پایان: ${formatJalaliDateTime(attendance.endedAt)}${
                  attendance.endMode
                    ? ` (${ATTENDANCE_END_MODE_LABELS[attendance.endMode] ?? attendance.endMode})`
                    : ""
                }`
              : ""}
          </p>
        ) : null}
      </header>

      <SessionControls
        sessionId={sessionId}
        status={attendance.status}
        effectiveDuration={effectiveDuration}
        defaultDuration={defaultDuration}
        expiresAtISO={attendance.expiresAt ? attendance.expiresAt.toISOString() : null}
        isAdmin={false}
      />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {(["PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"] as const).map((status) => (
          <div
            key={status} data-status={status} className="teacher-tally"
          >
            <p className="text-xs font-semibold text-muted-foreground">
              {ATTENDANCE_STATUS_LABELS[status]}
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums text-foreground">
              {faNumber(counts[status])}
            </p>
          </div>
        ))}
      </section>

      <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
              <UserCheck className="size-5 text-primary" />
              فهرست هنرجویان دوره
            </h2>
            <span className="rounded-full bg-surface-inset px-2 py-0.5 text-[11px] font-semibold text-secondary-foreground">
              {faNumber(roster.length)} هنرجو
            </span>
            <Button asChild variant="outline" size="sm" className="ms-auto">
              <Link
                href={`/api/attendance/export?sessionId=${sessionId}${
                  attendance.groupId ? `&groupId=${attendance.groupId}` : ""
                }`}
                prefetch={false}
              >
                <Download />
                خروجی Excel
              </Link>
            </Button>
          </div>

          <AttendanceRoster
            sessionId={sessionId}
            students={roster}
            positiveDeadline={isActive ? attendance.expiresAt?.getTime() ?? 0 : 0}
            locked={!isActive}
            lockedReason={
              attendance.status === "SCHEDULED"
                ? "ابتدا جلسه را شروع کنید؛ ثبت وضعیت پیش از شروع جلسه ممکن نیست."
                : "پس از پایان جلسه، تغییر وضعیت توسط مدرس ممکن نیست."
            }
          />
        </div>

        <div className="min-w-0 space-y-4">
          {qr ? (
            <QrPanel svg={qr.svg} expiresAtISO={qr.expiresAtISO} scanUrl={qr.scanUrl} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">QR جلسه</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs leading-relaxed text-muted-foreground">
                <p className="flex items-center gap-1.5">
                  <ListChecks className="size-4 text-muted-foreground" />
                  {attendance.status === "SCHEDULED"
                    ? "پس از شروع جلسه، QR اختصاصی به‌صورت خودکار فعال می‌شود."
                    : "این جلسه پایان یافته و QR آن باطل شده است."}
                </p>
                <p className="flex items-center gap-1.5">
                  <Timer className="size-4 text-muted-foreground" />
                  مدت این جلسه: {faNumber(effectiveDuration)} دقیقه
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">توجه</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-[11px] leading-relaxed text-muted-foreground">
              <p>وضعیت پیش‌فرض همه هنرجویان «ثبت‌نشده» است.</p>
              <p>هیچ غیبت خودکاری ثبت نمی‌شود و هیچ درصدی محاسبه نمی‌گردد.</p>
              <p>
                اسکن QR تنها کد جلسه را تأیید می‌کند؛ تأیید حضور فیزیکی هنرجو در کلاس انجام
                نمی‌شود.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
