/**
 * آپدیت ۱۶ — لایه داده کارنامه هنرجو (فقط خواندن)
 *
 * اصول:
 *  - هیچ مدل، جدول یا سیستم نمره‌دهی موازی ساخته نمی‌شود؛ منبع داده همان
 *    Assignment / Submission / SubmissionEvaluation / StudentScore /
 *    AttendanceSession / AttendanceRecord / StudentBadge است.
 *  - تعداد کوئری‌ها ثابت و مستقل از تعداد دوره‌ها است (بدون N+1).
 *  - فقط تکالیفی که برای همان هنرجو منتشر شده‌اند در محاسبه می‌آیند.
 *  - نمره هر تکلیف با سقف واقعی همان تکلیف در دیتابیس مقایسه می‌شود؛
 *    هیچ عدد ثابت ۲۰ یا ۱۰۰ در محاسبات وجود ندارد.
 *  - تکلیف ارسال‌نشده یا ارزیابی‌نشده صفر محسوب نمی‌شود و از مخرج درصد حذف است.
 *  - چون برای هر (هنرجو، تکلیف) فقط یک ردیف StudentScore وجود دارد، امتیاز
 *    تکراری ممکن نیست و «آخرین ارزیابی معتبر» همان ردیف جاری است.
 *  - Audit Log و ScoreHistory دست‌نخورده می‌مانند؛ کارنامه تنها آخرین وضعیت
 *    معتبر را می‌خواند و هیچ تاریخچه‌ای نمی‌نویسد.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRanks, rankForScore } from "@/lib/gamification";
import { emptyAttendanceCounts, type AttendanceCounts } from "@/lib/attendance";
import {
  groupTeacherAssignmentsSelect,
  selectPrimaryGroupTeacher,
} from "@/lib/student-course-teacher";

export type ReportCardStatus = "INCOMPLETE" | "EVALUATED" | "COMPLETE";

export interface ReportCardAttachment {
  id: number;
  originalName: string;
  mimeType: string;
  fileSize: number;
}

export interface ReportCardGrade {
  assignmentId: number;
  title: string;
  maxScore: number;
  /** نمره معتبر ثبت‌شده؛ null یعنی ارزیابی معتبری ثبت نشده است */
  score: number | null;
  evaluatedAt: Date | null;
  evaluatorName: string | null;
  feedback: string;
  /** وضعیت ارسال: SUBMITTED | NEEDS_REVISION | EVALUATED | null (ارسال نشده) */
  submissionStatus: string | null;
  submittedAt: Date | null;
  /** خروج از محاسبات (بایگانی تکلیف با حذف امتیاز یا ابطال) */
  excluded: boolean;
  attachments: ReportCardAttachment[];
}

export interface ReportCardCourse {
  id: number;
  title: string;
  /** کد گروه (ترم) فعلی هنرجو در این دوره */
  groupCode: string | null;
  isActive: boolean;
  /** فقط مدرس مسئول گروه خود هنرجو؛ null یعنی مدرسی تخصیص داده نشده است */
  teacherName: string | null;
  assignmentCount: number;
  evaluatedCount: number;
  pendingCount: number;
  notSubmittedCount: number;
  scoreTotal: number;
  scoreMaxTotal: number;
  percent: number | null;
  feedbackCount: number;
  attendance: AttendanceCounts & { heldSessions: number };
  status: ReportCardStatus;
  /** فقط در حالت جزئیات پر می‌شود */
  grades: ReportCardGrade[] | null;
}

export interface ReportCard {
  student: { id: number; fullName: string; username: string };
  courses: ReportCardCourse[];
  summary: {
    courseCount: number;
    assignmentCount: number;
    evaluatedCount: number;
    pendingCount: number;
    notSubmittedCount: number;
    scoreTotal: number;
    scoreMaxTotal: number;
    percent: number | null;
    feedbackCount: number;
    attendance: AttendanceCounts & { heldSessions: number };
    status: ReportCardStatus;
  };
  achievements: {
    badges: { id: number; title: string; description: string; awardedAt: Date; courseId: number | null }[];
    gamificationScore: number;
    rankTitle: string | null;
    rankColor: string | null;
  };
}

export interface ReportCardOptions {
  /** فقط همین دوره بارگذاری شود */
  courseId?: number;
  /** جزئیات نمرات و پیوست‌ها بارگذاری شود */
  withGrades?: boolean;
  /**
   * فقط برای کارنامه هنرجو: تکالیف هر دوره به گروه ثبت‌نام خود هنرجو محدود شود.
   * گروه فقط از ثبت‌نام سمت سرور خوانده می‌شود؛ بدون گروه معتبر هیچ تکلیفی برنمی‌گردد.
   * پیش‌فرض false است تا نمایش کارنامه در پنل مدیر و مدرس تغییر نکند.
   */
  studentGroupOnly?: boolean;
}

function percentOf(total: number, max: number): number | null {
  if (!Number.isFinite(total) || !Number.isFinite(max) || max <= 0) return null;
  const value = (total / max) * 100;
  return Math.round(value * 10) / 10;
}

function statusOf(params: {
  assignmentCount: number;
  evaluatedCount: number;
  unrecorded: number;
}): ReportCardStatus {
  if (params.evaluatedCount === 0) return "INCOMPLETE";
  const allEvaluated = params.evaluatedCount >= params.assignmentCount;
  const attendanceComplete = params.unrecorded === 0;
  return allEvaluated && attendanceComplete ? "COMPLETE" : "EVALUATED";
}

function combineStatus(statuses: ReportCardStatus[]): ReportCardStatus {
  if (statuses.length === 0) return "INCOMPLETE";
  if (statuses.every((status) => status === "COMPLETE")) return "COMPLETE";
  if (statuses.some((status) => status !== "INCOMPLETE")) return "EVALUATED";
  return "INCOMPLETE";
}

/**
 * ساخت کارنامه یک هنرجو.
 * خروجی null یعنی هنرجو وجود ندارد یا هنرجو در دوره درخواستی ثبت‌نام نکرده است
 * (کنترل دسترسی داده در همان کوئری اول انجام می‌شود).
 */
export async function getReportCard(
  studentId: number,
  options: ReportCardOptions = {}
): Promise<ReportCard | null> {
  const withGrades = options.withGrades === true;

  const student = await db.user.findFirst({
    where: { id: studentId, role: "STUDENT" },
    select: { id: true, fullName: true, username: true },
  });
  if (!student) return null;

  const enrollments = await db.courseEnrollment.findMany({
    where: {
      studentId,
      ...(options.courseId ? { courseId: options.courseId } : {}),
    },
    select: {
      groupId: true,
      group: { select: { code: true, ...groupTeacherAssignmentsSelect } },
      course: { select: { id: true, title: true, isActive: true } },
    },
  });
  if (enrollments.length === 0) {
    // هنرجوی بدون دوره: کارنامه خالی ولی معتبر (نباید خطا بدهد)
    if (options.courseId) return null;
  }

  const courses = enrollments
    .map((row) => row.course)
    .sort((a, b) => a.title.localeCompare(b.title, "fa"));
  const courseIds = courses.map((course) => course.id);
  const enrollmentByCourse = new Map(
    enrollments.map((row) => [
      row.course.id,
      {
        groupId: row.groupId,
        group: row.group,
        groupCode: row.group?.code ?? null,
      },
    ])
  );

  // دامنه گروه هنرجو در هر دوره — فقط از ثبت‌نام همان هنرجو در همان دوره.
  // اگر گروه ثبت‌نام نامعتبر یا خالی باشد، هیچ تکلیفی برای آن دوره مجاز نیست.
  const groupScopes = options.studentGroupOnly
    ? enrollments.flatMap((row) =>
        row.groupId !== null && row.group && row.group.id === row.groupId
          ? [{ courseId: row.course.id, groupId: row.groupId }]
          : []
      )
    : null;
  const groupScopeWhere: Prisma.AssignmentWhereInput | null =
    groupScopes === null
      ? null
      : groupScopes.length > 0
        ? {
            OR: groupScopes.map((scope) => ({
              courseId: scope.courseId,
              groupId: scope.groupId,
            })),
          }
        : { id: { in: [] } };

  const now = new Date();
  const emptyResult = (): ReportCard => ({
    student,
    courses: [],
    summary: {
      courseCount: 0,
      assignmentCount: 0,
      evaluatedCount: 0,
      pendingCount: 0,
      notSubmittedCount: 0,
      scoreTotal: 0,
      scoreMaxTotal: 0,
      percent: null,
      feedbackCount: 0,
      attendance: { ...emptyAttendanceCounts(), heldSessions: 0 },
      status: "INCOMPLETE",
    },
    achievements: {
      badges: [],
      gamificationScore: 0,
      rankTitle: null,
      rankColor: null,
    },
  });

  const [badges, competitionSum, positiveSum, ranks] = await Promise.all([
    // دستاوردها — مستقل از نمرات درسی
    db.studentBadge.findMany({
      where: { studentId },
      orderBy: { awardedAt: "desc" },
      take: 50,
      select: {
        id: true,
        awardedAt: true,
        courseId: true,
        badge: { select: { title: true, description: true } },
      },
    }),
    db.competitionScore.aggregate({
      where: { studentId, isActive: true },
      _sum: { score: true },
    }),
    db.attendancePositive.aggregate({ where: { studentId }, _sum: { score: true } }),
    getRanks(),
  ]);

  const achievementBase = {
    badges: badges.map((row) => ({
      id: row.id,
      title: row.badge.title,
      description: row.badge.description,
      awardedAt: row.awardedAt,
      courseId: row.courseId,
    })),
  };

  if (courseIds.length === 0) {
    return {
      ...emptyResult(),
      achievements: { ...achievementBase, gamificationScore: 0, rankTitle: null, rankColor: null },
    };
  }

  const [assignments, scores, submissions, attendanceGroups, heldGroups] =
    await Promise.all([
      // تکالیف منتشرشده و مرتبط با همین هنرجو (audienceAll یا مخاطب اختصاصی)
      // در کارنامه هنرجو، علاوه بر آن، فقط تکلیف گروه ثبت‌نام خودش در همان دوره
      db.assignment.findMany({
        where: {
          courseId: { in: courseIds },
          isActive: true,
          isArchived: false,
          publishedAt: { lte: now },
          AND: [
            ...(groupScopeWhere ? [groupScopeWhere] : []),
            { OR: [{ audienceAll: true }, { recipients: { some: { studentId } } }] },
          ],
        },
        select: { id: true, courseId: true, title: true, maxScore: true },
      }),
      // نمرات ثبت‌شده (هر هنرجو/تکلیف فقط یک ردیف) + ارزیابی جاری همان ردیف
      db.studentScore.findMany({
        where: { studentId, courseId: { in: courseIds } },
        select: {
          assignmentId: true,
          courseId: true,
          score: true,
          maxScore: true,
          isActive: true,
          evaluatedAt: true,
          // ارزیابی معتبر همان ردیف؛ متن/پیوست‌ها در یک کوئری دسته‌ای خوانده می‌شوند
          evaluationId: true,
        },
      }),
      db.submission.findMany({
        where: { studentId, assignment: { courseId: { in: courseIds } } },
        select: { assignmentId: true, status: true, firstSubmittedAt: true, lastSubmittedAt: true },
      }),
      db.attendanceRecord.groupBy({
        by: ["courseId", "status"],
        where: { studentId, courseId: { in: courseIds } },
        _count: { _all: true },
      }),
      // فقط جلسه‌های برگزارشده (COMPLETED) — جلسه شروع‌نشده شمرده نمی‌شود
      db.attendanceSession.groupBy({
        by: ["courseId"],
        where: { courseId: { in: courseIds }, status: "COMPLETED" },
        _count: { _all: true },
      }),
    ]);

  // یک کوئری دسته‌ای برای ارزیابی‌های معتبر (بدون N+1)
  const evaluationIds = Array.from(
    new Set(
      scores
        .map((row) => row.evaluationId)
        .filter((value): value is number => typeof value === "number")
    )
  );
  const evaluations =
    evaluationIds.length > 0
      ? await db.submissionEvaluation.findMany({
          where: { id: { in: evaluationIds } },
          select: {
            id: true,
            feedback: true,
            evaluatedAt: true,
            evaluatorName: true,
            ...(withGrades
              ? {
                  attachments: {
                    select: {
                      id: true,
                      originalName: true,
                      mimeType: true,
                      fileSize: true,
                    },
                  },
                }
              : {}),
          },
        })
      : [];
  const evaluationById = new Map(evaluations.map((row) => [row.id, row]));

  const assignmentsByCourse = new Map<number, typeof assignments>();
  for (const assignment of assignments) {
    const list = assignmentsByCourse.get(assignment.courseId);
    if (list) list.push(assignment);
    else assignmentsByCourse.set(assignment.courseId, [assignment]);
  }

  const scoresByAssignment = new Map<number, (typeof scores)[number]>();
  for (const score of scores) scoresByAssignment.set(score.assignmentId, score);

  const submissionsByAssignment = new Map<number, (typeof submissions)[number]>();
  for (const submission of submissions) submissionsByAssignment.set(submission.assignmentId, submission);

  const attendanceByCourse = new Map<number, AttendanceCounts>();
  for (const group of attendanceGroups) {
    const counts = attendanceByCourse.get(group.courseId) ?? emptyAttendanceCounts();
    if (group.status in counts) {
      counts[group.status as keyof AttendanceCounts] = group._count._all;
    }
    attendanceByCourse.set(group.courseId, counts);
  }

  const heldByCourse = new Map<number, number>();
  for (const group of heldGroups) heldByCourse.set(group.courseId, group._count._all);

  const summaryAttendance: AttendanceCounts & { heldSessions: number } = {
    ...emptyAttendanceCounts(),
    heldSessions: 0,
  };
  let summaryAssignments = 0;
  let summaryEvaluated = 0;
  let summaryPending = 0;
  let summaryNotSubmitted = 0;
  let summaryScore = 0;
  let summaryScoreMax = 0;
  let summaryFeedback = 0;

  const courseResults: ReportCardCourse[] = courses.map((course) => {
    const courseAssignments = assignmentsByCourse.get(course.id) ?? [];
    const attendance = attendanceByCourse.get(course.id) ?? emptyAttendanceCounts();
    const heldSessions = heldByCourse.get(course.id) ?? 0;
    const enrollment = enrollmentByCourse.get(course.id) ?? null;

    let evaluatedCount = 0;
    let pendingCount = 0;
    let notSubmittedCount = 0;
    let scoreTotal = 0;
    let scoreMaxTotal = 0;
    let feedbackCount = 0;

    const grades: ReportCardGrade[] = courseAssignments.map((assignment) => {
      const scoreRow = scoresByAssignment.get(assignment.id);
      const submission = submissionsByAssignment.get(assignment.id);
      const evaluation = scoreRow?.evaluationId
        ? evaluationById.get(scoreRow.evaluationId)
        : undefined;
      const counted = Boolean(scoreRow?.isActive);
      const feedback = evaluation?.feedback ?? "";

      if (counted && scoreRow) {
        evaluatedCount += 1;
        scoreTotal += scoreRow.score;
        scoreMaxTotal += assignment.maxScore;
        if (feedback.trim().length > 0) feedbackCount += 1;
      } else if (submission) {
        pendingCount += 1;
      } else {
        notSubmittedCount += 1;
      }

      return {
        assignmentId: assignment.id,
        title: assignment.title,
        maxScore: assignment.maxScore,
        score: counted && scoreRow ? scoreRow.score : null,
        evaluatedAt:
          counted && scoreRow
            ? evaluation?.evaluatedAt ?? scoreRow.evaluatedAt
            : null,
        evaluatorName: counted ? evaluation?.evaluatorName ?? null : null,
        feedback,
        submissionStatus: submission?.status ?? null,
        submittedAt: submission?.firstSubmittedAt ?? null,
        excluded: Boolean(scoreRow && !scoreRow.isActive),
        attachments: counted && evaluation ? evaluation.attachments ?? [] : [],
      };
    });

    grades.sort((a, b) => {
      const aTime = a.evaluatedAt?.getTime() ?? -1;
      const bTime = b.evaluatedAt?.getTime() ?? -1;
      if (aTime !== bTime) return bTime - aTime;
      return a.title.localeCompare(b.title, "fa");
    });

    summaryAssignments += courseAssignments.length;
    summaryEvaluated += evaluatedCount;
    summaryPending += pendingCount;
    summaryNotSubmitted += notSubmittedCount;
    summaryScore += scoreTotal;
    summaryScoreMax += scoreMaxTotal;
    summaryFeedback += feedbackCount;
    for (const key of ["PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"] as const) {
      summaryAttendance[key] += attendance[key];
    }
    summaryAttendance.heldSessions += heldSessions;

    return {
      id: course.id,
      title: course.title,
      groupCode: enrollment?.groupCode ?? null,
      isActive: course.isActive,
      teacherName: selectPrimaryGroupTeacher({
        courseId: course.id,
        groupId: enrollment?.groupId ?? null,
        group: enrollment?.group ?? null,
      }),
      assignmentCount: courseAssignments.length,
      evaluatedCount,
      pendingCount,
      notSubmittedCount,
      scoreTotal,
      scoreMaxTotal,
      percent: percentOf(scoreTotal, scoreMaxTotal),
      feedbackCount,
      attendance: { ...attendance, heldSessions },
      status: statusOf({
        assignmentCount: courseAssignments.length,
        evaluatedCount,
        unrecorded: attendance.UNRECORDED,
      }),
      grades: withGrades ? grades : null,
    };
  });

  const gamificationScore =
    scores.filter((row) => row.isActive).reduce((sum, row) => sum + row.score, 0) +
    (competitionSum._sum.score ?? 0) + (positiveSum._sum.score ?? 0);
  const rank = rankForScore(ranks, gamificationScore);

  return {
    student,
    courses: courseResults,
    summary: {
      courseCount: courseResults.length,
      assignmentCount: summaryAssignments,
      evaluatedCount: summaryEvaluated,
      pendingCount: summaryPending,
      notSubmittedCount: summaryNotSubmitted,
      scoreTotal: summaryScore,
      scoreMaxTotal: summaryScoreMax,
      percent: percentOf(summaryScore, summaryScoreMax),
      feedbackCount: summaryFeedback,
      attendance: summaryAttendance,
      status: combineStatus(courseResults.map((course) => course.status)),
    },
    achievements: {
      ...achievementBase,
      gamificationScore,
      rankTitle: rank?.title ?? null,
      rankColor: rank?.color ?? null,
    },
  };
}

/** جست‌وجوی سرور هنرجویان برای پنل ادمین (صفحه‌بندی‌شده) */
export async function searchReportCardStudents(input: {
  query?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ rows: { id: number; fullName: string; username: string; isActive: boolean; courseCount: number }[]; total: number; page: number; pageSize: number }> {
  const pageSize = Math.min(Math.max(input.pageSize ?? 12, 1), 50);
  const page = Math.max(input.page ?? 1, 1);
  const query = (input.query ?? "").trim();

  const where = {
    role: "STUDENT",
    ...(query
      ? {
          OR: [
            { fullName: { contains: query } },
            { username: { contains: query } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        fullName: true,
        username: true,
        isActive: true,
        _count: { select: { enrollments: true } },
      },
    }),
    db.user.count({ where }),
  ]);

  return {
    rows: rows.map((row) => ({
      id: row.id,
      fullName: row.fullName,
      username: row.username,
      isActive: row.isActive,
      courseCount: row._count.enrollments,
    })),
    total,
    page,
    pageSize,
  };
}

/** بررسی وجود هنرجو برای مسیرهای ادمین (بدون بارگذاری کارنامه) */
export async function findReportCardStudent(studentId: number) {
  if (!Number.isInteger(studentId) || studentId <= 0) return null;
  return db.user.findFirst({
    where: { id: studentId, role: "STUDENT" },
    select: { id: true, fullName: true, username: true, isActive: true },
  });
}
