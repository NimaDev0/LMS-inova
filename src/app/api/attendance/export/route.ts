import type { Prisma } from "@prisma/client";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { getManagedCourseIds } from "@/lib/assignments";
import { db } from "@/lib/db";
import { buildXlsx, type SheetRow } from "@/lib/excel";
import {
  ATTENDANCE_STATUS_LABELS,
  ATTENDANCE_STATUSES,
  isAttendanceStatus,
} from "@/lib/validation";
import { formatJalaliDate, formatJalaliDateTime } from "@/lib/utils";

export const runtime = "nodejs";

const SOURCE_LABELS: Record<string, string> = {
  MANUAL: "ثبت دستی مدرس",
  QR: "اسکن QR توسط هنرجو",
  ADMIN: "اصلاح توسط ادمین",
};

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * خروجی Excel گزارش حضور و غیاب
 * ادمین: همه دوره‌ها | مدرس: فقط دوره‌های اختصاص‌یافته | هنرجو: بدون دسترسی
 * هیچ درصد یا امتیاز حضوری محاسبه نمی‌شود؛ فقط وضعیت‌ها و زمان ثبت.
 */
export async function GET(request: Request) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای دریافت گزارش باید وارد حساب خود شوید.", 401);
  if (user.role !== "ADMIN" && user.role !== "TEACHER") {
    return jsonError("شما اجازه دریافت گزارش حضور و غیاب را ندارید.", 403);
  }

  const url = new URL(request.url);
  const allowedCourseIds = await getManagedCourseIds(user);

  const courseIdRaw = Number(url.searchParams.get("courseId"));
  const courseId =
    Number.isInteger(courseIdRaw) && courseIdRaw > 0 ? courseIdRaw : null;
  if (courseId !== null && !allowedCourseIds.includes(courseId)) {
    return jsonError("شما به گزارش این دوره دسترسی ندارید.", 403);
  }

  const sessionIdRaw = Number(url.searchParams.get("sessionId"));
  const sessionId =
    Number.isInteger(sessionIdRaw) && sessionIdRaw > 0 ? sessionIdRaw : null;

  const studentIdRaw = Number(url.searchParams.get("studentId"));
  const studentId =
    Number.isInteger(studentIdRaw) && studentIdRaw > 0 ? studentIdRaw : null;

  const statusRaw = (url.searchParams.get("status") ?? "").trim();
  const status = isAttendanceStatus(statusRaw) ? statusRaw : null;

  const from = parseDate(url.searchParams.get("from"));
  const toRaw = parseDate(url.searchParams.get("to"));
  const to = toRaw ? new Date(toRaw.getTime() + 24 * 60 * 60 * 1000) : null;

  const where: Prisma.AttendanceRecordWhereInput = {
    ...(status ? { status } : {}),
    ...(studentId ? { studentId } : {}),
    attendanceSession: {
      courseId: courseId ?? { in: allowedCourseIds },
      ...(sessionId ? { sessionId } : {}),
      ...(from || to
        ? {
            startedAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lt: to } : {}),
            },
          }
        : {}),
    },
  };

  const records = await db.attendanceRecord.findMany({
    where,
    orderBy: [{ attendanceSession: { startedAt: "desc" } }, { student: { fullName: "asc" } }],
    take: 20000,
    select: {
      status: true,
      source: true,
      recordedAt: true,
      student: { select: { fullName: true } },
      course: { select: { title: true } },
      attendanceSession: {
        select: {
          startedAt: true,
          session: { select: { title: true, sortOrder: true } },
        },
      },
    },
  });

  const rows: SheetRow[] = [
    [
      "نام و نام خانوادگی هنرجو",
      "دوره",
      "شماره جلسه",
      "عنوان جلسه",
      "تاریخ جلسه",
      "وضعیت حضور",
      "زمان ثبت حضور",
      "منبع ثبت",
    ],
    ...records.map((record) => [
      record.student.fullName,
      record.course.title,
      record.attendanceSession.session.sortOrder + 1,
      record.attendanceSession.session.title,
      record.attendanceSession.startedAt
        ? formatJalaliDate(record.attendanceSession.startedAt)
        : "—",
      ATTENDANCE_STATUS_LABELS[record.status] ?? record.status,
      record.recordedAt ? formatJalaliDateTime(record.recordedAt) : "—",
      record.source ? SOURCE_LABELS[record.source] ?? record.source : "—",
    ]),
  ];

  const counts = {
    PRESENT: 0,
    ABSENT: 0,
    LATE: 0,
    EXCUSED: 0,
    UNRECORDED: 0,
  } as Record<string, number>;
  for (const record of records) {
    if (record.status in counts) counts[record.status] += 1;
  }

  const summaryRows: SheetRow[] = [
    ["شاخص", "مقدار"],
    ["تعداد ردیف گزارش", records.length],
    ["حاضر", counts.PRESENT],
    ["غایب", counts.ABSENT],
    ["تأخیر", counts.LATE],
    ["غیبت موجه", counts.EXCUSED],
    ["ثبت‌نشده", counts.UNRECORDED],
  ];

  const buffer = buildXlsx([
    { name: "گزارش حضور", rows },
    { name: "خلاصه", rows: summaryRows },
  ]);

  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `inova-attendance-${stamp}.xlsx`;

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(
        fileName
      )}`,
      "Cache-Control": "private, no-store",
      "Content-Length": String(buffer.length),
    },
  });
}
