import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { ArrowRight, CalendarCheck, Download, History, UserCheck } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { db } from "@/lib/db";
import {
  countAttendanceStatuses,
  ensureAttendanceRecords,
  ensureAttendanceSession,
  getActiveQrToken,
  getDefaultDurationMinutes,
  sweepExpiredSessions,
} from "@/lib/attendance";
import {
  ATTENDANCE_END_MODE_LABELS,
  ATTENDANCE_STATUS_LABELS,
} from "@/lib/validation";
import { AttendanceSessionStatusBadge } from "@/components/attendance/status-badge";
import { SessionControls } from "@/components/attendance/session-controls";
import { QrPanel } from "@/components/attendance/qr-panel";
import { AttendanceRoster } from "@/components/attendance/attendance-roster";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مدیریت جلسه حضور و غیاب" };

const AUDIT_ACTION_LABELS: Record<string, string> = {
  SESSION_STARTED: "شروع جلسه",
  SESSION_ENDED_MANUAL: "پایان دستی جلسه",
  SESSION_ENDED_AUTOMATIC: "پایان خودکار جلسه",
  QR_ROTATED: "تولید QR جدید",
  RECORD_CHANGED: "تغییر وضعیت هنرجو",
  RECORD_CREATED_BY_QR: "ثبت حضور با QR",
  SETTINGS_CHANGED: "تغییر تنظیمات",
};

export default async function AdminAttendanceSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  await requireAdmin();
  const { sessionId: rawSessionId } = await params;
  const sessionId = Number(rawSessionId);
  if (!Number.isInteger(sessionId) || sessionId <= 0) notFound();

  await sweepExpiredSessions();
  await ensureAttendanceSession(sessionId);

  const attendance = await db.attendanceSession.findUnique({
    where: { sessionId },
    include: {
      group: { select: { sessionMinutes: true } },
      session: { select: { id: true, title: true, sortOrder: true } },
      course: { select: { id: true, title: true } },
    },
  });
  if (!attendance) notFound();

  if (attendance.status !== "SCHEDULED") {
    await ensureAttendanceRecords(attendance.id);
  }

  const [records, enrollments, defaultDuration, auditLogs] = await Promise.all([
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
      select: { student: { select: { id: true, fullName: true } } },
    }),
    attendance.group?.sessionMinutes ?? getDefaultDurationMinutes(),
    db.attendanceAuditLog.findMany({
      where: { attendanceSessionId: attendance.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  const recordByStudent = new Map(records.map((record) => [record.studentId, record]));
  const roster = enrollments
    .map(({ student }) => {
      const record = recordByStudent.get(student.id);
      return {
        id: student.id,
        fullName: student.fullName,
        status: record?.status ?? "UNRECORDED",
        source: record?.source ?? null,
        recordedAtISO: record?.recordedAt ? record.recordedAt.toISOString() : null,
      };
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "fa"));

  const counts = countAttendanceStatuses(records);
  const effectiveDuration = attendance.durationMinutes ?? defaultDuration;
  const isActive = attendance.status === "ACTIVE";
  const locked = attendance.status === "SCHEDULED";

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
    <div className="admin-page admin-attendance">
      <header className="admin-heading space-y-2">
        <Link
          href={
            attendance.groupId
              ? `/admin/attendance/course/${attendance.courseId}/group/${attendance.groupId}`
              : `/admin/attendance/course/${attendance.courseId}`
          }
          className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
        >
          <ArrowRight className="size-3.5" />
          {attendance.groupId ? "بازگشت به جلسات گروه" : "بازگشت به گروه‌های دوره"}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1>
            <CalendarCheck aria-hidden="true" />
            جلسه {faNumber(attendance.session.sortOrder + 1)} — {attendance.session.title}
          </h1>
          <AttendanceSessionStatusBadge status={attendance.status} />
        </div>
        <p className="text-sm text-muted-foreground">دوره {attendance.course.title}</p>
        <p className="text-xs text-slate-400">
          {attendance.startedAt
            ? `شروع: ${formatJalaliDateTime(attendance.startedAt)}`
            : "این جلسه هنوز شروع نشده است."}
          {attendance.endedAt
            ? ` — پایان: ${formatJalaliDateTime(attendance.endedAt)}${
                attendance.endMode
                  ? ` (${ATTENDANCE_END_MODE_LABELS[attendance.endMode] ?? attendance.endMode})`
                  : ""
              }`
            : ""}
        </p>
      </header>

      <SessionControls
        sessionId={sessionId}
        status={attendance.status}
        effectiveDuration={effectiveDuration}
        expiresAtISO={attendance.expiresAt ? attendance.expiresAt.toISOString() : null}
        isAdmin
      />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {(["PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"] as const).map((status) => (
          <div key={status} data-status={status} className="admin-tally">
            <p className="text-xs font-semibold text-slate-500">
              {ATTENDANCE_STATUS_LABELS[status]}
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
              {faNumber(counts[status])}
            </p>
          </div>
        ))}
      </section>

      <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <UserCheck className="size-5 text-violet-500" />
              وضعیت هنرجویان
            </h2>
            <Button asChild variant="outline" size="sm" className="ms-auto">
              <Link href={`/api/attendance/export?sessionId=${sessionId}`} prefetch={false}>
                <Download />
                خروجی Excel
              </Link>
            </Button>
          </div>

          <AttendanceRoster
            sessionId={sessionId}
            students={roster}
            locked={locked}
            lockedReason="ابتدا جلسه را شروع کنید؛ ثبت وضعیت پیش از شروع جلسه ممکن نیست."
          />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <History className="size-4 text-violet-500" />
                تاریخچه تغییرات این جلسه
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {auditLogs.length === 0 ? (
                <p className="px-5 py-6 text-center text-xs text-slate-400">
                  هنوز تغییری برای این جلسه ثبت نشده است.
                </p>
              ) : (
                <ul className="divide-y divide-border/70">
                  {auditLogs.map((log) => (
                    <li key={log.id} className="flex flex-wrap items-start gap-2 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-700">
                          {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                          {log.studentName ? ` — ${log.studentName}` : ""}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {log.actorName} ({log.actorRole}) — {formatJalaliDateTime(log.createdAt)}
                        </p>
                        {log.details ? (
                          <p className="mt-0.5 text-[11px] text-slate-400">{log.details}</p>
                        ) : null}
                      </div>
                      {log.previousStatus || log.newStatus ? (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {ATTENDANCE_STATUS_LABELS[log.previousStatus ?? ""] ?? "—"} ←{" "}
                          {ATTENDANCE_STATUS_LABELS[log.newStatus ?? ""] ?? log.newStatus ?? "—"}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          {qr ? (
            <QrPanel svg={qr.svg} expiresAtISO={qr.expiresAtISO} scanUrl={qr.scanUrl} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">QR جلسه</CardTitle>
              </CardHeader>
              <CardContent className="text-xs leading-relaxed text-slate-500">
                {attendance.status === "SCHEDULED"
                  ? "پس از شروع جلسه، QR اختصاصی فعال می‌شود."
                  : "این جلسه پایان یافته و QR آن باطل شده است."}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">دسترسی ادمین</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-[11px] leading-relaxed text-slate-500">
              <p>ادمین می‌تواند وضعیت جلسات پایان‌یافته را نیز اصلاح کند.</p>
              <p>هر تغییر با نام کاربر، مقدار قبلی و جدید در Audit Log ثبت می‌شود.</p>
              <p>وضعیت‌های «ثبت‌نشده» بدون دخالت انسانی تغییر نمی‌کنند.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
