/**
 * هسته گیمیفیکیشن: مقام‌ها، Badgeها، رتبه‌بندی و جدول برترین‌های ماه
 *
 * اصول:
 *  - هیچ آستانه‌ای در کد ثابت نیست؛ همه از پنل ادمین (GamificationRank / GamificationBadge) می‌آید.
 *  - مجموع امتیاز از تکالیف و مسابقات فعال و مثبت‌های کلاس محاسبه می‌شود.
 *  - امتیاز هر تکلیف به ماه ارسال هنرجو تعلق می‌گیرد (monthKey روی StudentScore).
 *  - برای امتیازهای برابر: امتیاز بیشتر ← رسیدن زودتر به امتیاز (createdAt قدیمی‌تر) ← شناسه کوچک‌تر.
 */
import type { Prisma } from "@prisma/client";
import { cache } from "react";
import { db } from "@/lib/db";
import { notify, NOTIFICATION_TYPES } from "@/lib/notifications";
import { monthKeyOf } from "@/lib/validation";

export const SETTINGS_PASS_PERCENT = "gamification.passPercent";
export const SETTINGS_TIE_BREAK = "gamification.tieBreak";
export const TIE_BREAK_RULE = "score_desc_first_score_asc_id_asc";

// ---------- کش کوتاه‌مدت رتبه‌بندی (آپدیت ۱۲) ----------
//
// محاسبه رتبه‌بندی یک تجمیع کامل روی StudentScore و CompetitionScore است و
// تکرار آن در هر بازدید داشبورد/پیشرفت/نشان‌ها نقطه داغ اصلی بود. این کش فقط
// نتیجهٔ همان تجمیع را نگه می‌دارد؛ قاعدهٔ مرتب‌سازی و شکست تساوی دست‌نخورده
// است و هر تغییر امتیاز، کش را فوراً باطل می‌کند.
//
//  - invalidateGamificationCaches(): ابطال صریح پس از هر نوشتن امتیاز/مسابقه
//  - TTL کوتاه: پشتیبان برای تغییرهای خارج از این فرایند (چند-نمونه‌ای)

const RANKING_CACHE_TTL_MS = 5000;

interface RankingCacheEntry<T> {
  value: T;
  expiresAt: number;
}

const rankingCache = new Map<string, RankingCacheEntry<unknown>>();
const rankingInFlight = new Map<string, Promise<unknown>>();

/** ابطال فوری کش‌های رتبه‌بندی — پس از هر تغییر در امتیازها فراخوانی می‌شود */
let rankingVersion = 0;
export function invalidateGamificationCaches(): void {
  rankingVersion++;
  rankingCache.clear();
  rankingInFlight.clear();
}

function readRankingCache<T>(key: string): T | null {
  const entry = rankingCache.get(key) as RankingCacheEntry<T> | undefined;
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    rankingCache.delete(key);
    return null;
  }
  return entry.value;
}

function writeRankingCache<T>(key: string, value: T): void {
  rankingCache.set(key, { value, expiresAt: Date.now() + RANKING_CACHE_TTL_MS });
}

/** محاسبهٔ یک‌باره با اشتراک درخواست‌های هم‌زمان (single-flight) */
async function withRankingCache<T>(key: string, factory: () => Promise<T>): Promise<T> {
  const cachedValue = readRankingCache<T>(key);
  if (cachedValue !== null) return cachedValue;

  const running = rankingInFlight.get(key) as Promise<T> | undefined;
  if (running) return running;

  const task = factory()
    .then((value) => {
      if (rankingInFlight.get(key) === task) writeRankingCache(key, value);
      return value;
    })
    .finally(() => {
      if (rankingInFlight.get(key) === task) rankingInFlight.delete(key);
    });
  rankingInFlight.set(key, task);
  return task;
}

function rankingCacheKey(scope: string, ...parts: Array<string | number>): string {
  return [scope, ...parts].join(":");
}

export interface RankInfo {
  id: number;
  title: string;
  minScore: number;
  color: string;
  sortOrder: number;
}

const DEFAULT_RANKS: Array<Omit<RankInfo, "id">> = [
  { title: "تازه‌وارد", minScore: 0, color: "slate", sortOrder: 1 },
  { title: "برنزی", minScore: 100, color: "amber", sortOrder: 2 },
  { title: "نقره‌ای", minScore: 300, color: "slate", sortOrder: 3 },
  { title: "طلایی", minScore: 600, color: "yellow", sortOrder: 4 },
  { title: "پلاتینیوم", minScore: 1000, color: "cyan", sortOrder: 5 },
  { title: "الماسی", minScore: 1500, color: "violet", sortOrder: 6 },
];

const DEFAULT_BADGES = [
  { code: "RANK_NEWCOMER", title: "تازه‌وارد", description: "شروع مسیر یادگیری در اینوا", kind: "SCORE_RANK", threshold: 0, repeatable: false, sortOrder: 1 },
  { code: "RANK_BRONZE", title: "برنزی", description: "کسب ۱۰۰ امتیاز", kind: "SCORE_RANK", threshold: 100, repeatable: false, sortOrder: 2 },
  { code: "RANK_SILVER", title: "نقره‌ای", description: "کسب ۳۰۰ امتیاز", kind: "SCORE_RANK", threshold: 300, repeatable: false, sortOrder: 3 },
  { code: "RANK_GOLD", title: "طلایی", description: "کسب ۶۰۰ امتیاز", kind: "SCORE_RANK", threshold: 600, repeatable: false, sortOrder: 4 },
  { code: "RANK_PLATINUM", title: "پلاتینیوم", description: "کسب ۱۰۰۰ امتیاز", kind: "SCORE_RANK", threshold: 1000, repeatable: false, sortOrder: 5 },
  { code: "RANK_DIAMOND", title: "الماسی", description: "کسب ۱۵۰۰ امتیاز", kind: "SCORE_RANK", threshold: 1500, repeatable: false, sortOrder: 6 },
  { code: "SUCCESS_FIRST", title: "اولین تکلیف موفق", description: "ارزیابی مثبت اولین تکلیف", kind: "SUCCESS_COUNT", threshold: 1, repeatable: false, sortOrder: 10 },
  { code: "SUCCESS_5", title: "۵ تکلیف موفق", description: "ارزیابی مثبت ۵ تکلیف", kind: "SUCCESS_COUNT", threshold: 5, repeatable: false, sortOrder: 11 },
  { code: "SUCCESS_10", title: "۱۰ تکلیف موفق", description: "ارزیابی مثبت ۱۰ تکلیف", kind: "SUCCESS_COUNT", threshold: 10, repeatable: false, sortOrder: 12 },
  { code: "MONTHLY_TOP", title: "هنرجوی برتر ماه", description: "رتبه اول امتیاز ماه در سامانه", kind: "MONTHLY_TOP", threshold: 1, repeatable: true, sortOrder: 20 },
  { code: "COURSE_TOP", title: "رتبه اول دوره", description: "کسب رتبه اول امتیاز در یک دوره", kind: "COURSE_TOP", threshold: 1, repeatable: true, sortOrder: 21 },
];

let defaultsEnsured = false;
let ensureInFlight: Promise<void> | null = null;

/** نشانگر دائمی Seed — از ایجاد تکراری مقام‌ها در چند فرایند جلوگیری می‌کند */
const SEED_MARKER = "gamification.seeded.v1";

async function ensureSettingKeys(): Promise<void> {
  for (const [key, value] of [
    [SETTINGS_PASS_PERCENT, "50"],
    [SETTINGS_TIE_BREAK, TIE_BREAK_RULE],
  ] as const) {
    await db.appSetting.upsert({ where: { key }, create: { key, value }, update: {} });
  }
}

async function seedDefaults(): Promise<void> {
  // نشانگر دائمی: Seed اولیه فقط یک‌بار در عمر دیتابیس انجام می‌شود
  const existingMarker = await db.appSetting.findUnique({
    where: { key: SEED_MARKER },
    select: { key: true },
  });

  if (existingMarker) {
    await ensureSettingKeys();
    return;
  }

  // فقط یک فرایند/درخواست مجاز به Seed اولیه است (کلید یکتای AppSetting)
  let acquired = false;
  try {
    await db.appSetting.create({
      data: { key: SEED_MARKER, value: new Date().toISOString() },
    });
    acquired = true;
  } catch {
    // فرایند دیگری همین لحظه Seed را آغاز کرده است
  }

  if (acquired) {
    const [rankCount, badgeCount] = await Promise.all([
      db.gamificationRank.count(),
      db.gamificationBadge.count(),
    ]);
    if (rankCount === 0) {
      await db.gamificationRank.createMany({
        data: DEFAULT_RANKS.map((r) => ({
          title: r.title,
          minScore: r.minScore,
          color: r.color,
          sortOrder: r.sortOrder,
        })),
      });
    }
    if (badgeCount === 0) {
      await db.gamificationBadge.createMany({ data: DEFAULT_BADGES });
    }
  }

  await ensureSettingKeys();
}

/** ایجاد پیش‌فرض مقام‌ها/Badgeها/تنظیمات در صورت نبود (سازگار با دیتابیس‌های موجود) */
export async function ensureGamificationDefaults(): Promise<void> {
  if (defaultsEnsured) return;
  // Single-flight: درخواست‌های هم‌زمان یک فرایند، Seed را تکرار نمی‌کنند
  if (!ensureInFlight) {
    ensureInFlight = seedDefaults()
      .catch((error) => {
        console.error("[gamification:defaults]", error instanceof Error ? error.message : error);
      })
      .finally(() => {
        defaultsEnsured = true;
        ensureInFlight = null;
      });
  }
  await ensureInFlight;
}

// ---------- خواندن تنظیمات ----------

/** درصد قبولی — یک کوئری در هر درخواست (React cache) */
export const getPassPercent = cache(async (): Promise<number> => {
  await ensureGamificationDefaults();
  const row = await db.appSetting.findUnique({ where: { key: SETTINGS_PASS_PERCENT } });
  const value = Number(row?.value ?? 50);
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : 50;
});

/** مقام‌های فعال — یک کوئری در هر درخواست (React cache) */
export const getRanks = cache(async (): Promise<RankInfo[]> => {
  await ensureGamificationDefaults();
  const rows = await db.gamificationRank.findMany({
    where: { isActive: true },
    orderBy: [{ minScore: "asc" }, { sortOrder: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    minScore: r.minScore,
    color: r.color,
    sortOrder: r.sortOrder,
  }));
});

export function rankForScore(ranks: RankInfo[], score: number): RankInfo | null {
  let found: RankInfo | null = null;
  for (const rank of ranks) {
    if (score >= rank.minScore) found = rank;
  }
  return found ?? ranks[0] ?? null;
}

export interface RankProgress {
  current: RankInfo | null;
  next: RankInfo | null;
  percent: number;
  remaining: number;
}

export function rankProgress(ranks: RankInfo[], score: number): RankProgress {
  const current = rankForScore(ranks, score);
  const next = ranks.find((r) => r.minScore > score) ?? null;
  if (!next) return { current, next: null, percent: 100, remaining: 0 };
  const base = current?.minScore ?? 0;
  const span = next.minScore - base;
  const percent = span <= 0 ? 100 : Math.min(100, Math.max(0, ((score - base) / span) * 100));
  return { current, next, percent, remaining: Math.max(0, next.minScore - score) };
}

// ---------- محاسبه امتیازها ----------

export interface RankedTotal {
  studentId: number;
  score: number;
  firstAt: Date;
  rank: number;
}

/** امتیازهای کلاسی جدا از تعداد، میانگین و درصد موفقیت تکالیف محاسبه می‌شوند. */
async function positiveTotals(where: Prisma.AttendancePositiveWhereInput) {
  const rows = await db.attendancePositive.groupBy({
    by: ["studentId", "courseId", "groupId", "monthKey"],
    where,
    _sum: { score: true },
    _min: { createdAt: true },
  });
  return rows.map(({ _sum, _min, ...scope }) => ({
    ...scope,
    score: _sum.score ?? 0,
    createdAt: _min.createdAt!,
  }));
}

async function extraTotals(filter: {
  courseId?: number | null;
  monthKey?: string;
  groupId?: number | null;
} = {}): Promise<Map<number, { score: number; firstAt: Date }>> {
  const where = {
      ...(filter.courseId != null ? { courseId: filter.courseId } : {}),
      ...(filter.monthKey ? { monthKey: filter.monthKey } : {}),
      ...(filter.groupId != null ? { groupId: filter.groupId } : {}),
  };
  const [competition, positives] = await Promise.all([
    db.competitionScore.findMany({
      where: { ...where, isActive: true },
      select: { studentId: true, score: true, createdAt: true },
    }),
    positiveTotals(where),
  ]);
  const rows = [...competition, ...positives];
  const map = new Map<number, { score: number; firstAt: Date }>();
  for (const row of rows) {
    const current = map.get(row.studentId) ?? { score: 0, firstAt: row.createdAt };
    current.score += row.score;
    if (row.createdAt.getTime() < current.firstAt.getTime()) current.firstAt = row.createdAt;
    map.set(row.studentId, current);
  }
  return map;
}

/** ادغام امتیاز مسابقات با امتیاز تکالیف و رتبه‌بندی مجدد */
function mergeTotals(
  base: Array<{ studentId: number; score: number; firstAt: Date }>,
  extra: Map<number, { score: number; firstAt: Date }>
): RankedTotal[] {
  const merged = new Map<number, { studentId: number; score: number; firstAt: Date }>();
  for (const row of base) {
    merged.set(row.studentId, { ...row });
  }
  for (const [studentId, value] of extra) {
    const current = merged.get(studentId);
    if (current) {
      current.score += value.score;
      if (value.firstAt.getTime() < current.firstAt.getTime()) current.firstAt = value.firstAt;
    } else {
      merged.set(studentId, { studentId, score: value.score, firstAt: value.firstAt });
    }
  }
  return sortAndRank([...merged.values()]);
}

function sortAndRank(
  rows: Array<{ studentId: number; score: number; firstAt: Date }>
): RankedTotal[] {
  const sorted = [...rows].sort(
    (a, b) =>
      b.score - a.score ||
      a.firstAt.getTime() - b.firstAt.getTime() ||
      a.studentId - b.studentId
  );
  return sorted.map((row, index) => ({ ...row, rank: index + 1 }));
}

async function computeOverallRankingUncached(): Promise<RankedTotal[]> {
  const [grouped, competition] = await Promise.all([
    db.studentScore.groupBy({
      by: ["studentId"],
      where: { isActive: true },
      _sum: { score: true },
      _min: { createdAt: true },
    }),
    extraTotals(),
  ]);
  return mergeTotals(
    grouped.map((g) => ({
      studentId: g.studentId,
      score: g._sum.score ?? 0,
      firstAt: g._min.createdAt ?? new Date(0),
    })),
    competition
  );
}

/** رتبه‌بندی کلی همه هنرجویان بر اساس مجموع امتیازهای فعال (کش‌شده) */
export async function computeOverallRanking(): Promise<RankedTotal[]> {
  return withRankingCache(rankingCacheKey("overall"), computeOverallRankingUncached);
}

/**
 * رتبه‌بندی هم‌زمان چند دوره با یک کوئری تجمیعی.
 * جدا کردن آن از computeCourseRanking از N+1 در صفحاتی که چند دوره را
 * نمایش می‌دهند (کارنامه، نشان‌ها، داشبورد) جلوگیری می‌کند.
 */
async function computeCourseRankingsUncached(
  courseIds: number[]
): Promise<Map<number, RankedTotal[]>> {
  const unique = Array.from(new Set(courseIds));
  const result = new Map<number, RankedTotal[]>();
  if (unique.length === 0) return result;

  const [grouped, competitionRows, positives] = await Promise.all([
    db.studentScore.groupBy({
      by: ["courseId", "studentId"],
      where: { isActive: true, courseId: { in: unique } },
      _sum: { score: true },
      _min: { createdAt: true },
    }),
    db.competitionScore.findMany({
      where: { isActive: true, courseId: { in: unique } },
      select: { courseId: true, studentId: true, score: true, createdAt: true },
    }),
    positiveTotals({ courseId: { in: unique } }),
  ]);

  const perCourse = new Map<number, Map<number, { studentId: number; score: number; firstAt: Date }>>();
  for (const courseId of unique) perCourse.set(courseId, new Map());

  for (const row of grouped) {
    const bucket = perCourse.get(row.courseId);
    if (!bucket) continue;
    bucket.set(row.studentId, {
      studentId: row.studentId,
      score: row._sum.score ?? 0,
      firstAt: row._min.createdAt ?? new Date(0),
    });
  }
  for (const row of [...competitionRows, ...positives]) {
    if (row.courseId === null) continue;
    const bucket = perCourse.get(row.courseId);
    if (!bucket) continue;
    const current = bucket.get(row.studentId);
    if (current) {
      current.score += row.score;
      if (row.createdAt.getTime() < current.firstAt.getTime()) current.firstAt = row.createdAt;
    } else {
      bucket.set(row.studentId, {
        studentId: row.studentId,
        score: row.score,
        firstAt: row.createdAt,
      });
    }
  }

  for (const [courseId, bucket] of perCourse) {
    result.set(courseId, sortAndRank(Array.from(bucket.values())));
  }
  return result;
}

/** رتبه‌بندی چند دوره با استفاده از کش (فقط دوره‌های محاسبه‌نشده یک‌جا خوانده می‌شوند) */
export async function computeCourseRankings(
  courseIds: number[]
): Promise<Map<number, RankedTotal[]>> {
  const unique = Array.from(new Set(courseIds));
  const result = new Map<number, RankedTotal[]>();
  const missing: number[] = [];

  for (const courseId of unique) {
    const hit = readRankingCache<RankedTotal[]>(rankingCacheKey("course", courseId));
    if (hit !== null) result.set(courseId, hit);
    else missing.push(courseId);
  }

  if (missing.length > 0) {
    const version = rankingVersion;
    const computed = await computeCourseRankingsUncached(missing);
    for (const courseId of missing) {
      const ranking = computed.get(courseId) ?? [];
      if (version === rankingVersion) writeRankingCache(rankingCacheKey("course", courseId), ranking);
      result.set(courseId, ranking);
    }
  }
  return result;
}

/**
 * رتبه‌بندی گروهی (آپدیت ۲۵): رتبه هر هنرجو فقط بین هم‌گروهی‌هایش محاسبه می‌شود.
 * منبع امتیاز همان StudentScore/CompetitionScore فعال با groupId است.
 */
async function computeGroupRankingsUncached(
  groupIds: number[]
): Promise<Map<number, RankedTotal[]>> {
  const unique = Array.from(new Set(groupIds));
  const result = new Map<number, RankedTotal[]>();
  if (unique.length === 0) return result;

  // آپدیت ۲۶ — امتیاز مسابقات هم منبع رتبه گروهی است؛ هر ردیف به گروه خودش
  const [grouped, competitionRows, positives] = await Promise.all([
    db.studentScore.groupBy({
      by: ["groupId", "studentId"],
      where: { isActive: true, groupId: { in: unique } },
      _sum: { score: true },
      _min: { createdAt: true },
    }),
    db.competitionScore.findMany({
      where: { isActive: true, groupId: { in: unique } },
      select: { groupId: true, studentId: true, score: true, createdAt: true },
    }),
    positiveTotals({ groupId: { in: unique } }),
  ]);

  const perGroup = new Map<number, Map<number, { studentId: number; score: number; firstAt: Date }>>();
  for (const groupId of unique) perGroup.set(groupId, new Map());

  for (const row of grouped) {
    if (row.groupId === null) continue;
    const bucket = perGroup.get(row.groupId);
    if (!bucket) continue;
    bucket.set(row.studentId, {
      studentId: row.studentId,
      score: row._sum.score ?? 0,
      firstAt: row._min.createdAt ?? new Date(0),
    });
  }

  for (const row of [...competitionRows, ...positives]) {
    if (row.groupId === null) continue;
    const bucket = perGroup.get(row.groupId);
    if (!bucket) continue;
    const current = bucket.get(row.studentId);
    if (current) {
      current.score += row.score;
      if (row.createdAt.getTime() < current.firstAt.getTime()) current.firstAt = row.createdAt;
    } else {
      bucket.set(row.studentId, {
        studentId: row.studentId,
        score: row.score,
        firstAt: row.createdAt,
      });
    }
  }

  for (const [groupId, bucket] of perGroup) {
    result.set(groupId, sortAndRank(Array.from(bucket.values())));
  }
  return result;
}

/** رتبه‌بندی گروهی با کش کوتاه‌مدت */
export async function computeGroupRankings(
  groupIds: number[]
): Promise<Map<number, RankedTotal[]>> {
  const unique = Array.from(new Set(groupIds));
  const result = new Map<number, RankedTotal[]>();
  const missing: number[] = [];

  for (const groupId of unique) {
    const hit = readRankingCache<RankedTotal[]>(rankingCacheKey("group", groupId));
    if (hit !== null) result.set(groupId, hit);
    else missing.push(groupId);
  }

  if (missing.length > 0) {
    const version = rankingVersion;
    const computed = await computeGroupRankingsUncached(missing);
    for (const groupId of missing) {
      const ranking = computed.get(groupId) ?? [];
      if (version === rankingVersion) writeRankingCache(rankingCacheKey("group", groupId), ranking);
      result.set(groupId, ranking);
    }
  }
  return result;
}

/** پنج نفر برتر چند گروه با یک کوئری نام (بدون N+1) */
export async function getGroupLeaderboards(
  groupIds: number[],
  limit = 5
): Promise<Map<number, LeaderRow[]>> {
  const unique = Array.from(new Set(groupIds));
  const result = new Map<number, LeaderRow[]>();
  if (unique.length === 0) return result;

  const [rankings, ranks] = await Promise.all([computeGroupRankings(unique), getRanks()]);
  const tops = unique.map((groupId) => ({
    groupId,
    rows: (rankings.get(groupId) ?? []).slice(0, limit),
  }));
  const ids = Array.from(new Set(tops.flatMap((top) => top.rows.map((row) => row.studentId))));
  const users = ids.length
    ? await db.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, fullName: true },
      })
    : [];
  const nameById = new Map(users.map((u) => [u.id, u.fullName]));
  for (const top of tops) {
    result.set(top.groupId, toLeaderRowsFromRanking(top.rows, nameById, ranks));
  }
  return result;
}

/** رتبه‌بندی هنرجویان یک دوره (کش‌شده) */
export async function computeCourseRanking(courseId: number): Promise<RankedTotal[]> {
  return withRankingCache(rankingCacheKey("course", courseId), async () => {
    const computed = await computeCourseRankingsUncached([courseId]);
    return computed.get(courseId) ?? [];
  });
}

export async function getStudentTotalScore(studentId: number): Promise<number> {
  const [agg, competition, positives] = await Promise.all([
    db.studentScore.aggregate({
      where: { studentId, isActive: true },
      _sum: { score: true },
    }),
    db.competitionScore.aggregate({
      where: { studentId, isActive: true },
      _sum: { score: true },
    }),
    db.attendancePositive.aggregate({ where: { studentId }, _sum: { score: true } }),
  ]);
  return (agg._sum.score ?? 0) + (competition._sum.score ?? 0) + (positives._sum.score ?? 0);
}

export interface MonthlyTotal {
  studentId: number;
  score: number;
  rank: number;
  studentName: string;
}

/** هستهٔ محاسبهٔ امتیاز و رتبه ماهانه — بر اساس ماه ارسال تکالیف (بدون خواندن نام) */
async function computeMonthlyRankingCore(
  monthKey: string,
  courseId?: number | null
): Promise<RankedTotal[]> {
  return withRankingCache(rankingCacheKey("month", monthKey, courseId ?? 0), async () => {
    const [grouped, competition] = await Promise.all([
      db.studentScore.groupBy({
        by: ["studentId"],
        where: {
          isActive: true,
          monthKey,
          ...(courseId ? { courseId } : {}),
        },
        _sum: { score: true },
        _min: { createdAt: true },
      }),
      extraTotals({ monthKey, courseId: courseId ?? null }),
    ]);
    return mergeTotals(
      grouped.map((g) => ({
        studentId: g.studentId,
        score: g._sum.score ?? 0,
        firstAt: g._min.createdAt ?? new Date(0),
      })),
      competition
    );
  });
}

/** افزودن نام هنرجویان به رتبه‌بندی — فقط برای ردیف‌های لازم */
async function attachStudentNames(
  rows: RankedTotal[],
  limit = rows.length
): Promise<MonthlyTotal[]> {
  const slice = limit >= rows.length ? rows : rows.slice(0, limit);
  if (slice.length === 0) return [];
  const names = await db.user.findMany({
    where: { id: { in: slice.map((row) => row.studentId) } },
    select: { id: true, fullName: true },
  });
  const nameById = new Map(names.map((n) => [n.id, n.fullName]));
  return slice.map((r) => ({
    studentId: r.studentId,
    score: r.score,
    rank: r.rank,
    studentName: nameById.get(r.studentId) ?? "هنرجو",
  }));
}

/** امتیاز و رتبه ماهانه (کش‌شده) — نام هنرجویان فقط به اندازهٔ خواسته‌شده خوانده می‌شود */
export async function computeMonthlyRanking(
  monthKey: string,
  courseId?: number | null,
  limit?: number
): Promise<MonthlyTotal[]> {
  const ranked = await computeMonthlyRankingCore(monthKey, courseId);
  return attachStudentNames(ranked, limit ?? ranked.length);
}

// ---------- جدول‌های برترین‌ها ----------

export interface LeaderRow {
  studentId: number;
  studentName: string;
  score: number;
  rank: number;
  rankTitle: string;
}

/** ساخت ردیف جدول برترین‌ها از رتبه‌بندی خام (تابع خالص) */
function toLeaderRowsFromRanking(
  rows: RankedTotal[],
  nameById: Map<number, string>,
  ranks: RankInfo[]
): LeaderRow[] {
  return rows.map((row) => ({
    studentId: row.studentId,
    studentName: nameById.get(row.studentId) ?? "هنرجو",
    score: row.score,
    rank: row.rank,
    rankTitle: rankForScore(ranks, row.score)?.title ?? "—",
  }));
}

/** پنج نفر برتر کل سامانه (زنده از امتیازهای فعال) */
export async function getOverallLeaderboard(limit = 5): Promise<LeaderRow[]> {
  const [ranking, ranks] = await Promise.all([computeOverallRanking(), getRanks()]);
  const top = ranking.slice(0, limit);
  const users = await db.user.findMany({
    where: { id: { in: top.map((r) => r.studentId) } },
    select: { id: true, fullName: true },
  });
  const nameById = new Map(users.map((u) => [u.id, u.fullName]));
  return top.map((r) => ({
    studentId: r.studentId,
    studentName: nameById.get(r.studentId) ?? "هنرجو",
    score: r.score,
    rank: r.rank,
    rankTitle: rankForScore(ranks, r.score)?.title ?? "—",
  }));
}

/** پنج نفر برتر چند دوره با یک کوئری نام (بدون N+1) */
export async function getCourseLeaderboards(
  courseIds: number[],
  limit = 5
): Promise<Map<number, LeaderRow[]>> {
  const unique = Array.from(new Set(courseIds));
  const result = new Map<number, LeaderRow[]>();
  if (unique.length === 0) return result;

  const [rankings, ranks] = await Promise.all([computeCourseRankings(unique), getRanks()]);
  const tops = unique.map((courseId) => ({
    courseId,
    rows: (rankings.get(courseId) ?? []).slice(0, limit),
  }));
  const ids = Array.from(new Set(tops.flatMap((top) => top.rows.map((row) => row.studentId))));
  const users = ids.length
    ? await db.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, fullName: true },
      })
    : [];
  const nameById = new Map(users.map((u) => [u.id, u.fullName]));
  for (const top of tops) {
    result.set(top.courseId, toLeaderRowsFromRanking(top.rows, nameById, ranks));
  }
  return result;
}

/** پنج نفر برتر یک دوره */
export async function getCourseLeaderboard(courseId: number, limit = 5): Promise<LeaderRow[]> {
  const boards = await getCourseLeaderboards([courseId], limit);
  return boards.get(courseId) ?? [];
}

export interface MonthlyLeaderboardRequest {
  scope: "GLOBAL" | "COURSE";
  courseId: number | null;
}

function monthlyLeaderboardKey(scope: string, courseId: number | null): string {
  return `${scope}:${courseId ?? 0}`;
}

/**
 * برترین‌های ماه برای چند دامنه با یک کوئری snapshot.
 * ابتدا snapshot ذخیره‌شده؛ فقط برای دامنه‌های بدون snapshot محاسبهٔ زنده انجام می‌شود.
 */
export async function getMonthlyLeaderboards(
  requests: MonthlyLeaderboardRequest[],
  monthKey: string,
  limit = 5
): Promise<Map<string, LeaderRow[]>> {
  const result = new Map<string, LeaderRow[]>();
  const unique = new Map<string, MonthlyLeaderboardRequest>();
  for (const request of requests) {
    unique.set(monthlyLeaderboardKey(request.scope, request.courseId), request);
  }
  if (unique.size === 0) return result;

  const ranks = await getRanks();
  const courseIds = Array.from(unique.values())
    .map((request) => request.courseId)
    .filter((value): value is number => value !== null);

  const stored = await db.monthlyLeaderboard.findMany({
    where: {
      monthKey,
      OR: [
        { scope: "GLOBAL" },
        ...(courseIds.length > 0 ? [{ scope: "COURSE", courseId: { in: courseIds } }] : []),
      ],
    },
    orderBy: { rank: "asc" },
  });

  const storedByScope = new Map<string, LeaderRow[]>();
  for (const row of stored) {
    const key = monthlyLeaderboardKey(row.scope, row.courseId);
    if (!unique.has(key)) continue;
    const rows = storedByScope.get(key) ?? [];
    // ردیف‌ها به ترتیب rank می‌آیند، پس اولین `limit` مورد، همان پنج نفر برتر است
    if (rows.length >= limit) continue;
    rows.push({
      studentId: row.studentId,
      studentName: row.studentName,
      score: row.score,
      rank: row.rank,
      rankTitle: rankForScore(ranks, row.score)?.title ?? "—",
    });
    storedByScope.set(key, rows);
  }

  const fallback: Array<{ key: string; rows: RankedTotal[] }> = [];
  await Promise.all(
    Array.from(unique.entries()).map(async ([key, request]) => {
      const rows = storedByScope.get(key);
      if (rows && rows.length > 0) {
        result.set(key, rows);
        return;
      }
      const ranked = await computeMonthlyRankingCore(monthKey, request.courseId);
      fallback.push({ key, rows: ranked.slice(0, limit) });
    })
  );

  if (fallback.length > 0) {
    const ids = Array.from(
      new Set(fallback.flatMap((item) => item.rows.map((row) => row.studentId)))
    );
    const users = ids.length
      ? await db.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, fullName: true },
        })
      : [];
    const nameById = new Map(users.map((u) => [u.id, u.fullName]));
    for (const item of fallback) {
      result.set(item.key, toLeaderRowsFromRanking(item.rows, nameById, ranks));
    }
  }

  return result;
}

/** هستهٔ رتبه‌بندی ماهانه در سطح گروه */
async function computeMonthlyGroupRankingCore(
  monthKey: string,
  groupId: number
): Promise<RankedTotal[]> {
  return withRankingCache(rankingCacheKey("monthgroup", monthKey, groupId), async () => {
    const [grouped, competition] = await Promise.all([
      db.studentScore.groupBy({
        by: ["studentId"],
        where: { isActive: true, monthKey, groupId },
        _sum: { score: true },
        _min: { createdAt: true },
      }),
      // آپدیت ۲۶ — امتیاز مسابقات همان گروه در همان ماه
      extraTotals({ monthKey, groupId }),
    ]);
    return mergeTotals(
      grouped.map((g) => ({
        studentId: g.studentId,
        score: g._sum.score ?? 0,
        firstAt: g._min.createdAt ?? new Date(0),
      })),
      competition
    );
  });
}

/** برترین‌های ماه چند گروه با یک کوئری نام */
export async function getMonthlyGroupLeaderboards(
  groupIds: number[],
  monthKey: string,
  limit = 5
): Promise<Map<number, LeaderRow[]>> {
  const unique = Array.from(new Set(groupIds));
  const result = new Map<number, LeaderRow[]>();
  if (unique.length === 0) return result;

  const ranks = await getRanks();
  const tops = await Promise.all(
    unique.map(async (groupId) => ({
      groupId,
      rows: (await computeMonthlyGroupRankingCore(monthKey, groupId)).slice(0, limit),
    }))
  );
  const ids = Array.from(new Set(tops.flatMap((top) => top.rows.map((row) => row.studentId))));
  const users = ids.length
    ? await db.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, fullName: true },
      })
    : [];
  const nameById = new Map(users.map((u) => [u.id, u.fullName]));
  for (const top of tops) {
    result.set(top.groupId, toLeaderRowsFromRanking(top.rows, nameById, ranks));
  }
  return result;
}

/**
 * برترین‌های ماه برای یک دامنه (سازگار با فراخوانی‌های قبلی).
 * courseId=null یعنی جدول کلی سامانه.
 */
export async function getMonthlyLeaderboard(
  scope: "GLOBAL" | "COURSE",
  courseId: number | null,
  monthKey: string,
  limit = 5
): Promise<LeaderRow[]> {
  const boards = await getMonthlyLeaderboards([{ scope, courseId }], monthKey, limit);
  return boards.get(monthlyLeaderboardKey(scope, courseId)) ?? [];
}

/** بازسازی snapshot جدول‌های ماهانه + اعطای Badge برترین ماه */
export async function rebuildMonthlyLeaderboards(monthKey: string): Promise<void> {
  await ensureGamificationDefaults();
  // snapshot باید از دادهٔ تازهٔ همین لحظه ساخته شود، نه از کش قبلی
  invalidateGamificationCaches();
  try {
    const [globalRanking, perCourse, competitionRows, positives] = await Promise.all([
      computeMonthlyRankingCore(monthKey),
      db.studentScore.groupBy({
        by: ["courseId", "studentId"],
        where: { isActive: true, monthKey },
        _sum: { score: true },
        _min: { createdAt: true },
      }),
      db.competitionScore.findMany({
        where: { isActive: true, monthKey, courseId: { not: null } },
        select: { courseId: true, studentId: true, score: true, createdAt: true },
      }),
      positiveTotals({ monthKey }),
    ]);

    const globalTop = globalRanking.slice(0, 10);

    // ادغام امتیاز تکالیف و مسابقات به تفکیک دوره (بدون رکورد تکراری برای یک هنرجو)
    const byCourse = new Map<number, Map<number, { score: number; firstAt: Date }>>();
    const addCourseRow = (
      courseId: number,
      studentId: number,
      score: number,
      firstAt: Date
    ) => {
      const perStudent = byCourse.get(courseId) ?? new Map();
      const current = perStudent.get(studentId) ?? { score: 0, firstAt };
      current.score += score;
      if (firstAt.getTime() < current.firstAt.getTime()) current.firstAt = firstAt;
      perStudent.set(studentId, current);
      byCourse.set(courseId, perStudent);
    };

    for (const row of perCourse) {
      addCourseRow(
        row.courseId,
        row.studentId,
        row._sum.score ?? 0,
        row._min.createdAt ?? new Date(0)
      );
    }
    for (const row of [...competitionRows, ...positives]) {
      if (row.courseId === null) continue;
      addCourseRow(row.courseId, row.studentId, row.score, row.createdAt);
    }

    const courseTops: Array<{ courseId: number; ranked: RankedTotal[] }> = [];
    for (const [courseId, perStudent] of byCourse) {
      const rows = Array.from(perStudent.entries()).map(([studentId, value]) => ({
        studentId,
        score: value.score,
        firstAt: value.firstAt,
      }));
      courseTops.push({ courseId, ranked: sortAndRank(rows).slice(0, 10) });
    }

    // نام فقط برای ردیف‌های snapshot (۱۰ نفر برتر هر دامنه) خوانده می‌شود
    const neededIds = new Set<number>(globalTop.map((row) => row.studentId));
    for (const top of courseTops) {
      for (const row of top.ranked) neededIds.add(row.studentId);
    }
    const names = neededIds.size
      ? await db.user.findMany({
          where: { id: { in: Array.from(neededIds) } },
          select: { id: true, fullName: true },
        })
      : [];
    const nameById = new Map(names.map((n) => [n.id, n.fullName]));

    const globalRows = globalTop.map((row) => ({
      scope: "GLOBAL",
      courseId: 0,
      monthKey,
      studentId: row.studentId,
      studentName: nameById.get(row.studentId) ?? "هنرجو",
      score: row.score,
      rank: row.rank,
    }));

    const courseRows: typeof globalRows = [];
    for (const top of courseTops) {
      for (const row of top.ranked) {
        courseRows.push({
          scope: "COURSE",
          courseId: top.courseId,
          monthKey,
          studentId: row.studentId,
          studentName: nameById.get(row.studentId) ?? "هنرجو",
          score: row.score,
          rank: row.rank,
        });
      }
    }

    await db.$transaction([
      db.monthlyLeaderboard.deleteMany({ where: { monthKey } }),
      db.monthlyLeaderboard.createMany({ data: [...globalRows, ...courseRows] }),
    ]);

    // Badge هنرجوی برتر ماه (قابل دریافت مجدد در ماه‌های دیگر)
    const monthlyBadges = await db.gamificationBadge.findMany({
      where: { kind: "MONTHLY_TOP", isActive: true },
    });
    for (const badge of monthlyBadges) {
      const cutoff = Math.max(1, Math.floor(badge.threshold || 1));
      for (const row of globalRanking.filter((r) => r.rank <= cutoff)) {
        await awardBadgeOnce(row.studentId, badge.id, {
          monthKey,
          dedupeKey: `${badge.code}:month:${monthKey}:s${row.studentId}`,
        });
        await notify({
          userId: row.studentId,
          type: NOTIFICATION_TYPES.MONTHLY_TOP,
          title: `نشان «${badge.title}»`,
          body: `شما در جدول برترین‌های ماه ${monthKey} قرار گرفتید.`,
          href: "/dashboard/progress",
          dedupeKey: `notif:monthly:${monthKey}:b${badge.id}:u${row.studentId}`,
        });
      }
    }
  } catch (error) {
    console.error("[gamification:monthly]", error instanceof Error ? error.message : error);
  }
}

// ---------- Badgeها ----------

async function awardBadgeOnce(
  studentId: number,
  badgeId: number,
  extra: { monthKey?: string; courseId?: number; groupId?: number; dedupeKey: string }
): Promise<boolean> {
  try {
    const existing = await db.studentBadge.findUnique({
      where: { dedupeKey: extra.dedupeKey },
      select: { id: true },
    });
    if (existing) return false;
    await db.studentBadge.create({
      data: {
        studentId,
        badgeId,
        monthKey: extra.monthKey ?? null,
        courseId: extra.courseId ?? null,
        groupId: extra.groupId ?? null,
        dedupeKey: extra.dedupeKey,
      },
    });
    return true;
  } catch {
    // dedupeKey تکراری → Race condition؛ نادیده گرفته می‌شود
    return false;
  }
}

export interface AwardedBadge {
  id: number;
  code: string;
  title: string;
  kind: string;
}

/** اعطای Badgeهای امتیازی و تعداد تکالیف موفق (یک‌باره) */
export async function awardEligibleBadges(studentId: number): Promise<AwardedBadge[]> {
  await ensureGamificationDefaults();
  // پس از هر ارزیابی/اصلاح امتیاز فراخوانی می‌شود؛ رتبه‌های بعدی باید تازه باشند
  invalidateGamificationCaches();
  const [badges, scores, competitionScores, passPercent, total] = await Promise.all([
    db.gamificationBadge.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
    db.studentScore.findMany({
      where: { studentId, isActive: true },
      select: { score: true, maxScore: true },
    }),
    db.competitionScore.findMany({
      where: { studentId, isActive: true },
      select: { score: true, maxScore: true },
    }),
    getPassPercent(),
    getStudentTotalScore(studentId),
  ]);
  const allScores = [...scores, ...competitionScores].map((s) => ({
    score: s.score,
    maxScore: s.maxScore,
  }));

  const successCount = allScores.filter(
    (s) => s.maxScore > 0 && s.score >= (s.maxScore * passPercent) / 100
  ).length;

  const awarded: AwardedBadge[] = [];
  for (const badge of badges) {
    let eligible = false;
    if (badge.kind === "SCORE_RANK") eligible = total >= badge.threshold;
    else if (badge.kind === "SUCCESS_COUNT") eligible = successCount >= badge.threshold;
    else continue; // MONTHLY_TOP و COURSE_TOP در جریان محاسبه خودشان اعطا می‌شوند

    if (!eligible) continue;

    const key = `${badge.code}:total:s${studentId}`;
    const created = await awardBadgeOnce(studentId, badge.id, { dedupeKey: key });
    if (created) {
      awarded.push({ id: badge.id, code: badge.code, title: badge.title, kind: badge.kind });
      await notify({
        userId: studentId,
        type: NOTIFICATION_TYPES.BADGE_EARNED,
        title: `نشان «${badge.title}» دریافت کردید`,
        body: badge.description,
        href: "/dashboard/badges",
        dedupeKey: `notif:badge:${key}`,
      });
      if (badge.kind === "SCORE_RANK" && badge.threshold > 0) {
        await notify({
          userId: studentId,
          type: NOTIFICATION_TYPES.RANK_PROMOTED,
          title: `ارتقا به مقام «${badge.title}»`,
          body: `مجموع امتیاز شما به ${total} رسید.`,
          href: "/dashboard/progress",
          dedupeKey: `notif:rank:${key}`,
        });
      }
    }
  }
  return awarded;
}

/**
 * اعطای Badge رتبه اول دوره — آپدیت ۲۶: رتبه اول هر گروه جداگانه محاسبه می‌شود.
 * اگر دوره گروهی نداشته باشد، رفتار قبلی (سطح دوره) حفظ می‌شود.
 */
export async function syncCourseTopBadges(courseId: number): Promise<void> {
  try {
    await ensureGamificationDefaults();
    invalidateGamificationCaches();

    const [badges, course, groups] = await Promise.all([
      db.gamificationBadge.findMany({ where: { kind: "COURSE_TOP", isActive: true } }),
      db.course.findUnique({ where: { id: courseId }, select: { title: true } }),
      db.courseGroup.findMany({
        where: { courseId },
        select: { id: true, code: true },
        orderBy: [{ letter: "asc" }, { term: "asc" }],
      }),
    ]);
    if (badges.length === 0) return;

    const scopes: Array<{ groupId: number | null; code: string | null; ranking: RankedTotal[] }> = [];
    if (groups.length === 0) {
      scopes.push({ groupId: null, code: null, ranking: await computeCourseRanking(courseId) });
    } else {
      const rankings = await computeGroupRankings(groups.map((group) => group.id));
      for (const group of groups) {
        scopes.push({
          groupId: group.id,
          code: group.code,
          ranking: rankings.get(group.id) ?? [],
        });
      }
    }

    for (const scope of scopes) {
      const top = scope.ranking[0];
      if (!top) continue;
      const scopeLabel = scope.code
        ? `${course?.title ?? ""} - ${scope.code}`
        : `«${course?.title ?? ""}»`;

      for (const badge of badges) {
        const latest = await db.studentBadge.findFirst({
          where: {
            badgeId: badge.id,
            courseId,
            ...(scope.groupId !== null ? { groupId: scope.groupId } : {}),
          },
          orderBy: { awardedAt: "desc" },
        });
        if (latest && latest.studentId === top.studentId) continue;

        const created = await awardBadgeOnce(top.studentId, badge.id, {
          courseId,
          ...(scope.groupId !== null ? { groupId: scope.groupId } : {}),
          dedupeKey: `${badge.code}:course:${courseId}:g${scope.groupId ?? 0}:s${
            top.studentId
          }:${Date.now()}`,
        });
        if (created) {
          await notify({
            userId: top.studentId,
            type: NOTIFICATION_TYPES.BADGE_EARNED,
            title: `نشان «${badge.title}» دریافت کردید`,
            body: scope.code
              ? `شما رتبه اول گروه ${scopeLabel} شدید.`
              : `شما رتبه اول دوره ${scopeLabel} شدید.`,
            href: "/dashboard/badges",
          });
        }
      }
    }
  } catch (error) {
    console.error("[gamification:courseTop]", error instanceof Error ? error.message : error);
  }
}

// ---------- خلاصه پیشرفت هنرجو ----------

export interface CourseProgress {
  courseId: number;
  courseTitle: string;
  score: number;
  rank: number | null;
  totalStudents: number;
  rankTitle: string;
  nextRankTitle: string | null;
  progressPercent: number;
  /** آپدیت ۲۶ — رتبه کارت دوره فقط بین هم‌گروهی‌ها محاسبه می‌شود */
  groupId: number | null;
  groupCode: string | null;
}

export interface StudentOverview {
  totalScore: number;
  rankTitle: string;
  nextRankTitle: string | null;
  progressPercent: number;
  remainingToNext: number;
  overallRank: number | null;
  overallTotalStudents: number;
  monthlyScore: number;
  monthlyRank: number | null;
  monthlyTotalStudents: number;
  submittedCount: number;
  evaluatedCount: number;
  pendingCount: number;
  revisionCount: number;
  successCount: number;
  averageScore: number;
  courses: CourseProgress[];
  months: Array<{ monthKey: string; score: number }>;
  badges: Array<{
    id: number;
    badgeId: number;
    title: string;
    description: string;
    kind: string;
    /** آپدیت ۱۷ — آیکون Badge */
    iconName: string | null;
    iconKey: string | null;
    awardedAt: Date;
    monthKey: string | null;
    courseId: number | null;
    groupId: number | null;
  }>;
}

export async function getStudentOverview(studentId: number): Promise<StudentOverview> {
  await ensureGamificationDefaults();
  const now = new Date();
  const currentMonth = monthKeyOf(now);

  const [
    ranks,
    passPercent,
    scores,
    submissionGroups,
    ranking,
    badges,
    monthlyRanking,
    competitionScores,
    positives,
    enrollmentGroups,
  ] =
    await Promise.all([
      getRanks(),
      getPassPercent(),
      db.studentScore.findMany({
        where: { studentId, isActive: true },
        select: {
          score: true,
          maxScore: true,
          courseId: true,
          monthKey: true,
          course: { select: { title: true } },
        },
      }),
      db.submission.groupBy({
        by: ["status"],
        where: { studentId, assignment: { isArchived: false } },
        _count: { _all: true },
      }),
      computeOverallRanking(),
      db.studentBadge.findMany({
        where: { studentId },
        orderBy: { awardedAt: "desc" },
        include: {
          badge: {
            select: { title: true, description: true, kind: true, iconName: true, iconKey: true },
          },
        },
      }),
      computeMonthlyRankingCore(currentMonth, null),
      db.competitionScore.findMany({
        where: { studentId, isActive: true },
        select: {
          score: true,
          maxScore: true,
          courseId: true,
          monthKey: true,
          competition: { select: { title: true } },
        },
      }),
      positiveTotals({ studentId }),
      // آپدیت ۲۶ — گروه فعال هنرجو در هر دوره برای رتبه‌بندی گروهی کارت‌ها
      db.courseEnrollment.findMany({
        where: { studentId },
        select: { courseId: true, groupId: true, group: { select: { code: true } } },
      }),
    ]);

  const groupByCourse = new Map(
    enrollmentGroups
      .filter((row) => row.groupId !== null)
      .map((row) => [row.courseId, { groupId: row.groupId!, code: row.group?.code ?? null }])
  );

  const extras = [...competitionScores, ...positives];
  const extraCourseIds = Array.from(
    new Set(
      extras
        .map((c) => c.courseId)
        .filter((value): value is number => value !== null)
    )
  );
  const extraCourseTitles =
    extraCourseIds.length > 0
      ? await db.course.findMany({
          where: { id: { in: extraCourseIds } },
          select: { id: true, title: true },
        })
      : [];
  const extraCourseTitleById = new Map(
    extraCourseTitles.map((c) => [c.id, c.title])
  );

  const totalScore =
    scores.reduce((sum, s) => sum + s.score, 0) +
    extras.reduce((sum, s) => sum + s.score, 0);
  const progress = rankProgress(ranks, totalScore);

  const allScoreRows = [...scores, ...competitionScores];
  const successCount = allScoreRows.filter(
    (s) => s.maxScore > 0 && s.score >= (s.maxScore * passPercent) / 100
  ).length;
  const averageScore = allScoreRows.length
    ? allScoreRows.reduce((sum, s) => sum + s.score, 0) / allScoreRows.length
    : 0;

  // امتیاز هر دوره
  const perCourse = new Map<number, { title: string; score: number }>();
  for (const score of scores) {
    const current = perCourse.get(score.courseId) ?? {
      title: score.course.title,
      score: 0,
    };
    current.score += score.score;
    perCourse.set(score.courseId, current);
  }
  // امتیاز مسابقات دوره‌ای نیز در پیشرفت همان دوره نمایش داده می‌شود
  for (const score of extras) {
    if (score.courseId === null) continue;
    const current = perCourse.get(score.courseId) ?? {
      title: extraCourseTitleById.get(score.courseId) ?? "دوره",
      score: 0,
    };
    current.score += score.score;
    perCourse.set(score.courseId, current);
  }

  const courseProgress: CourseProgress[] = [];
  // آپدیت ۲۶ — رتبه هر دوره بین هم‌گروهی‌ها؛ دوره‌های بدون گروه مثل قبل در سطح دوره
  const scopedGroupIds = Array.from(
    new Set(
      Array.from(perCourse.keys())
        .map((courseId) => groupByCourse.get(courseId)?.groupId)
        .filter((value): value is number => typeof value === "number")
    )
  );
  const ungroupedCourseIds = Array.from(perCourse.keys()).filter(
    (courseId) => !groupByCourse.has(courseId)
  );
  const [courseRankings, groupRankings] = await Promise.all([
    computeCourseRankings(ungroupedCourseIds),
    computeGroupRankings(scopedGroupIds),
  ]);
  for (const [courseId, value] of perCourse) {
    const group = groupByCourse.get(courseId) ?? null;
    const courseRanking = group
      ? groupRankings.get(group.groupId) ?? []
      : courseRankings.get(courseId) ?? [];
    const index = courseRanking.findIndex((r) => r.studentId === studentId);
    const courseRankValue = index >= 0 ? courseRanking[index] : null;
    const courseProgressInfo = rankProgress(ranks, value.score);
    courseProgress.push({
      courseId,
      courseTitle: value.title,
      score: value.score,
      rank: courseRankValue ? courseRankValue.rank : null,
      totalStudents: courseRanking.length,
      rankTitle: courseProgressInfo.current?.title ?? "—",
      nextRankTitle: courseProgressInfo.next?.title ?? null,
      progressPercent: courseProgressInfo.percent,
      groupId: group?.groupId ?? null,
      groupCode: group?.code ?? null,
    });
  }
  courseProgress.sort((a, b) => b.score - a.score);

  // روند ماهانه امتیاز (۶ ماه آخر)
  const monthSums = new Map<string, number>();
  for (const score of [...allScoreRows, ...positives]) {
    monthSums.set(score.monthKey, (monthSums.get(score.monthKey) ?? 0) + score.score);
  }
  const months = Array.from(monthSums.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([monthKey, score]) => ({ monthKey, score }));

  const overallIndex = ranking.findIndex((r) => r.studentId === studentId);
  const monthly = monthlyRanking.find((r) => r.studentId === studentId) ?? null;

  let submittedCount = 0;
  let evaluatedCount = 0;
  let pendingCount = 0;
  let revisionCount = 0;
  for (const group of submissionGroups) {
    const count = group._count._all;
    submittedCount += count;
    if (group.status === "EVALUATED") evaluatedCount = count;
    else if (group.status === "SUBMITTED") pendingCount = count;
    else if (group.status === "NEEDS_REVISION") revisionCount = count;
  }

  return {
    totalScore,
    rankTitle: progress.current?.title ?? "—",
    nextRankTitle: progress.next?.title ?? null,
    progressPercent: progress.percent,
    remainingToNext: progress.remaining,
    overallRank: overallIndex >= 0 ? ranking[overallIndex].rank : null,
    overallTotalStudents: ranking.length,
    monthlyScore: monthly?.score ?? 0,
    monthlyRank: monthly?.rank ?? null,
    monthlyTotalStudents: monthlyRanking.length,
    submittedCount,
    evaluatedCount,
    pendingCount,
    revisionCount,
    successCount,
    averageScore: Math.round(averageScore * 10) / 10,
    courses: courseProgress,
    months,
    badges: badges.map((b) => ({
      id: b.id,
      badgeId: b.badgeId,
      title: b.badge.title,
      description: b.badge.description,
      kind: b.badge.kind,
      iconName: b.badge.iconName,
      iconKey: b.badge.iconKey,
      awardedAt: b.awardedAt,
      monthKey: b.monthKey,
      courseId: b.courseId,
      groupId: b.groupId,
    })),
  };
}

/** همگام‌سازی کامل گیمیفیکیشن یک هنرجو پس از ارزیابی */
export async function syncStudentGamification(studentId: number): Promise<void> {
  await awardEligibleBadges(studentId);
}
