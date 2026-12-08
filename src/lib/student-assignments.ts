/**
 * آپدیت ۲۰ — صفحه‌بندی سمت سرور «تکالیف من» (پنل هنرجو)
 *
 * - هر صفحه فقط ۱۰ تکلیف با `skip/take` می‌خواند و همه فیلترها (وضعیت) سمت
 *   سرور ترجمه می‌شوند تا صفحه‌بندی درست بماند.
 * - آمار بالای صفحه مستقل از صفحه جاری با یک `count` و یک `groupBy` خوانده
 *   می‌شود؛ هیچ فهرست کاملی بارگذاری نمی‌شود.
 * - پاسخ/نمره/نسخه‌ها فقط برای تکالیف همین صفحه و فقط فیلدهای لازم `select`
 *   می‌شوند (بدون N+1).
 * - دامنه دسترسی همان `STUDENT_ASSIGNMENT_WHERE` است؛ هنرجو فقط تکالیف دوره‌های
 *   خودش را می‌بیند و مقادیر آدرس نمی‌توانند این محدوده را تغییر دهند.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { STUDENT_ASSIGNMENT_WHERE } from "@/lib/assignments";
import { clampServerPage, serverTotalPages } from "@/lib/pagination";

/** تعداد تکلیف در هر صفحه — طبق نیاز آپدیت ۲۰ */
export const STUDENT_ASSIGNMENT_PAGE_SIZE = 10;

export type StudentAssignmentStatus = "all" | "open" | "submitted" | "revision" | "evaluated";

const STATUS_VALUES: StudentAssignmentStatus[] = [
  "all",
  "open",
  "submitted",
  "revision",
  "evaluated",
];

export const STUDENT_ASSIGNMENT_STATUS_LABELS: Record<StudentAssignmentStatus, string> = {
  all: "همه تکالیف",
  open: "تکالیف باز",
  submitted: "ارسال‌شده",
  revision: "نیازمند اصلاح",
  evaluated: "ارزیابی‌شده",
};

/** وضعیت معتبر از پارامتر آدرس — هر مقدار نامعتبر «همه» می‌شود */
export function parseStudentAssignmentStatus(
  value: string | string[] | undefined
): StudentAssignmentStatus {
  const raw = Array.isArray(value) ? value[0] : value;
  return STATUS_VALUES.includes(raw as StudentAssignmentStatus)
    ? (raw as StudentAssignmentStatus)
    : "all";
}

/** ترجمه فیلتر وضعیت به شرط Prisma (در سطح دیتابیس، نه در حافظه) */
function studentStatusWhere(
  studentId: number,
  status: StudentAssignmentStatus
): Prisma.AssignmentWhereInput {
  switch (status) {
    case "open":
      return { submissions: { none: { studentId } } };
    case "submitted":
      return { submissions: { some: { studentId, status: "SUBMITTED" } } };
    case "revision":
      return { submissions: { some: { studentId, status: "NEEDS_REVISION" } } };
    case "evaluated":
      return { submissions: { some: { studentId, status: "EVALUATED" } } };
    default:
      return {};
  }
}

export interface StudentAssignmentRow {
  id: number;
  title: string;
  dueAt: Date;
  publishedAt: Date;
  maxScore: number;
  isActive: boolean;
  isArchived: boolean;
  course: { id: number; title: string };
  submission: {
    status: string;
    lastSubmittedAt: Date;
    score: { score: number; maxScore: number } | null;
    versions: { versionNo: number; isLate: boolean }[];
  } | null;
}

export interface StudentAssignmentStats {
  open: number;
  submitted: number;
  revision: number;
  evaluated: number;
}

export interface StudentAssignmentPageResult {
  items: StudentAssignmentRow[];
  page: number;
  total: number;
  totalPages: number;
  stats: StudentAssignmentStats;
}

/** خواندن یک صفحه از تکالیف هنرجو + آمار مستقل از صفحه */
export async function loadStudentAssignmentsPage(input: {
  studentId: number;
  status: StudentAssignmentStatus;
  page: number;
}): Promise<StudentAssignmentPageResult> {
  const base = STUDENT_ASSIGNMENT_WHERE(input.studentId);
  const statusWhere = studentStatusWhere(input.studentId, input.status);
  const where: Prisma.AssignmentWhereInput =
    input.status === "all" ? base : { AND: [base, statusWhere] };

  // شمارش صفحه، شمارش «بدون پاسخ» و آمار وضعیت‌ها به صفحه جاری وابسته نیستند
  const [total, openCount, grouped] = await Promise.all([
    db.assignment.count({ where }),
    db.assignment.count({
      where: { AND: [base, { submissions: { none: { studentId: input.studentId } } }] },
    }),
    db.submission.groupBy({
      by: ["status"],
      where: { studentId: input.studentId, assignment: base },
      _count: { _all: true },
    }),
  ]);

  const totalPages = serverTotalPages(total, STUDENT_ASSIGNMENT_PAGE_SIZE);
  const page = clampServerPage(input.page, totalPages);

  const rows = await db.assignment.findMany({
    where,
    // ترتیب پایدار: مهلت نزدیک‌تر اول و در تساوی `id`
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    skip: (page - 1) * STUDENT_ASSIGNMENT_PAGE_SIZE,
    take: STUDENT_ASSIGNMENT_PAGE_SIZE,
    select: {
      id: true,
      title: true,
      dueAt: true,
      publishedAt: true,
      maxScore: true,
      isActive: true,
      isArchived: true,
      course: { select: { id: true, title: true } },
      submissions: {
        where: { studentId: input.studentId },
        take: 1,
        select: {
          status: true,
          lastSubmittedAt: true,
          score: { select: { score: true, maxScore: true } },
          versions: {
            orderBy: { versionNo: "desc" },
            take: 1,
            select: { versionNo: true, isLate: true },
          },
        },
      },
    },
  });

  let submitted = 0;
  let revision = 0;
  let evaluated = 0;
  for (const row of grouped) {
    if (row.status === "SUBMITTED") submitted = row._count._all;
    else if (row.status === "NEEDS_REVISION") revision = row._count._all;
    else if (row.status === "EVALUATED") evaluated = row._count._all;
  }

  return {
    items: rows.map((assignment) => ({
      id: assignment.id,
      title: assignment.title,
      dueAt: assignment.dueAt,
      publishedAt: assignment.publishedAt,
      maxScore: assignment.maxScore,
      isActive: assignment.isActive,
      isArchived: assignment.isArchived,
      course: assignment.course,
      submission: assignment.submissions[0]
        ? {
            status: assignment.submissions[0].status,
            lastSubmittedAt: assignment.submissions[0].lastSubmittedAt,
            score: assignment.submissions[0].score,
            versions: assignment.submissions[0].versions,
          }
        : null,
    })),
    page,
    total,
    totalPages,
    stats: { open: openCount, submitted, revision, evaluated },
  };
}
