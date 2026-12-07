/**
 * هسته سیستم مسابقات — کنترل دسترسی، زمان‌بندی و داوری
 *
 * اصول:
 *  - همه تصمیم‌های دسترسی سمت سرور گرفته می‌شود؛ رابط کاربری فقط نمایش می‌دهد.
 *  - وضعیت زمانی (SCHEDULED/ACTIVE/COMPLETED) از ساعت سرور محاسبه می‌شود؛
 *    هیچ Timer دائمی یا سرویس خارجی لازم نیست. اگر سرور خاموش بوده باشد،
 *    نخستین درخواست بعدی همان وضعیت صحیح را می‌دهد.
 *  - امتیاز مسابقه فقط از طریق داوری ثبت می‌شود و هر (مسابقه، هنرجو)
 *    تنها یک رکورد امتیاز دارد.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";
import { notify, NOTIFICATION_TYPES } from "@/lib/notifications";
import { writeAudit } from "@/lib/audit";
import { monthKeyOf, parseExtensionsField } from "@/lib/validation";
import {
  awardEligibleBadges,
  invalidateGamificationCaches,
  rebuildMonthlyLeaderboards,
} from "@/lib/gamification";
import { invalidateCompetitionLeaderboardCache } from "@/lib/competition-leaderboard";

export type CompetitionPhase =
  | "DRAFT"
  | "SCHEDULED"
  | "ACTIVE"
  | "COMPLETED"
  | "CANCELLED";

export interface CompetitionTimeFields {
  status: string;
  isActive: boolean;
  isArchived: boolean;
  startsAt: Date;
  endsAt: Date;
}

/** وضعیت مؤثر مسابقه بر پایه ساعت سرور */
export function competitionPhase(
  competition: CompetitionTimeFields,
  now: Date = new Date()
): CompetitionPhase {
  if (competition.status === "CANCELLED") return "CANCELLED";
  if (!competition.isActive || competition.status === "DRAFT") return "DRAFT";
  if (now.getTime() < competition.startsAt.getTime()) return "SCHEDULED";
  if (now.getTime() > competition.endsAt.getTime()) return "COMPLETED";
  return "ACTIVE";
}

/** آیا در این لحظه امکان ارسال/جایگزینی پاسخ وجود دارد؟ */
export function isSubmissionOpen(
  competition: CompetitionTimeFields,
  now: Date = new Date()
): boolean {
  return competitionPhase(competition, now) === "ACTIVE";
}

/** دلیل قفل ارسال — برای پیام فارسی به هنرجو */
export function submissionLockReason(
  competition: CompetitionTimeFields,
  now: Date = new Date()
): string | null {
  const phase = competitionPhase(competition, now);
  if (phase === "ACTIVE") return null;
  if (phase === "DRAFT") return "این مسابقه هنوز منتشر نشده است.";
  if (phase === "SCHEDULED") return "زمان شروع مسابقه فرا نرسیده است.";
  if (phase === "COMPLETED") return "زمان مسابقه به پایان رسیده است؛ ارسال پاسخ بسته است.";
  return "این مسابقه لغو شده است.";
}

/** آیا نتیجه داوری برای هنرجو قابل مشاهده است؟ */
export function isResultVisible(
  competition: { resultsAt: Date | null },
  now: Date = new Date()
): boolean {
  if (!competition.resultsAt) return true;
  return now.getTime() >= competition.resultsAt.getTime();
}

/** دسترسی مدیریت: ادمین همه، مدرس فقط مسابقات خودش */
export function canManageCompetition(
  user: CurrentUser,
  competition: { organizerId: number | null; createdById?: number | null }
): boolean {
  if (user.role === "ADMIN") return true;
  if (user.role !== "TEACHER") return false;
  return (
    competition.organizerId === user.id ||
    (competition.createdById ?? null) === user.id
  );
}

/** همه مسابقاتی که هنرجو مجاز به دیدن آن‌هاست (فیلتر سرور، نه UI) */
export function studentCompetitionWhere(studentId: number): Prisma.CompetitionWhereInput {
  return {
    isActive: true,
    isArchived: false,
    status: { in: ["SCHEDULED", "COMPLETED", "CANCELLED"] },
    OR: [
      { audienceType: "GLOBAL" },
      {
        audienceType: "COURSE",
        course: { isActive: true, enrollments: { some: { studentId } } },
      },
      { audienceType: "SELECTED", participants: { some: { studentId } } },
    ],
  };
}

/** فهرست مسابقات مجاز هنرجو به‌همراه پاسخ و آخرین داوری خودش */
export async function listStudentCompetitions(studentId: number) {
  return db.competition.findMany({
    where: studentCompetitionWhere(studentId),
    orderBy: [{ startsAt: "asc" }],
    include: {
      files: { where: { kind: "COVER" }, orderBy: { id: "asc" }, take: 1 },
      course: { select: { id: true, title: true } },
      submissions: {
        where: { studentId },
        select: {
          id: true,
          status: true,
          lastSubmittedAt: true,
          versions: { orderBy: { versionNo: "desc" }, take: 1, select: { versionNo: true } },
          judgments: {
            where: { isCurrent: true },
            orderBy: { judgedAt: "desc" },
            take: 1,
            select: { score: true, maxScore: true, judgedAt: true },
          },
        },
      },
    },
  });
}

/** بارگذاری یک مسابقه برای هنرجو — در صورت عدم مجوز، null (پاسخ 404) */
export async function loadStudentCompetition(studentId: number, competitionId: number) {
  const competition = await db.competition.findFirst({
    where: { id: competitionId, ...studentCompetitionWhere(studentId) },
    include: {
      files: { orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { id: "asc" }] },
      course: { select: { id: true, title: true } },
      submissions: {
        where: { studentId },
        include: {
          versions: {
            orderBy: { versionNo: "desc" },
            include: { files: { orderBy: { id: "asc" } } },
          },
          judgments: { orderBy: { judgedAt: "desc" } },
        },
      },
    },
  });
  return competition;
}

/** بارگذاری مسابقه برای ادمین/مدرس مجاز — در غیر این صورت null */
export async function loadCompetitionForStaff(user: CurrentUser, competitionId: number) {
  const competition = await db.competition.findUnique({
    where: { id: competitionId },
    include: {
      files: { orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { id: "asc" }] },
      course: {
        select: {
          id: true,
          title: true,
          _count: { select: { enrollments: true } },
        },
      },
      organizer: { select: { id: true, fullName: true } },
      archivedBy: { select: { fullName: true } },
      participants: {
        include: { student: { select: { id: true, fullName: true, isActive: true } } },
        orderBy: { id: "asc" },
      },
      submissions: {
        orderBy: { lastSubmittedAt: "desc" },
        include: {
          student: { select: { id: true, fullName: true, username: true } },
          versions: {
            orderBy: { versionNo: "desc" },
            include: { files: { orderBy: { id: "asc" } } },
          },
          judgments: { orderBy: { judgedAt: "desc" } },
        },
      },
      scores: { orderBy: { judgedAt: "desc" } },
      auditLogs: { orderBy: { createdAt: "desc" }, take: 50 },
    },
  });
  if (!competition) return null;
  if (!canManageCompetition(user, competition)) return null;
  return competition;
}

/** مسابقات قابل مدیریت برای ادمین یا مدرس */
export async function listStaffCompetitions(user: CurrentUser, filters: {
  status?: string;
  organizerId?: number;
  courseId?: number;
  from?: Date;
  to?: Date;
  includeArchived?: boolean;
} = {}) {
  const now = new Date();
  const where: Prisma.CompetitionWhereInput = {};
  if (user.role === "TEACHER") {
    where.OR = [{ organizerId: user.id }, { createdById: user.id }];
  }
  if (!filters.includeArchived) where.isArchived = false;
  if (filters.organizerId) where.organizerId = filters.organizerId;
  if (filters.courseId) where.courseId = filters.courseId;
  if (filters.from) where.startsAt = { gte: filters.from };
  if (filters.to) where.endsAt = { lte: filters.to };

  if (filters.status && filters.status !== "ALL") {
    switch (filters.status) {
      case "DRAFT":
        where.status = "DRAFT";
        break;
      case "SCHEDULED":
        where.status = "SCHEDULED";
        where.startsAt = { gt: now, ...(filters.from ? { gte: filters.from } : {}) };
        break;
      case "ACTIVE":
        where.status = "SCHEDULED";
        where.startsAt = { lte: now };
        where.endsAt = { gte: now };
        break;
      case "COMPLETED":
        where.status = { in: ["SCHEDULED", "COMPLETED"] };
        where.endsAt = { lt: now, ...(filters.to ? { lte: filters.to } : {}) };
        break;
      case "CANCELLED":
        where.status = "CANCELLED";
        break;
      default:
        break;
    }
  }

  return db.competition.findMany({
    where,
    orderBy: [{ startsAt: "desc" }],
    include: {
      course: {
        select: {
          id: true,
          title: true,
          _count: { select: { enrollments: true } },
        },
      },
      organizer: { select: { id: true, fullName: true } },
      files: { where: { kind: "COVER" }, take: 1, orderBy: { id: "asc" } },
      _count: { select: { submissions: true, participants: true } },
    },
  });
}

/** دوره‌ها و هنرجویان قابل انتخاب در فرم مسابقه (بر پایه نقش برگزارکننده) */
export async function competitionFormCourses(user: CurrentUser) {
  if (user.role === "ADMIN") {
    return db.course.findMany({
      where: { isActive: true },
      orderBy: { title: "asc" },
      select: {
        id: true,
        title: true,
        enrollments: {
          where: { student: { isActive: true } },
          orderBy: { student: { fullName: "asc" } },
          select: { student: { select: { id: true, fullName: true } } },
        },
      },
    });
  }

  return db.course.findMany({
    where: { isActive: true, teacherCourses: { some: { teacherId: user.id } } },
    orderBy: { title: "asc" },
    select: {
      id: true,
      title: true,
      enrollments: {
        where: { student: { isActive: true } },
        orderBy: { student: { fullName: "asc" } },
        select: { student: { select: { id: true, fullName: true } } },
      },
    },
  });
}

/** شناسه هنرجویان مجاز یک مسابقه (برای اعلان‌ها و شمارش) */
export async function competitionAudienceIds(competition: {
  id: number;
  audienceType: string;
  courseId: number | null;
}): Promise<number[]> {
  if (competition.audienceType === "GLOBAL") {
    const rows = await db.user.findMany({
      where: { role: "STUDENT", isActive: true },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }
  if (competition.audienceType === "COURSE" && competition.courseId) {
    const rows = await db.courseEnrollment.findMany({
      where: { courseId: competition.courseId, student: { isActive: true } },
      select: { studentId: true },
    });
    return rows.map((r) => r.studentId);
  }
  const rows = await db.competitionParticipant.findMany({
    where: { competitionId: competition.id, student: { isActive: true } },
    select: { studentId: true },
  });
  return rows.map((r) => r.studentId);
}

/** اعلان انتشار مسابقه جدید برای مخاطبان مجاز (بدون تکرار) */
export async function notifyCompetitionPublished(competition: {
  id: number;
  title: string;
  startsAt: Date;
  audienceType: string;
  courseId: number | null;
}): Promise<number> {
  const ids = await competitionAudienceIds(competition);
  for (const userId of ids) {
    await notify({
      userId,
      type: NOTIFICATION_TYPES.COMPETITION_PUBLISHED,
      title: `مسابقه جدید: ${competition.title}`,
      body: `زمان شروع: ${competition.startsAt.toISOString()}`,
      href: `/dashboard/competitions/${competition.id}`,
      dedupeKey: `notif:comp-publish:${competition.id}:u${userId}`,
    });
  }
  return ids.length;
}

/**
 * اعلان‌های زمان‌محور مسابقه (نزدیک شروع، شروع، نزدیک پایان، پایان).
 * به‌جای Timer دائمی، هنگام هر بازدید از صفحه مسابقات با dedupeKey بررسی
 * می‌شود؛ بنابراین پس از خاموش/روشن شدن سرور هم اعلان‌ها درست تولید می‌شوند.
 */
export async function syncCompetitionNotifications(
  competitions: Array<{
    id: number;
    title: string;
    startsAt: Date;
    endsAt: Date;
    status: string;
    isActive: boolean;
    isArchived: boolean;
    audienceType: string;
    courseId: number | null;
  }>,
  options: { now?: Date; onlyStudentId?: number } = {}
): Promise<void> {
  const now = options.now ?? new Date();
  for (const competition of competitions) {
    if (!competition.isActive || competition.isArchived) continue;
    const phase = competitionPhase(competition, now);
    if (phase !== "SCHEDULED" && phase !== "ACTIVE") continue;

    const ids = options.onlyStudentId
      ? [options.onlyStudentId]
      : await competitionAudienceIds(competition);
    if (ids.length === 0) continue;

    const events: Array<{ type: string; title: string; body: string; key: string }> = [];

    const hoursToStart = (competition.startsAt.getTime() - now.getTime()) / 3600000;
    if (hoursToStart > 0 && hoursToStart <= 24) {
      events.push({
        type: NOTIFICATION_TYPES.COMPETITION_STARTING_SOON,
        title: `شروع نزدیک است: ${competition.title}`,
        body: "کمتر از ۲۴ ساعت تا شروع مسابقه باقی مانده است.",
        key: "start-soon",
      });
    }
    const hoursToEnd = (competition.endsAt.getTime() - now.getTime()) / 3600000;
    if (hoursToEnd > 0 && hoursToEnd <= 6) {
      events.push({
        type: NOTIFICATION_TYPES.COMPETITION_ENDING_SOON,
        title: `پایان نزدیک است: ${competition.title}`,
        body: "کمتر از ۶ ساعت تا پایان مسابقه باقی مانده است.",
        key: "end-soon",
      });
    }
    if (phase === "ACTIVE" && now.getTime() - competition.startsAt.getTime() <= 3600000 * 2) {
      events.push({
        type: NOTIFICATION_TYPES.COMPETITION_STARTED,
        title: `مسابقه شروع شد: ${competition.title}`,
        body: "اکنون می‌توانید پاسخ خود را ارسال کنید.",
        key: "started",
      });
    }
    if (now.getTime() > competition.endsAt.getTime()) {
      events.push({
        type: NOTIFICATION_TYPES.COMPETITION_ENDED,
        title: `مسابقه پایان یافت: ${competition.title}`,
        body: "زمان ارسال پاسخ به پایان رسید.",
        key: "ended",
      });
    }

    for (const event of events) {
      for (const userId of ids) {
        await notify({
          userId,
          type: event.type,
          title: event.title,
          body: event.body,
          href: `/dashboard/competitions/${competition.id}`,
          dedupeKey: `notif:comp-${event.key}:${competition.id}:u${userId}`,
        });
      }
    }
  }
}

export interface CompetitionFileInput {
  kind: string;
  originalName: string;
  storedName: string;
  filePath: string;
  mimeType: string;
  fileSize: number;
}

/** اجزای قابل استفاده از فیلد متنی مجاز برای نمایش */
export function competitionAllowedExtensions(value: string): string[] {
  return parseExtensionsField(value);
}

export interface JudgeResult {
  ok: true;
  judgmentId: number;
  studentId: number;
  score: number;
  previousScore: number | null;
  gamificationScore: boolean;
}

/**
 * ثبت یا اصلاح داوری دستی.
 * هر داوری یک رکورد تاریخچه مستقل است؛ رکورد قبلی حذف نمی‌شود.
 * امتیاز گیمیفیکیشن تنها در صورت فعال بودن اتصال ثبت/اصلاح می‌شود.
 */
export async function applyCompetitionJudgment(input: {
  competitionId: number;
  submissionId: number;
  score: number;
  feedback: string;
  reason?: string;
  judge: { id: number; fullName: string };
}): Promise<JudgeResult | { ok: false; error: string; status: number }> {
  try {
    const outcome = await db.$transaction(async (tx) => {
      const competition = await tx.competition.findUnique({
        where: { id: input.competitionId },
        select: {
          id: true,
          title: true,
          maxScore: true,
          gamificationEnabled: true,
          courseId: true,
        },
      });
      if (!competition) {
        return { ok: false as const, error: "مسابقه پیدا نشد.", status: 404 };
      }

      const submission = await tx.competitionSubmission.findUnique({
        where: { id: input.submissionId },
        include: {
          versions: { orderBy: { versionNo: "desc" }, take: 1 },
          judgments: { where: { isCurrent: true }, orderBy: { judgedAt: "desc" }, take: 1 },
        },
      });
      if (!submission || submission.competitionId !== competition.id) {
        return { ok: false as const, error: "پاسخ موردنظر پیدا نشد.", status: 404 };
      }
      const latestVersion = submission.versions[0];
      if (!latestVersion) {
        return { ok: false as const, error: "برای این پاسخ نسخه‌ای ثبت نشده است.", status: 400 };
      }
      if (input.score > competition.maxScore) {
        return {
          ok: false as const,
          error: `امتیاز نمی‌تواند بیشتر از سقف مسابقه (${competition.maxScore}) باشد.`,
          status: 400,
        };
      }
      if (input.score < 0) {
        return { ok: false as const, error: "امتیاز نمی‌تواند منفی باشد.", status: 400 };
      }

      const current = submission.judgments[0] ?? null;
      if (
        current &&
        current.versionId === latestVersion.id &&
        current.score === input.score &&
        current.feedback === input.feedback
      ) {
        return {
          ok: false as const,
          error: "این نتیجه قبلاً با همین امتیاز برای آخرین نسخه ثبت شده است.",
          status: 409,
        };
      }

      await tx.competitionJudgment.updateMany({
        where: { submissionId: submission.id, isCurrent: true },
        data: { isCurrent: false },
      });

      const judgment = await tx.competitionJudgment.create({
        data: {
          competitionId: competition.id,
          submissionId: submission.id,
          versionId: latestVersion.id,
          studentId: submission.studentId,
          score: input.score,
          maxScore: competition.maxScore,
          feedback: input.feedback,
          judgeId: input.judge.id,
          judgeName: input.judge.fullName,
          isCurrent: true,
        },
      });

      await tx.competitionSubmission.update({
        where: { id: submission.id },
        data: { status: "GRADED" },
      });

      const previousScore = await tx.competitionScore.findUnique({
        where: {
          competitionId_studentId: {
            competitionId: competition.id,
            studentId: submission.studentId,
          },
        },
        select: { score: true },
      });

      if (competition.gamificationEnabled) {
        const monthKey = monthKeyOf(latestVersion.submittedAt);
        await tx.competitionScore.upsert({
          where: {
            competitionId_studentId: {
              competitionId: competition.id,
              studentId: submission.studentId,
            },
          },
          create: {
            competitionId: competition.id,
            studentId: submission.studentId,
            judgmentId: judgment.id,
            courseId: competition.courseId,
            score: input.score,
            maxScore: competition.maxScore,
            monthKey,
            submittedAt: latestVersion.submittedAt,
            judgedAt: new Date(),
            isActive: true,
          },
          update: {
            judgmentId: judgment.id,
            courseId: competition.courseId,
            score: input.score,
            maxScore: competition.maxScore,
            monthKey,
            submittedAt: latestVersion.submittedAt,
            judgedAt: new Date(),
            isActive: true,
          },
        });
      }

      return {
        ok: true as const,
        judgmentId: judgment.id,
        studentId: submission.studentId,
        score: input.score,
        previousScore: previousScore?.score ?? null,
        gamificationScore: competition.gamificationEnabled,
        courseId: competition.courseId,
        monthKey: monthKeyOf(latestVersion.submittedAt),
        competitionTitle: competition.title,
        isCorrection: Boolean(current),
      };
    });

    if (!outcome.ok) return outcome;

    // آپدیت ۱۲ — امتیاز گیمیفیکیشن مسابقه تغییر کرد؛ کش رتبه‌بندی فوراً باغل می‌شود
    invalidateGamificationCaches();
    // آپدیت ۱۳ — نتیجه داوری تغییر کرد؛ snapshot لیدربورد مسابقات هم فوراً باطل می‌شود
    invalidateCompetitionLeaderboardCache();

    await notify({
      userId: outcome.studentId,
      type: NOTIFICATION_TYPES.COMPETITION_JUDGED,
      title: `نتیجه داوری مسابقه «${outcome.competitionTitle}» ثبت شد`,
      body: `امتیاز شما: ${outcome.score}`,
      href: `/dashboard/competitions/${input.competitionId}`,
      dedupeKey: `notif:comp-judge:${outcome.judgmentId}`,
    });

    if (outcome.gamificationScore) {
      await notify({
        userId: outcome.studentId,
        type: NOTIFICATION_TYPES.COMPETITION_SCORE_RECORDED,
        title: "امتیاز مسابقه به گیمیفیکیشن اضافه شد",
        body: `امتیاز مسابقه: ${outcome.score}`,
        href: "/dashboard/progress",
        dedupeKey: `notif:comp-score:${outcome.judgmentId}`,
      });
      try {
        await awardEligibleBadges(outcome.studentId);
        await rebuildMonthlyLeaderboards(outcome.monthKey);
      } catch (error) {
        console.error(
          "[competitions:gamification]",
          error instanceof Error ? error.message : error
        );
      }
    }

    await writeAudit({
      actor: input.judge,
      action: outcome.isCorrection ? "COMPETITION_SCORE_CORRECTED" : "COMPETITION_JUDGED",
      entityType: "Competition",
      entityId: input.competitionId,
      details: {
        submissionId: input.submissionId,
        studentId: outcome.studentId,
        previous: outcome.previousScore,
        next: outcome.score,
        reason: input.reason ?? "",
        gamification: outcome.gamificationScore,
      },
    });

    await writeCompetitionAudit({
      competitionId: input.competitionId,
      actor: input.judge,
      action: outcome.isCorrection ? "JUDGMENT_CORRECTED" : "JUDGMENT_RECORDED",
      details: `هنرجو #${outcome.studentId} — امتیاز ${outcome.score}`,
    });

    return {
      ok: true,
      judgmentId: outcome.judgmentId,
      studentId: outcome.studentId,
      score: outcome.score,
      previousScore: outcome.previousScore,
      gamificationScore: outcome.gamificationScore,
    };
  } catch (error) {
    console.error(
      "[competitions:judge]",
      error instanceof Error ? error.message : error
    );
    return { ok: false, error: "ثبت داوری ناموفق بود. لطفاً دوباره تلاش کنید.", status: 500 };
  }
}

/** ثبت تاریخچه تغییرات مسابقه */
export async function writeCompetitionAudit(input: {
  competitionId: number | null;
  actor?: { id: number; fullName: string; role?: string } | null;
  action: string;
  details?: string;
}): Promise<void> {
  try {
    await db.competitionAuditLog.create({
      data: {
        competitionId: input.competitionId ?? null,
        actorId: input.actor?.id ?? null,
        actorName: input.actor?.fullName ?? "سیستم",
        actorRole: input.actor?.role ?? "",
        action: input.action,
        details: input.details ?? "",
      },
    });
  } catch (error) {
    console.error(
      "[competitions:audit]",
      error instanceof Error ? error.message : error
    );
  }
}

/**
 * همگام‌سازی امتیاز گیمیفیکیشن هنگام تغییر تنظیمات مسابقه
 * (فعال/غیرفعال شدن اتصال یا تغییر سقف امتیاز).
 */
export async function syncCompetitionScoresForCompetition(
  competitionId: number,
  actor: { id: number; fullName: string }
): Promise<void> {
  const competition = await db.competition.findUnique({
    where: { id: competitionId },
    select: { id: true, title: true, maxScore: true, gamificationEnabled: true, courseId: true },
  });
  if (!competition) return;

  if (!competition.gamificationEnabled) {
    const active = await db.competitionScore.findMany({
      where: { competitionId, isActive: true },
      select: { studentId: true, monthKey: true },
    });
    if (active.length > 0) {
      await db.competitionScore.updateMany({
        where: { competitionId },
        data: { isActive: false },
      });
      invalidateGamificationCaches();
      for (const row of active) {
        await awardEligibleBadges(row.studentId);
        await rebuildMonthlyLeaderboards(row.monthKey);
      }
      await writeCompetitionAudit({
        competitionId,
        actor,
        action: "SCORES_DETACHED",
        details: `${active.length} امتیاز از گیمیفیکیشن خارج شد`,
      });
    }
    return;
  }

  // اتصال فعال شد: آخرین داوری جاری هر پاسخ به امتیاز تبدیل می‌شود
  const judgments = await db.competitionJudgment.findMany({
    where: { competitionId, isCurrent: true },
    include: { version: { select: { id: true, submittedAt: true } } },
  });

  for (const judgment of judgments) {
    await db.competitionScore.upsert({
      where: {
        competitionId_studentId: {
          competitionId,
          studentId: judgment.studentId,
        },
      },
      create: {
        competitionId,
        studentId: judgment.studentId,
        judgmentId: judgment.id,
        courseId: competition.courseId,
        score: judgment.score,
        maxScore: competition.maxScore,
        monthKey: monthKeyOf(judgment.version.submittedAt),
        submittedAt: judgment.version.submittedAt,
        judgedAt: judgment.judgedAt,
        isActive: true,
      },
      update: {
        judgmentId: judgment.id,
        courseId: competition.courseId,
        score: judgment.score,
        maxScore: competition.maxScore,
        monthKey: monthKeyOf(judgment.version.submittedAt),
        submittedAt: judgment.version.submittedAt,
        judgedAt: judgment.judgedAt,
        isActive: true,
      },
    });
    await awardEligibleBadges(judgment.studentId);
    await rebuildMonthlyLeaderboards(monthKeyOf(judgment.version.submittedAt));
  }

  invalidateGamificationCaches();

  if (judgments.length > 0) {
    await writeCompetitionAudit({
      competitionId,
      actor,
      action: "SCORES_ATTACHED",
      details: `${judgments.length} امتیاز به گیمیفیکیشن متصل شد`,
    });
  }
}
