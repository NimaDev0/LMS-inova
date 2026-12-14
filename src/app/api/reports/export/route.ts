import { requireUserApi } from "@/lib/guards";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";
import { getManagedCourseIds } from "@/lib/assignments";
import { getTeacherGroupPairs } from "@/lib/course-groups";
import { buildReport } from "@/lib/reports";
import { buildXlsx, type SheetRow } from "@/lib/excel";
import { formatMonthKeyFa } from "@/lib/validation";

export const runtime = "nodejs";

/**
 * خروجی Excel گزارش‌ها — محدوده دوره‌ها بر اساس نقش تعیین می‌شود
 * ادمین: همه دوره‌ها | مدرس: فقط دوره‌های تخصیص‌یافته
 */
export async function GET(request: Request) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای دریافت گزارش باید وارد حساب خود شوید.", 401);
  if (user.role !== "ADMIN" && user.role !== "TEACHER") {
    return jsonError("شما اجازه دریافت گزارش را ندارید.", 403);
  }

  const url = new URL(request.url);
  const courseIdRaw = url.searchParams.get("courseId");
  const courseId = courseIdRaw ? Number(courseIdRaw) : null;
  const groupIdRaw = url.searchParams.get("groupId");
  const groupId = groupIdRaw ? Number(groupIdRaw) : null;
  if (groupIdRaw && (!Number.isInteger(groupId) || (groupId ?? 0) <= 0)) {
    return jsonError("شناسه گروه نامعتبر است.", 400);
  }
  const monthRaw = url.searchParams.get("month");
  const monthKey = monthRaw && /^\d{4}-\d{2}$/.test(monthRaw) ? monthRaw : null;

  let allowedCourseIds = await getManagedCourseIds(user);
  let groupIds: number[] | null = null;

  if (user.role === "TEACHER") {
    // دامنه مدرس فقط گروه‌های تخصیص‌یافته؛ گروه خارج از دامنه = ۴۰۳
    const pairs = await getTeacherGroupPairs(user.id);
    allowedCourseIds = [...new Set(pairs.map((pair) => pair.courseId))];
    const allowedGroupIds = pairs.map((pair) => pair.groupId);
    if (groupId !== null && !allowedGroupIds.includes(groupId)) {
      return jsonError("شما به گزارش این گروه دسترسی ندارید.", 403);
    }
    groupIds = groupId !== null ? [groupId] : allowedGroupIds;
  } else if (groupId !== null) {
    const group = await db.courseGroup.findUnique({ where: { id: groupId }, select: { id: true } });
    if (!group) return jsonError("گروه موردنظر پیدا نشد.", 404);
    groupIds = [groupId];
  }

  // نام نمایشی گروه برای عنوان فایل Excel
  const groupCodes = new Map<number, { code: string; courseTitle: string }>();
  if (groupIds && groupIds.length > 0) {
    const rows = await db.courseGroup.findMany({
      where: { id: { in: groupIds } },
      select: { id: true, code: true, course: { select: { title: true } } },
    });
    for (const row of rows) {
      groupCodes.set(row.id, { code: row.code, courseTitle: row.course.title });
    }
  }

  if (courseId !== null && !allowedCourseIds.includes(courseId)) {
    return jsonError("شما به گزارش این دوره دسترسی ندارید.", 403);
  }

  const report = await buildReport({
    courseIds: allowedCourseIds,
    courseId,
    monthKey,
    groupIds,
  });

  const periodLabel = monthKey ? formatMonthKeyFa(monthKey) : "کل دوره";

  // آپدیت ۲۶ — نام گروه در عنوان فایل و ستون «دوره - گروه»
  const groupLabel = groupId !== null
    ? (() => {
        const group = groupCodes.get(groupId);
        return group ? `${group.courseTitle} - ${group.code}` : null;
      })()
    : null;

  const studentRows: SheetRow[] = [
    ["هنرجو", "دوره - گروه", "ارسال‌شده", "تکلیف موفق", "در انتظار", "نیازمند اصلاح", "مجموع امتیاز", "میانگین درصد", "مقام"],
    ...report.students.map((row) => [
      row.studentName,
      row.groupCode ? `${row.courseTitle} - ${row.groupCode}` : row.courseTitle,
      row.submitted,
      row.successful,
      row.pending,
      row.revision,
      row.totalScore,
      row.averagePercent,
      row.rankTitle,
    ]),
  ];

  const courseRows: SheetRow[] = [
    ["دوره", "هنرجو", "تکلیف فعال", "ارسال", "ارزیابی‌شده", "در انتظار", "نیازمند اصلاح", "میانگین امتیاز"],
    ...report.courses.map((row) => [
      row.courseTitle,
      row.students,
      row.assignments,
      row.submissions,
      row.evaluated,
      row.pending,
      row.revision,
      row.averageScore,
    ]),
  ];

  const monthlyRows: SheetRow[] = [
    ["ماه", "تعداد ارسال", "تکلیف موفق", "مجموع امتیاز"],
    ...report.monthly.map((row) => [
      formatMonthKeyFa(row.monthKey),
      row.submissions,
      row.successful,
      row.totalScore,
    ]),
  ];

  const summaryRows: SheetRow[] = [
    ["شاخص", "مقدار"],
    ["دوره گزارش", periodLabel],
    ["تعداد هنرجوی دارای امتیاز", report.totals.students],
    ["تعداد تکلیف فعال", report.totals.assignments],
    ["تعداد ارسال", report.totals.submissions],
    ["ارزیابی‌شده", report.totals.evaluated],
    ["در انتظار ارزیابی", report.totals.pending],
    ["نیازمند اصلاح", report.totals.revision],
    ["مجموع تکلیف موفق", report.totals.successful],
    ["میانگین امتیاز", report.totals.averageScore],
  ];

  const sheets = [
    { name: "خلاصه", rows: summaryRows },
    { name: "هنرجویان", rows: studentRows },
    { name: "دوره‌ها", rows: courseRows },
    { name: "ماهانه", rows: monthlyRows },
  ];

  if (user.role === "ADMIN") {
    const teacherRows: SheetRow[] = [
      ["مدرس", "تعداد دوره", "تکلیف", "ارسال", "در انتظار ارزیابی"],
      ...report.teachers.map((row) => [
        row.teacherName,
        row.courses,
        row.assignments,
        row.submissions,
        row.pending,
      ]),
    ];
    sheets.push({ name: "مدرس‌ها", rows: teacherRows });
  }

  const buffer = buildXlsx(sheets);
  const stamp = new Date().toISOString().slice(0, 10);
  const fileSuffix = groupLabel ? `-${groupLabel.replace(/\s+/g, "_")}` : "";
  const fileName = `inova-report${fileSuffix}-${stamp}.xlsx`;
  const asciiFallback = `inova-report-${groupId ?? "all"}-${stamp}.xlsx`;

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(
        fileName
      )}`,
      "Cache-Control": "private, no-store",
      "Content-Length": String(buffer.length),
    },
  });
}
