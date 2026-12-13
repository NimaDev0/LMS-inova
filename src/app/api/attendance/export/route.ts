import type { Prisma } from "@prisma/client";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { getManagedCourseIds } from "@/lib/assignments";
import { getTeacherGroupPairs } from "@/lib/course-groups";
import { db } from "@/lib/db";
import { buildXlsx, type SheetRow } from "@/lib/excel";
import { ATTENDANCE_STATUS_LABELS, isAttendanceStatus } from "@/lib/validation";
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

function positiveInt(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * خروجی Excel گزارش حضور و غیاب
 * ادمین: همه دوره‌ها یا «دوره + گروه» انتخاب‌شده
 * مدرس: فقط گروه‌های تخصیص‌یافته؛ انتخاب گروه الزامی است
 * هنرجو: بدون دسترسی
 */
export async function GET(request: Request) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای دریافت گزارش باید وارد حساب خود شوید.", 401);
  if (user.role !== "ADMIN" && user.role !== "TEACHER") {
    return jsonError("شما اجازه دریافت گزارش حضور و غیاب را ندارید.", 403);
  }

  const url = new URL(request.url);

  const courseIdRaw = url.searchParams.get("courseId");
  const courseIdParsed = positiveInt(courseIdRaw);
  if (courseIdRaw !== null && courseIdRaw !== "" && courseIdParsed === null) {
    return jsonError("شناسه دوره نامعتبر است.", 400);
  }
  let courseId = courseIdParsed;

  const groupIdRaw = url.searchParams.get("groupId");
  const groupIdParsed = positiveInt(groupIdRaw);
  if (groupIdRaw !== null && groupIdRaw !== "" && groupIdParsed === null) {
    return jsonError("شناسه گروه نامعتبر است.", 400);
  }
  const groupId = groupIdParsed;

  let allowedCourseIds: number[];
  let scopedGroupIds: number[];
  let groupLabel: string | null = null;

  if (user.role === "TEACHER") {
    // دامنه مرکزی مدرس: فقط جفت‌های «دوره + گروه» تخصیص‌یافته
    const pairs = await getTeacherGroupPairs(user.id);
    allowedCourseIds = [...new Set(pairs.map((pair) => pair.courseId))];
    const allowedGroupIds = [...new Set(pairs.map((pair) => pair.groupId))];

    if (groupId === null) {
      return jsonError("برای دریافت گزارش، انتخاب گروه الزامی است.", 400);
    }
    if (!allowedGroupIds.includes(groupId)) {
      return jsonError("شما به گزارش این گروه دسترسی ندارید.", 403);
    }
    if (courseId !== null && !allowedCourseIds.includes(courseId)) {
      return jsonError("شما به گزارش این دوره دسترسی ندارید.", 403);
    }
    const pair = pairs.find((item) => item.groupId === groupId)!;
    if (courseId !== null && pair.courseId !== courseId) {
      return jsonError("این گروه به دوره انتخاب‌شده تعلق ندارد.", 400);
    }
    courseId = courseId ?? pair.courseId;
    scopedGroupIds = [groupId];
    groupLabel = `${pair.courseTitle} - ${pair.code}`;
  } else {
    allowedCourseIds = await getManagedCourseIds(user);

    if (groupId !== null) {
      const group = await db.courseGroup.findUnique({
        where: { id: groupId },
        select: { id: true, courseId: true, code: true, course: { select: { title: true } } },
      });
      if (!group) return jsonError("گروه موردنظر پیدا نشد.", 404);
      if (courseId !== null && group.courseId !== courseId) {
        return jsonError("این گروه به دوره انتخاب‌شده تعلق ندارد.", 400);
      }
      courseId = courseId ?? group.courseId;
      scopedGroupIds = [group.id];
      groupLabel = `${group.course.title} - ${group.code}`;
    } else {
      // بدون انتخاب گروه: همه گروه‌های دوره(ها) — رفتار قبلی، اما از گروه ادمین
      const groups = await db.courseGroup.findMany({
        where: { courseId: { in: allowedCourseIds } },
        select: { id: true },
      });
      scopedGroupIds = groups.map((group) => group.id);
    }
  }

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
    // دامنه گروهی همیشه اعمال می‌شود؛ رکوردهای بدون گروه در محدوده نمی‌آیند
    groupId: { in: scopedGroupIds },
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
      group: { select: { code: true } },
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
      "دوره - گروه",
      "شماره جلسه",
      "عنوان جلسه",
      "تاریخ جلسه",
      "وضعیت حضور",
      "زمان ثبت حضور",
      "منبع ثبت",
    ],
    ...records.map((record) => [
      record.student.fullName,
      record.group?.code
        ? `${record.course.title} - ${record.group.code}`
        : record.course.title,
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
    ["دوره - گروه", groupLabel ?? "همه گروه‌های در دسترس"],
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
  const groupSuffix = groupLabel ? `-${groupLabel}` : "";
  const displayName = `حضور-غیاب${groupSuffix}-${stamp}`.replace(/[\\/:*?"<>|]+/g, "-");
  const asciiFallback = `inova-attendance${groupId ? `-group-${groupId}` : ""}-${stamp}.xlsx`;

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(
        `${displayName}.xlsx`
      )}`,
      "Cache-Control": "private, no-store",
      "Content-Length": String(buffer.length),
    },
  });
}
