/**
 * گزارش‌های آموزشی — داده مشترک برای نمایش صفحه و خروجی Excel
 * محدوده دوره‌ها از بیرون تعیین می‌شود (ادمین: همه، مدرس: فقط دوره‌های خودش)
 *
 * آپدیت ۱۸ — بازنویسی کوئری‌ها برای Performance:
 *  - فهرست «عملکرد هنرجویان» دیگر یک‌جا خوانده نمی‌شود؛ سمت سرور و دیتابیس با
 *    `count` + `skip/take` صفحه‌بندی می‌شود (۱۰ هنرجو در هر صفحه).
 *  - آمارهای سراسری (دوره‌ها، مدرس‌ها، ماهانه، کارت‌های بالا) با چند کوئری
 *    تجمیعی/باریک محاسبه می‌شوند، نه با پیمایش مکرر آرایه‌های حجیم (حذف
 *    محاسبات تکراری و O(n²) قبلی).
 *  - فقط ستون‌های موردنیاز با `select` خوانده می‌شود و هیچ include سنگینی
 *    (پاسخ، نسخه، فایل، ارزیابی) در گزارش بارگذاری نمی‌شود.
 *  - خروجی Excel همان داده کامل قبلی را می‌گیرد (بدون تغییر قابلیت).
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { monthKeyOf } from "@/lib/validation";
import { getPassPercent, getRanks, rankForScore, type RankInfo } from "@/lib/gamification";
import { clampServerPage, serverTotalPages } from "@/lib/pagination";

/** حداکثر هنرجو در هر صفحه گزارش — طبق نیاز آپدیت ۱۸ */
export const REPORT_STUDENT_PAGE_SIZE = 10;

export interface ReportFilters {
  courseIds: number[];
  courseId?: number | null;
  monthKey?: string | null;
  /** دامنه گروه — برای مدرس اجباری، برای ادمین اختیاری */
  groupIds?: number[] | null;
}

export interface ReportStudentRow {
  studentId: number;
  studentName: string;
  courseTitle: string;
  /** آپدیت ۲۶ — کد گروه ثبت‌نام همان دوره برای نمایش «دوره - گروه» */
  groupCode: string | null;
  submitted: number;
  successful: number;
  pending: number;
  revision: number;
  totalScore: number;
  averagePercent: number;
  rankTitle: string;
}

export interface ReportCourseRow {
  courseId: number;
  courseTitle: string;
  students: number;
  assignments: number;
  submissions: number;
  evaluated: number;
  pending: number;
  revision: number;
  averageScore: number;
}

export interface ReportMonthlyRow {
  monthKey: string;
  submissions: number;
  successful: number;
  totalScore: number;
}

export interface ReportTeacherRow {
  teacherName: string;
  courses: number;
  assignments: number;
  submissions: number;
  pending: number;
}

export interface ReportTotals {
  students: number;
  assignments: number;
  submissions: number;
  pending: number;
  revision: number;
  evaluated: number;
  averageScore: number;
  successful: number;
}

export interface ReportOverview {
  filters: { courseId: number | null; monthKey: string | null };
  courses: ReportCourseRow[];
  monthly: ReportMonthlyRow[];
  teachers: ReportTeacherRow[];
  totals: ReportTotals;
}

export interface ReportData extends ReportOverview {
  students: ReportStudentRow[];
}

export interface ReportStudentPage {
  items: ReportStudentRow[];
  total: number;
  totalPages: number;
  page: number;
  pageSize: number;
}

function scopedCourseIds(filters: ReportFilters): number[] {
  return filters.courseId != null
    ? filters.courseIds.filter((id) => id === filters.courseId)
    : filters.courseIds;
}

function monthRange(monthKey: string): { gte: Date; lt: Date } | null {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return null;
  return { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

// ---------- آمار سراسری (بدون فهرست هنرجویان) ----------

/**
 * کوئری‌های تجمیعی گزارش: کارت‌های بالا، عملکرد دوره‌ها، مدرس‌ها و ماهانه.
 * هیچ ردیف پاسخ/نسخه/فایلی خوانده نمی‌شود.
 */
export async function buildReportOverview(filters: ReportFilters): Promise<ReportOverview> {
  const ids = scopedCourseIds(filters);
  const monthKey = filters.monthKey ?? null;
  const range = monthKey ? monthRange(monthKey) : null;
  const monthWhere: Prisma.SubmissionWhereInput = range
    ? { firstSubmittedAt: { gte: range.gte, lt: range.lt } }
    : {};

  const groupIds = filters.groupIds && filters.groupIds.length > 0 ? filters.groupIds : null;
  const scoreWhere: Prisma.StudentScoreWhereInput = {
    courseId: { in: ids },
    isActive: true,
    ...(monthKey ? { monthKey } : {}),
    ...(groupIds ? { groupId: { in: groupIds } } : {}),
  };
  const submissionWhere: Prisma.SubmissionWhereInput = {
    assignment: {
      courseId: { in: ids },
      isArchived: false,
      ...(groupIds ? { groupId: { in: groupIds } } : {}),
    },
    ...monthWhere,
  };
  const assignmentWhere: Prisma.AssignmentWhereInput = {
    courseId: { in: ids },
    isArchived: false,
    ...(groupIds ? { groupId: { in: groupIds } } : {}),
  };

  const [
    courses,
    assignmentGroups,
    assignmentRows,
    submissionGroups,
    submissionMonths,
    scores,
    teacherCourses,
    passPercent,
    ranks,
    enrolledPairs,
  ] = await Promise.all([
    db.course.findMany({
      where: { id: { in: ids } },
      orderBy: { title: "asc" },
      select: { id: true, title: true, _count: { select: { enrollments: true } } },
    }),
    db.assignment.groupBy({
      by: ["courseId"],
      where: assignmentWhere,
      _count: { _all: true },
    }),
    db.assignment.findMany({
      where: assignmentWhere,
      select: { id: true, courseId: true },
    }),
    db.submission.groupBy({
      by: ["assignmentId", "status"],
      where: submissionWhere,
      _count: { _all: true },
    }),
    db.submission.findMany({ where: submissionWhere, select: { firstSubmittedAt: true } }),
    db.studentScore.findMany({
      where: scoreWhere,
      select: { studentId: true, courseId: true, score: true, maxScore: true, monthKey: true },
    }),
    db.teacherCourse.findMany({
      where: { courseId: { in: ids }, ...(groupIds ? { groupId: { in: groupIds } } : {}) },
      select: { courseId: true, teacher: { select: { fullName: true } } },
    }),
    getPassPercent(),
    getRanks(),
    db.courseEnrollment.count({
      where: { courseId: { in: ids }, ...(groupIds ? { groupId: { in: groupIds } } : {}) },
    }),
  ]);

  const courseTitleById = new Map(courses.map((course) => [course.id, course.title]));
  const courseIdByAssignment = new Map(assignmentRows.map((row) => [row.id, row.courseId]));

  const assignmentsByCourse = new Map<number, number>();
  for (const row of assignmentGroups) {
    assignmentsByCourse.set(row.courseId, row._count._all);
  }

  interface SubmissionAgg {
    submissions: number;
    evaluated: number;
    pending: number;
    revision: number;
  }
  const emptyAgg = (): SubmissionAgg => ({ submissions: 0, evaluated: 0, pending: 0, revision: 0 });
  const submissionsByCourse = new Map<number, SubmissionAgg>();
  const submissionTotals = emptyAgg();

  for (const row of submissionGroups) {
    const courseId = courseIdByAssignment.get(row.assignmentId);
    if (courseId === undefined || !courseTitleById.has(courseId)) continue;
    const agg = submissionsByCourse.get(courseId) ?? emptyAgg();
    const count = row._count._all;
    agg.submissions += count;
    submissionTotals.submissions += count;
    if (row.status === "EVALUATED") {
      agg.evaluated += count;
      submissionTotals.evaluated += count;
    } else if (row.status === "SUBMITTED") {
      agg.pending += count;
      submissionTotals.pending += count;
    } else if (row.status === "NEEDS_REVISION") {
      agg.revision += count;
      submissionTotals.revision += count;
    }
    submissionsByCourse.set(courseId, agg);
  }

  // ماهانه: شمارش ارسال‌ها بر پایه تاریخ اولین ارسال (همان منطق قبلی)
  const monthlyMap = new Map<string, ReportMonthlyRow>();
  const ensureMonth = (key: string) => {
    let row = monthlyMap.get(key);
    if (!row) {
      row = { monthKey: key, submissions: 0, successful: 0, totalScore: 0 };
      monthlyMap.set(key, row);
    }
    return row;
  };
  for (const submission of submissionMonths) {
    ensureMonth(monthKeyOf(submission.firstSubmittedAt)).submissions += 1;
  }

  // امتیازها: یک پیمایش برای مجموع تصاعدی، میانگین دوره، موفقیت ماهانه و مقام
  const scoresByCourse = new Map<number, { sum: number; count: number }>();
  let scoreSum = 0;
  let successfulScores = 0;
  for (const score of scores) {
    const pass = score.maxScore > 0 && score.score >= (score.maxScore * passPercent) / 100;
    scoreSum += score.score;
    if (pass) successfulScores += 1;

    const entry = scoresByCourse.get(score.courseId) ?? { sum: 0, count: 0 };
    entry.sum += score.score;
    entry.count += 1;
    scoresByCourse.set(score.courseId, entry);

    const month = ensureMonth(score.monthKey);
    month.totalScore += score.score;
    if (pass) month.successful += 1;
  }

  const monthly = Array.from(monthlyMap.values())
    .map((row) => ({ ...row, totalScore: round1(row.totalScore) }))
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey));

  const courseRows: ReportCourseRow[] = courses.map((course) => {
    const agg = submissionsByCourse.get(course.id) ?? emptyAgg();
    const scoreAgg = scoresByCourse.get(course.id);
    return {
      courseId: course.id,
      courseTitle: course.title,
      students: course._count.enrollments,
      assignments: assignmentsByCourse.get(course.id) ?? 0,
      submissions: agg.submissions,
      evaluated: agg.evaluated,
      pending: agg.pending,
      revision: agg.revision,
      averageScore: scoreAgg && scoreAgg.count > 0 ? round1(scoreAgg.sum / scoreAgg.count) : 0,
    };
  });

  const teacherMap = new Map<string, ReportTeacherRow>();
  for (const row of teacherCourses) {
    const name = row.teacher.fullName;
    const entry =
      teacherMap.get(name) ??
      ({ teacherName: name, courses: 0, assignments: 0, submissions: 0, pending: 0 } as ReportTeacherRow);
    entry.courses += 1;
    entry.assignments += assignmentsByCourse.get(row.courseId) ?? 0;
    const agg = submissionsByCourse.get(row.courseId);
    if (agg) {
      entry.submissions += agg.submissions;
      entry.pending += agg.pending;
    }
    teacherMap.set(name, entry);
  }
  const teachers = Array.from(teacherMap.values()).sort((a, b) => b.submissions - a.submissions);

  return {
    filters: { courseId: filters.courseId ?? null, monthKey },
    courses: courseRows,
    monthly,
    teachers,
    totals: {
      students: enrolledPairs,
      assignments: assignmentRows.length,
      submissions: submissionTotals.submissions,
      pending: submissionTotals.pending,
      revision: submissionTotals.revision,
      evaluated: submissionTotals.evaluated,
      averageScore: scores.length > 0 ? round1(scoreSum / scores.length) : 0,
      successful: successfulScores,
    },
  };
}

// ---------- فهرست هنرجویان (صفحه‌بندی سمت سرور) ----------

interface StudentPair {
  studentId: number;
  courseId: number;
  studentName: string;
  groupCode: string | null;
}

/**
 * محاسبه ردیف‌های عملکرد برای همان هنرجویان یک صفحه.
 * دو کوئری باریک برای امتیاز و پاسخ‌ها (فقط برای شناسه‌های همین صفحه) اجرا
 * می‌شود؛ هیچ داده هنرجوی خارج از صفحه خوانده نمی‌شود.
 */
async function loadStudentRows(input: {
  pairs: StudentPair[];
  courseIds: number[];
  monthKey: string | null;
  passPercent: number;
  ranks: RankInfo[];
  courseTitleById: Map<number, string>;
}): Promise<ReportStudentRow[]> {
  if (input.pairs.length === 0) return [];

  const studentIds = [...new Set(input.pairs.map((pair) => pair.studentId))];
  const range = input.monthKey ? monthRange(input.monthKey) : null;
  const monthWhere: Prisma.SubmissionWhereInput = range
    ? { firstSubmittedAt: { gte: range.gte, lt: range.lt } }
    : {};

  const [scores, submissions] = await Promise.all([
    db.studentScore.findMany({
      where: {
        studentId: { in: studentIds },
        courseId: { in: input.courseIds },
        isActive: true,
        ...(input.monthKey ? { monthKey: input.monthKey } : {}),
      },
      select: { studentId: true, courseId: true, score: true, maxScore: true },
    }),
    db.submission.findMany({
      where: {
        studentId: { in: studentIds },
        assignment: { courseId: { in: input.courseIds }, isArchived: false },
        ...monthWhere,
      },
      select: { studentId: true, status: true, assignment: { select: { courseId: true } } },
    }),
  ]);

  const key = (studentId: number, courseId: number) => `${studentId}:${courseId}`;

  const scoreByPair = new Map<
    string,
    { sum: number; successful: number; percentSum: number; percentCount: number }
  >();
  const totalByStudent = new Map<number, number>();

  for (const score of scores) {
    totalByStudent.set(score.studentId, (totalByStudent.get(score.studentId) ?? 0) + score.score);

    const pairKey = key(score.studentId, score.courseId);
    const entry = scoreByPair.get(pairKey) ?? {
      sum: 0,
      successful: 0,
      percentSum: 0,
      percentCount: 0,
    };
    entry.sum += score.score;
    if (score.maxScore > 0) {
      entry.percentSum += (score.score / score.maxScore) * 100;
      entry.percentCount += 1;
      if (score.score >= (score.maxScore * input.passPercent) / 100) entry.successful += 1;
    }
    scoreByPair.set(pairKey, entry);
  }

  const submissionByPair = new Map<string, { submitted: number; pending: number; revision: number }>();
  for (const submission of submissions) {
    const pairKey = key(submission.studentId, submission.assignment.courseId);
    const entry = submissionByPair.get(pairKey) ?? { submitted: 0, pending: 0, revision: 0 };
    entry.submitted += 1;
    if (submission.status === "SUBMITTED") entry.pending += 1;
    if (submission.status === "NEEDS_REVISION") entry.revision += 1;
    submissionByPair.set(pairKey, entry);
  }

  return input.pairs.map((pair) => {
    const pairKey = key(pair.studentId, pair.courseId);
    const score = scoreByPair.get(pairKey);
    const submission = submissionByPair.get(pairKey);
    const total = totalByStudent.get(pair.studentId) ?? 0;
    return {
      studentId: pair.studentId,
      studentName: pair.studentName,
      courseTitle: input.courseTitleById.get(pair.courseId) ?? "—",
      groupCode: pair.groupCode,
      submitted: submission?.submitted ?? 0,
      successful: score?.successful ?? 0,
      pending: submission?.pending ?? 0,
      revision: submission?.revision ?? 0,
      totalScore: round1(score?.sum ?? 0),
      averagePercent:
        score && score.percentCount > 0 ? round1(score.percentSum / score.percentCount) : 0,
      rankTitle: rankForScore(input.ranks, total)?.title ?? "—",
    };
  });
}

async function courseTitleMap(courseIds: number[]): Promise<Map<number, string>> {
  const rows = await db.course.findMany({
    where: { id: { in: courseIds } },
    select: { id: true, title: true },
  });
  return new Map(rows.map((row) => [row.id, row.title]));
}

function pairWhere(input: {
  courseIds: number[];
  groupIds?: number[] | null;
  q?: string;
}): Prisma.CourseEnrollmentWhereInput {
  const q = input.q?.trim();
  return {
    courseId: { in: input.courseIds },
    ...(input.groupIds && input.groupIds.length > 0
      ? { groupId: { in: input.groupIds } }
      : {}),
    ...(q ? { student: { fullName: { contains: q } } } : {}),
  };
}

const PAIR_SELECT = {
  studentId: true,
  courseId: true,
  student: { select: { fullName: true } },
  group: { select: { code: true } },
} as const;

function toPairs(
  rows: {
    studentId: number;
    courseId: number;
    student: { fullName: string };
    group: { code: string } | null;
  }[]
): StudentPair[] {
  return rows.map((row) => ({
    studentId: row.studentId,
    courseId: row.courseId,
    studentName: row.student.fullName,
    groupCode: row.group?.code ?? null,
  }));
}

/** یک صفحه از عملکرد هنرجویان — ۱۰ ردیف، کاملاً سمت سرور و دیتابیس */
export async function listReportStudents(input: {
  courseIds: number[];
  courseId?: number | null;
  monthKey?: string | null;
  groupIds?: number[] | null;
  q?: string;
  page?: number;
}): Promise<ReportStudentPage> {
  const courseIds = scopedCourseIds(input);
  const where = pairWhere({ courseIds, groupIds: input.groupIds, q: input.q });

  const total = await db.courseEnrollment.count({ where });
  const totalPages = serverTotalPages(total, REPORT_STUDENT_PAGE_SIZE);
  const page = clampServerPage(input.page ?? 1, totalPages);

  const pairs = await db.courseEnrollment.findMany({
    where,
    orderBy: [{ student: { fullName: "asc" } }, { courseId: "asc" }],
    skip: (page - 1) * REPORT_STUDENT_PAGE_SIZE,
    take: REPORT_STUDENT_PAGE_SIZE,
    select: PAIR_SELECT,
  });

  const [passPercent, ranks, titles] = await Promise.all([
    getPassPercent(),
    getRanks(),
    courseTitleMap(courseIds),
  ]);

  const items = await loadStudentRows({
    pairs: toPairs(pairs),
    courseIds,
    monthKey: input.monthKey ?? null,
    passPercent,
    ranks,
    courseTitleById: titles,
  });

  return { items, total, totalPages, page, pageSize: REPORT_STUDENT_PAGE_SIZE };
}

/** همه ردیف‌های عملکرد (برای خروجی Excel) — همان منطق صفحه، بدون صفحه‌بندی */
async function listAllStudentRows(filters: ReportFilters): Promise<ReportStudentRow[]> {
  const courseIds = scopedCourseIds(filters);
  const pairs = await db.courseEnrollment.findMany({
    where: pairWhere({ courseIds, groupIds: filters.groupIds }),
    orderBy: [{ student: { fullName: "asc" } }, { courseId: "asc" }],
    select: PAIR_SELECT,
  });

  const [passPercent, ranks, titles] = await Promise.all([
    getPassPercent(),
    getRanks(),
    courseTitleMap(courseIds),
  ]);

  return loadStudentRows({
    pairs: toPairs(pairs),
    courseIds,
    monthKey: filters.monthKey ?? null,
    passPercent,
    ranks,
    courseTitleById: titles,
  });
}

/** گزارش کامل (صفحه‌های نمایش از نسخه صفحه‌بندی‌شده استفاده می‌کنند) */
export async function buildReport(filters: ReportFilters): Promise<ReportData> {
  const [overview, students] = await Promise.all([
    buildReportOverview(filters),
    listAllStudentRows(filters),
  ]);
  return {
    ...overview,
    students,
    totals: { ...overview.totals, students: students.length },
  };
}
