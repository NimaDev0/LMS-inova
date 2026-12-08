/**
 * پایان خودکار و پایان دستی مسابقات — سمت سرور
 *
 *  - پایان خودکار: مسابقه‌ای که `endsAt` آن گذشته و هنوز نهایی نشده، در تراکنش شرطی
 *    (`endedAt IS NULL`) یک‌بار نهایی می‌شود؛ بنابراین چند درخواست هم‌زمان نمی‌تواند
 *    یک مسابقه را دوبار نهایی کند.
 *  - پایان دستی: ادمین (همه مسابقات) و مدرس (فقط مسابقات مجاز خودش) می‌تواند مسابقه را
 *    پیش از زمان تعیین‌شده ببندد؛ نتیجه نهایی همان نتیجه پایان خودکار است.
 *  - زمان‌سنج درون‌فرایندی سرور مستقل از مرورگر اجرا می‌شود و در نبود آن، هر بازدید
 *    از فهرست مسابقات وضعیت‌های عقب‌مانده را اصلاح می‌کند (وضعیت در دیتابیس است).
 */
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";
import { notifyMany, NOTIFICATION_TYPES } from "@/lib/notifications";
import { invalidateCompetitionLeaderboardCache } from "@/lib/competition-leaderboard";
import { canManageCompetition, competitionPhase } from "@/lib/competition-time";
import {
  competitionAudienceIds,
  syncCompetitionScoresForCompetition,
  writeCompetitionAudit,
} from "@/lib/competitions";
import { formatTehranJalaliDateTime } from "@/lib/jalali";

/** فیلدهای لازم برای پایان خودکار/دستی یک مسابقه */
export interface ScheduledCompetition {
  id: number;
  title: string;
  status: string;
  isActive: boolean;
  isArchived: boolean;
  startsAt: Date;
  endsAt: Date;
  endedAt: Date | null;
  organizerId: number | null;
  createdById: number | null;
  audienceType: string;
  courseId: number | null;
}

export const COMPETITION_AUTO_END_ACTION = "COMPETITION_AUTO_ENDED";
export const COMPETITION_MANUAL_END_ACTION = "COMPETITION_ENDED_MANUALLY";
export const COMPETITION_START_ACTION = "COMPETITION_STARTED";

const SWEEP_MIN_INTERVAL_MS = 10_000;
const SWEEP_BATCH_LIMIT = 200;
let lastSweepAt = 0;
let sweepInFlight: Promise<number> | null = null;

/**
 * نهایی‌کردن مسابقاتی که زمان پایانشان گذشته است.
 * فقط ردیف‌هایی که هنوز `endedAt` ندارند تغییر می‌کنند؛ خروجی تعداد نهایی‌شده‌هاست.
 */
export async function finalizeExpiredCompetitions(now: Date = new Date()): Promise<number> {
  const due = await db.competition.findMany({
    where: {
      status: { in: ["SCHEDULED", "ACTIVE"] },
      isActive: true,
      endedAt: null,
      endsAt: { lte: now },
    },
    orderBy: { endsAt: "asc" },
    take: SWEEP_BATCH_LIMIT,
    select: { id: true, title: true, endsAt: true },
  });
  if (due.length === 0) return 0;

  // همه به‌روزرسانی‌های شرطی در یک تراکنش اجرا می‌شوند: یک Commit، بدون N+1
  const results = await db.$transaction(
    due.map((row) =>
      db.competition.updateMany({
        where: { id: row.id, status: { in: ["SCHEDULED", "ACTIVE"] }, endedAt: null },
        data: {
          status: "COMPLETED",
          endedAt: row.endsAt,
          endSource: "AUTO",
        },
      })
    )
  );
  const finalized = due.filter((_, index) => results[index]?.count === 1);
  if (finalized.length === 0) return 0;

  await db.competitionAuditLog.createMany({
    data: finalized.map((row) => ({
      competitionId: row.id,
      actorId: null,
      actorName: "سیستم",
      actorRole: "SYSTEM",
      action: COMPETITION_AUTO_END_ACTION,
      details: `عنوان: ${row.title} — وضعیت قبلی: SCHEDULED — وضعیت جدید: COMPLETED — زمان پایان: ${row.endsAt.toISOString()}`,
    })),
  });

  invalidateCompetitionLeaderboardCache();
  return finalized.length;
}

/**
 * فعال‌سازی مسابقاتی که زمان شروعشان رسیده و هنوز پایان نیافته‌اند:
 * SCHEDULED → ACTIVE دقیقاً در اولین برش زمانی بعد از زمان شروع.
 *
 * نمایش وضعیت به این تابع وابسته نیست (`competitionPhase` همیشه از ساعت سرور
 * محاسبه می‌شود)، ولی وضعیت ذخیره‌شده هم با واقعیت هم‌گام می‌ماند تا همه لایه‌ها
 * (فیلترها، سابقه، APIها و مصرف‌کننده‌های مستقیم دیتابیس) مسابقه را «شروع‌شده» ببینند.
 */
export async function activateStartedCompetitions(now: Date = new Date()): Promise<number> {
  const due = await db.competition.findMany({
    where: {
      status: "SCHEDULED",
      isActive: true,
      isArchived: false,
      endedAt: null,
      startsAt: { lte: now },
      endsAt: { gt: now },
    },
    orderBy: { startsAt: "asc" },
    take: SWEEP_BATCH_LIMIT,
    select: {
      id: true,
      title: true,
      startsAt: true,
      endsAt: true,
      audienceType: true,
      courseId: true,
    },
  });
  if (due.length === 0) return 0;

  const results = await db.$transaction(
    due.map((row) =>
      db.competition.updateMany({
        where: { id: row.id, status: "SCHEDULED", endedAt: null },
        data: { status: "ACTIVE" },
      })
    )
  );
  const started = due.filter((_, index) => results[index]?.count === 1);
  if (started.length === 0) return 0;

  await db.competitionAuditLog.createMany({
    data: started.map((row) => ({
      competitionId: row.id,
      actorId: null,
      actorName: "سیستم",
      actorRole: "SYSTEM",
      action: COMPETITION_START_ACTION,
      details: `عنوان: ${row.title} — وضعیت قبلی: SCHEDULED — وضعیت جدید: ACTIVE — زمان شروع: ${row.startsAt.toISOString()}`,
    })),
  });

  // اعلان شروع برای مخاطبان مجاز؛ کلید dedupe با اعلانِ زمان‌محور صفحه یکسان است
  for (const row of started) {
    try {
      const audience = await competitionAudienceIds(row);
      if (audience.length === 0) continue;
      await notifyMany(audience, {
        type: NOTIFICATION_TYPES.COMPETITION_STARTED,
        title: `مسابقه شروع شد: ${row.title}`,
        body: `اکنون می‌توانید پاسخ خود را ارسال کنید — پایان برنامه‌ریزی‌شده: ${formatTehranJalaliDateTime(row.endsAt)}`,
        href: `/dashboard/competitions/${row.id}`,
        dedupeBase: `notif:comp-started:${row.id}`,
      });
    } catch (error) {
      console.error(
        "[competitions:activate-notify]",
        error instanceof Error ? error.message : error
      );
    }
  }

  return started.length;
}

/**
 * اصلاح وضعیت‌های عقب‌مانده هنگام خواندن داده (حداکثر هر ۱۰ ثانیه یک‌بار).
 * نخست مسابقاتی که زمان شروعشان رسیده فعال (ACTIVE) و سپس مسابقات منقضی نهایی
 * می‌شوند؛ نمایش وضعیت به این فراخوانی وابسته نیست و `competitionPhase` همیشه از
 * ساعت سرور محاسبه می‌شود.
 */
export async function refreshCompetitionStatuses(): Promise<number> {
  const now = Date.now();
  if (now - lastSweepAt < SWEEP_MIN_INTERVAL_MS) return 0;
  lastSweepAt = now;
  if (sweepInFlight) return sweepInFlight;
  const task = (async () => {
    const started = await activateStartedCompetitions();
    const finalized = await finalizeExpiredCompetitions();
    return started + finalized;
  })()
    .catch((error) => {
      console.error(
        "[competitions:sweep]",
        error instanceof Error ? error.message : error
      );
      return 0;
    })
    .finally(() => {
      if (sweepInFlight === task) sweepInFlight = null;
    });
  sweepInFlight = task;
  return task;
}

/**
 * زمان‌سنج سراسری سرور (مشابه زمان‌سنج حضور و غیاب).
 * در فرایند Node (`next dev` / `next start`) زنده می‌ماند و مستقل از مرورگر
 * مسابقات منقضی را نهایی می‌کند.
 */
export function ensureCompetitionScheduler(): void {
  if (typeof window !== "undefined") return;
  const globalForCompetitions = globalThis as unknown as {
    inovaCompetitionTimer?: ReturnType<typeof setInterval>;
  };
  if (globalForCompetitions.inovaCompetitionTimer) return;

  const timer = setInterval(() => {
    void refreshCompetitionStatuses();
  }, 30_000);
  timer.unref?.();
  globalForCompetitions.inovaCompetitionTimer = timer;
  void refreshCompetitionStatuses();
}

// ===============================================================
// پایان دستی
// ===============================================================

/**
 * ترمیم خودکار امتیاز مسابقه‌هایی که داوری جاری دارند ولی ردیف امتیاز ندارند
 * (مثلاً داوری‌های ثبت‌شده پیش از فعال‌شدن اتصال گیمیفیکیشن).
 * فقط برای همان مسابقه، فقط با اتصال فعال و فقط در صورت ناسازگاری اجرا می‌شود.
 */
export async function ensureCompetitionScoresCurrent(
  competition: {
    id: number;
    gamificationEnabled: boolean;
    submissions: ReadonlyArray<{ judgments: ReadonlyArray<{ isCurrent: boolean }> }>;
    scores: ReadonlyArray<unknown>;
  },
  actor: { id: number; fullName: string }
): Promise<boolean> {
  if (!competition.gamificationEnabled) return false;
  const currentJudgments = competition.submissions.reduce(
    (total, submission) =>
      total + submission.judgments.filter((judgment) => judgment.isCurrent).length,
    0
  );
  if (currentJudgments === 0 || competition.scores.length >= currentJudgments) return false;
  await syncCompetitionScoresForCompetition(competition.id, actor);
  return true;
}

export interface EndCompetitionOutcome {
  ok: boolean;
  status: number;
  error?: string;
  endedAt?: string;
  alreadyEnded?: boolean;
  previousStatus?: string;
  newStatus?: string;
}

const SCHEDULED_COMPETITION_SELECT = {
  id: true,
  title: true,
  status: true,
  isActive: true,
  isArchived: true,
  startsAt: true,
  endsAt: true,
  endedAt: true,
  organizerId: true,
  createdById: true,
  audienceType: true,
  courseId: true,
} as const;

/**
 * پایان دستی مسابقه با کنترل دسترسی سمت سرور.
 *
 * - ادمین: هر مسابقه‌ای که منتشر شده و هنوز پایان نیافته است.
 * - مدرس: فقط مسابقه‌ای که برگزارکننده/سازنده آن است (همان قاعده مدیریت فعلی).
 * - پایان دوباره ممکن نیست: به‌روزرسانی شرطی روی `endedAt IS NULL` انجام می‌شود.
 * - پاسخ‌ها، امتیازها، رتبه‌ها و سوابق داوری دست نمی‌خورند؛ وضعیت داوری مستقل است.
 */
export async function endCompetitionManually(input: {
  competitionId: number;
  actor: CurrentUser;
  reason?: string;
  now?: Date;
  knownCompetition?: ScheduledCompetition | null;
}): Promise<EndCompetitionOutcome> {
  const now = input.now ?? new Date();
  const competition =
    input.knownCompetition ??
    (await db.competition.findUnique({
      where: { id: input.competitionId },
      select: SCHEDULED_COMPETITION_SELECT,
    }));

  if (!competition) {
    return { ok: false, status: 404, error: "مسابقه پیدا نشد." };
  }
  if (!canManageCompetition(input.actor, competition)) {
    return { ok: false, status: 403, error: "شما به این مسابقه دسترسی ندارید." };
  }
  if (competition.status === "CANCELLED") {
    return {
      ok: false,
      status: 409,
      error: "این مسابقه لغو شده است؛ پایان دستی معنا ندارد.",
    };
  }
  if (competition.isArchived) {
    return {
      ok: false,
      status: 409,
      error: "این مسابقه آرشیو شده است؛ ابتدا آن را از آرشیو خارج کنید.",
    };
  }

  const phase = competitionPhase(competition, now);
  if (phase === "DRAFT") {
    return {
      ok: false,
      status: 409,
      error: "این مسابقه پیش‌نویس است؛ ابتدا آن را منتشر کنید.",
    };
  }
  if (phase === "COMPLETED") {
    return {
      ok: false,
      status: 409,
      error: "این مسابقه قبلاً پایان یافته است.",
      alreadyEnded: true,
    };
  }

  const reason = String(input.reason ?? "").trim().slice(0, 500);

  // به‌روزرسانی شرطی: فقط یک درخواست (خودکار یا دستی) برنده می‌شود
  const updated = await db.competition.updateMany({
    where: { id: competition.id, status: { in: ["SCHEDULED", "ACTIVE"] }, endedAt: null },
    data: {
      status: "COMPLETED",
      endedAt: now,
      endedById: input.actor.id,
      endedByName: input.actor.fullName,
      endSource: "MANUAL",
      endReason: reason,
    },
  });

  if (updated.count === 0) {
    return {
      ok: false,
      status: 409,
      error: "این مسابقه هم‌اکنون پایان یافت؛ عملیات تکراری انجام نشد.",
      alreadyEnded: true,
    };
  }

  await writeCompetitionAudit({
    competitionId: competition.id,
    actor: input.actor,
    action: COMPETITION_MANUAL_END_ACTION,
    details: `عنوان: ${competition.title} — نقش: ${input.actor.role} — وضعیت قبلی: ${competition.status} — وضعیت جدید: COMPLETED — زمان پایان: ${now.toISOString()}${
      reason ? ` — توضیح: ${reason}` : ""
    }`,
  });

  invalidateCompetitionLeaderboardCache();

  try {
    const audience = await competitionAudienceIds(competition);
    if (audience.length > 0) {
      await notifyMany(audience, {
        type: NOTIFICATION_TYPES.COMPETITION_ENDED,
        title: `مسابقه «${competition.title}» به پایان رسید`,
        // زمان پایان واقعی (endedAt) به وقت تهران — نه پایان برنامه‌ریزی‌شده
        body: `زمان ارسال پاسخ به پایان رسید — پایان واقعی: ${formatTehranJalaliDateTime(now)}`,
        href: `/dashboard/competitions/${competition.id}`,
        dedupeBase: `notif:comp-manual-end:${competition.id}`,
      });
    }
  } catch (error) {
    console.error(
      "[competitions:manual-end-notify]",
      error instanceof Error ? error.message : error
    );
  }

  return {
    ok: true,
    status: 200,
    endedAt: now.toISOString(),
    previousStatus: competition.status,
    newStatus: "COMPLETED",
  };
}
