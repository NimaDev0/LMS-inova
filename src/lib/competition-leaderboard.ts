/**
 * آپدیت ۰۹ — لیدربورد اختصاصی مسابقات
 *
 * منبع داده: نتایج واقعی داوری مسابقات در جدول CompetitionJudgment
 * (فقط رکورد جاری هر پاسخ). هیچ امتیاز ساختگی یا دستی ساخته نمی‌شود و
 * این ماژول هیچ جدول یا سیستم موازی با گیمیفیکیشن ایجاد نمی‌کند.
 *
 * قاعده یکسان شکست تساوی (Tie-break) در همه رتبه‌بندی‌ها:
 *   ۱) امتیاز بیشتر
 *   ۲) تعداد برد بیشتر
 *   ۳) زودترین زمان داوری
 *   ۴) شناسه کوچک‌تر هنرجو
 * در رتبه‌بندی هر مسابقه: امتیاز بیشتر ← زودترین داوری ← شناسه کوچک‌تر.
 */
import { db } from "@/lib/db";
import { avatarSrc } from "@/lib/avatar-url";

export const COMPETITION_TIE_BREAK_RULE =
  "total_score_desc_wins_desc_earliest_judged_at_asc_student_id_asc";

export interface CompetitionLeaderboardEntry {
  studentId: number;
  studentName: string;
  username: string;
  avatarUrl: string | null;
  totalScore: number;
  competitions: number;
  wins: number;
  rank: number;
  firstJudgedAt: Date;
  lastJudgedAt: Date;
}

export interface CompetitionResultRow {
  judgmentId: number;
  competitionId: number;
  competitionTitle: string;
  studentId: number;
  studentName: string;
  username: string;
  avatarUrl: string | null;
  score: number;
  maxScore: number;
  judgedAt: Date;
  judgeName: string;
  rank: number;
}

export interface CompetitionJudgmentSource {
  id: number;
  competitionId: number;
  competitionTitle: string;
  studentId: number;
  score: number;
  maxScore: number;
  judgedAt: Date;
  judgeName: string;
  studentName: string;
  username: string;
  avatarKey: string | null;
  /** آپدیت ۲۶ — گروه مسابقه یا گروه ثبت‌نام هنرجو در همان دوره */
  courseId?: number | null;
  groupId?: number | null;
}

export interface CompetitionHistoryRow {
  competitionId: number;
  title: string;
  startsAt: Date;
  endsAt: Date;
  isArchived: boolean;
  isActive: boolean;
  status: string;
  maxScore: number;
  results: number;
  totalScore: number;
  winnerName: string | null;
  winnerScore: number | null;
}

/**
 * آپدیت ۱۳ — کش کوتاه‌مدت منبع لیدربورد مسابقات
 *
 * فقط دادهٔ محاسباتی/قابل‌بازسازی (نتایج جاری داوری + نام نمایشی و عنوان) کش می‌شود.
 * هیچ توکن، نشست یا دادهٔ خصوصی دیگری ذخیره نمی‌شود. TTL کوتاه است و هر نوشتن
 * در نتایج (ثبت/اصلاح داوری، حذف نتایج، حذف تاریخچه، آرشیو/بازگردانی) کش را
 * فوراً باطل می‌کند؛ بنابراین رتبه و امتیاز کهنه نمایش داده نمی‌شود.
 *
 * محدودیت: کش درون‌پردازه‌ای است. اگر چند نمونهٔ سرور هم‌زمان اجرا شود، هر نمونه
 * کش مستقل دارد و ابطال فقط نمونهٔ نویسنده را پاک می‌کند (حداکثر تا پایان TTL).
 */
export const COMPETITION_LEADERBOARD_CACHE_TTL_MS = 3000;

interface JudgmentSnapshot {
  rows: CompetitionJudgmentSource[];
  expiresAt: number;
}

let judgmentSnapshot: JudgmentSnapshot | null = null;
let judgmentSnapshotInFlight: Promise<CompetitionJudgmentSource[]> | null = null;
let judgmentSnapshotGeneration = 0;

/** ابطال فوری کش لیدربورد مسابقات — پس از هر تغییر در نتایج/وضعیت مسابقه */
export function invalidateCompetitionLeaderboardCache(): void {
  judgmentSnapshotGeneration += 1;
  judgmentSnapshot = null;
  judgmentSnapshotInFlight = null;
}

/** بارگذاری یک‌بارهٔ همهٔ نتایج جاری داوری از دیتابیس (بدون کش) */
async function readJudgmentSnapshotFromDb(): Promise<CompetitionJudgmentSource[]> {
  const rows = await db.competitionJudgment.findMany({
    where: { isCurrent: true },
    orderBy: [{ judgedAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      competitionId: true,
      studentId: true,
      score: true,
      maxScore: true,
      judgedAt: true,
      judgeName: true,
    },
  });
  if (rows.length === 0) return [];

  // نام و تصویر هنرجو و عنوان/دوره/گروه مسابقه در کوئری جداگانه خوانده می‌شود
  // (CompetitionJudgment رابطه مستقیم با User ندارد)
  const studentIds = Array.from(new Set(rows.map((row) => row.studentId)));
  const competitions = await db.competition.findMany({
    where: { id: { in: Array.from(new Set(rows.map((row) => row.competitionId))) } },
    select: { id: true, title: true, courseId: true, groupId: true },
  });
  const courseIds = Array.from(
    new Set(
      competitions
        .map((competition) => competition.courseId)
        .filter((value): value is number => value !== null)
    )
  );
  const [students, enrollments] = await Promise.all([
    db.user.findMany({
      where: { id: { in: studentIds } },
      select: { id: true, fullName: true, username: true, avatarKey: true },
    }),
    courseIds.length > 0
      ? db.courseEnrollment.findMany({
          where: { courseId: { in: courseIds }, studentId: { in: studentIds } },
          select: { studentId: true, courseId: true, groupId: true },
        })
      : Promise.resolve([]),
  ]);
  const studentById = new Map(students.map((student) => [student.id, student]));
  const competitionById = new Map(competitions.map((competition) => [competition.id, competition]));
  const enrollmentGroup = new Map<string, number>();
  for (const row of enrollments) {
    if (row.groupId !== null) {
      enrollmentGroup.set(`${row.studentId}:${row.courseId}`, row.groupId);
    }
  }

  return rows.map((row) => {
    const student = studentById.get(row.studentId);
    const competition = competitionById.get(row.competitionId) ?? null;
    const courseId = competition?.courseId ?? null;
    // آپدیت ۲۶ — همان قاعده ثبت امتیاز: گروه مسابقه، وگرنه گروه ثبت‌نام هنرجو
    const groupId =
      competition?.groupId ??
      (courseId !== null ? enrollmentGroup.get(`${row.studentId}:${courseId}`) ?? null : null);
    return {
      id: row.id,
      competitionId: row.competitionId,
      competitionTitle: competition?.title ?? "مسابقه",
      studentId: row.studentId,
      score: row.score,
      maxScore: row.maxScore,
      judgedAt: row.judgedAt,
      judgeName: row.judgeName,
      studentName: student?.fullName ?? "هنرجو",
      username: student?.username ?? "",
      avatarKey: student?.avatarKey ?? null,
      courseId,
      groupId,
    };
  });
}

/**
 * منبع مشترک لیدربورد: یک snapshot کوتاه‌مدت با single-flight.
 * همهٔ محاسبات یک صفحه (رتبه کلی، نتایج یک مسابقه، تاریخچه) از همین snapshot
 * فیلتر می‌شوند؛ بنابراین به‌جای چند کوئری تکراری، یک بار خوانده می‌شود.
 */
async function loadJudgmentSnapshot(): Promise<CompetitionJudgmentSource[]> {
  const now = Date.now();
  if (judgmentSnapshot && judgmentSnapshot.expiresAt > now) return judgmentSnapshot.rows;
  if (judgmentSnapshotInFlight) return judgmentSnapshotInFlight;

  const generation = judgmentSnapshotGeneration;
  const task: Promise<CompetitionJudgmentSource[]> = readJudgmentSnapshotFromDb()
    .then((rows) => {
      // اگر در همین فاصله ابطال شده باشد، نتیجهٔ قدیمی کش نمی‌شود
      if (generation === judgmentSnapshotGeneration) {
        judgmentSnapshot = {
          rows,
          expiresAt: Date.now() + COMPETITION_LEADERBOARD_CACHE_TTL_MS,
        };
      }
      return rows;
    })
    .finally(() => {
      if (judgmentSnapshotInFlight === task) judgmentSnapshotInFlight = null;
    });
  judgmentSnapshotInFlight = task;
  return task;
}

/** فیلتر در حافظه روی snapshot — دقیقاً همان شرط‌های قبلی کوئری */
export function filterCompetitionJudgments(
  rows: CompetitionJudgmentSource[],
  filter: {
    competitionId?: number;
    competitionIds?: number[];
    studentIds?: number[];
    from?: Date;
    to?: Date;
    groupIds?: number[];
  } = {}
): CompetitionJudgmentSource[] {
  // اولویت competitionIds همان رفتار قبلی کوئری است (در صورت وجود، competitionId نادیده گرفته می‌شد)
  const competitionId = filter.competitionIds ? null : filter.competitionId ?? null;
  const competitionIdSet = filter.competitionIds ? new Set(filter.competitionIds) : null;
  const studentIdSet = filter.studentIds ? new Set(filter.studentIds) : null;
  const groupIdSet = filter.groupIds ? new Set(filter.groupIds) : null;
  const from = filter.from ? filter.from.getTime() : null;
  const to = filter.to ? filter.to.getTime() : null;
  if (
    competitionId === null &&
    !competitionIdSet &&
    !studentIdSet &&
    !groupIdSet &&
    from === null &&
    to === null
  ) {
    return rows;
  }

  return rows.filter((row) => {
    if (competitionId !== null && row.competitionId !== competitionId) return false;
    if (competitionIdSet && !competitionIdSet.has(row.competitionId)) return false;
    if (studentIdSet && !studentIdSet.has(row.studentId)) return false;
    if (groupIdSet && (row.groupId == null || !groupIdSet.has(row.groupId))) return false;
    const judgedAt = row.judgedAt.getTime();
    if (from !== null && judgedAt < from) return false;
    if (to !== null && judgedAt > to) return false;
    return true;
  });
}

/** بارگذاری نتایج جاری داوری با امکان فیلتر (منبع واحد لیدربورد) */
export async function loadCompetitionJudgments(filter: {
  competitionId?: number;
  competitionIds?: number[];
  studentIds?: number[];
  from?: Date;
  to?: Date;
  groupIds?: number[];
} = {}): Promise<CompetitionJudgmentSource[]> {
  const rows = await loadJudgmentSnapshot();
  return filterCompetitionJudgments(rows, filter);
}

interface StudentAggregate {
  studentId: number;
  studentName: string;
  username: string;
  avatarKey: string | null;
  totalScore: number;
  competitions: Set<number>;
  wins: number;
  firstJudgedAt: Date;
  lastJudgedAt: Date;
}

function compareRank(a: { totalScore: number; wins: number; firstJudgedAt: Date; studentId: number }, b: typeof a): number {
  return (
    b.totalScore - a.totalScore ||
    b.wins - a.wins ||
    a.firstJudgedAt.getTime() - b.firstJudgedAt.getTime() ||
    a.studentId - b.studentId
  );
}

/** رتبه‌بندی هر مسابقه به‌صورت مستقل (برای جایگاه نفرات و شمارش بردها) */
function competitionWinners(rows: CompetitionJudgmentSource[]): Map<number, number> {
  const byCompetition = new Map<number, CompetitionJudgmentSource[]>();
  for (const row of rows) {
    const list = byCompetition.get(row.competitionId) ?? [];
    list.push(row);
    byCompetition.set(row.competitionId, list);
  }
  const winners = new Map<number, number>();
  for (const [competitionId, list] of byCompetition) {
    const best = [...list].sort(
      (a, b) =>
        b.score - a.score ||
        a.judgedAt.getTime() - b.judgedAt.getTime() ||
        a.studentId - b.studentId
    )[0];
    if (best) winners.set(competitionId, best.studentId);
  }
  return winners;
}

/** ساخت رتبه‌بندی کلی از ردیف‌های داوری (تابع خالص، قابل تست) */
export function buildOverallLeaderboard(
  rows: CompetitionJudgmentSource[]
): CompetitionLeaderboardEntry[] {
  const winners = competitionWinners(rows);
  const byStudent = new Map<number, StudentAggregate>();

  for (const row of rows) {
    const current =
      byStudent.get(row.studentId) ??
      ({
        studentId: row.studentId,
        studentName: row.studentName,
        username: row.username,
        avatarKey: row.avatarKey,
        totalScore: 0,
        competitions: new Set<number>(),
        wins: 0,
        firstJudgedAt: row.judgedAt,
        lastJudgedAt: row.judgedAt,
      } satisfies StudentAggregate);

    current.totalScore += row.score;
    current.competitions.add(row.competitionId);
    if (row.judgedAt.getTime() < current.firstJudgedAt.getTime()) current.firstJudgedAt = row.judgedAt;
    if (row.judgedAt.getTime() > current.lastJudgedAt.getTime()) current.lastJudgedAt = row.judgedAt;
    byStudent.set(row.studentId, current);
  }

  for (const studentId of winners.values()) {
    const entry = byStudent.get(studentId);
    if (entry) entry.wins += 1;
  }

  return Array.from(byStudent.values())
    .sort(compareRank)
    .map((entry, index) => ({
      studentId: entry.studentId,
      studentName: entry.studentName,
      username: entry.username,
      avatarUrl: avatarSrc(entry.studentId, entry.avatarKey),
      totalScore: entry.totalScore,
      competitions: entry.competitions.size,
      wins: entry.wins,
      rank: index + 1,
      firstJudgedAt: entry.firstJudgedAt,
      lastJudgedAt: entry.lastJudgedAt,
    }));
}

/** رتبه‌بندی کلی مسابقات — با امکان جست‌وجوی نام هنرجو */
export async function computeCompetitionLeaderboard(options: {
  search?: string;
  from?: Date;
  to?: Date;
  groupIds?: number[];
} = {}): Promise<CompetitionLeaderboardEntry[]> {
  const rows = await loadCompetitionJudgments({
    from: options.from,
    to: options.to,
    groupIds: options.groupIds,
  });
  const ranking = buildOverallLeaderboard(rows);
  const search = options.search?.trim();
  if (!search) return ranking;
  return ranking.filter(
    (row) => row.studentName.includes(search) || row.username.includes(search)
  );
}

/**
 * رتبه‌بندی یک مسابقه مشخص.
 * اگر اطلاعات پایهٔ مسابقه در همان صفحه قبلاً خوانده شده باشد، با پارامتر دوم
 * پاس داده می‌شود تا کوئری تکراری حذف شود (خروجی دقیقاً یکسان است).
 */
export async function computeCompetitionResults(
  competitionId: number,
  knownCompetition?: { id: number; title: string; maxScore: number; isArchived: boolean } | null,
  options: { groupIds?: number[] } = {}
): Promise<{
  competition: { id: number; title: string; maxScore: number; isArchived: boolean } | null;
  rows: CompetitionResultRow[];
}> {
  const competition =
    knownCompetition && knownCompetition.id === competitionId
      ? knownCompetition
      : await db.competition.findUnique({
          where: { id: competitionId },
          select: { id: true, title: true, maxScore: true, isArchived: true },
        });
  if (!competition) return { competition: null, rows: [] };

  const rows = await loadCompetitionJudgments({
    competitionId,
    groupIds: options.groupIds,
  });
  const sorted = [...rows].sort(
    (a, b) =>
      b.score - a.score ||
      a.judgedAt.getTime() - b.judgedAt.getTime() ||
      a.studentId - b.studentId
  );

  return {
    competition,
    rows: sorted.map((row, index) => ({
      judgmentId: row.id,
      competitionId: row.competitionId,
      competitionTitle: row.competitionTitle,
      studentId: row.studentId,
      studentName: row.studentName,
      username: row.username,
      avatarUrl: avatarSrc(row.studentId, row.avatarKey),
      score: row.score,
      maxScore: row.maxScore,
      judgedAt: row.judgedAt,
      judgeName: row.judgeName,
      rank: index + 1,
    })),
  };
}

/** تاریخچه مسابقات به‌همراه برنده هر مسابقه (بدون امتیاز ساختگی) */
export async function listCompetitionHistory(options: {
  search?: string;
  limit?: number;
} = {}): Promise<CompetitionHistoryRow[]> {
  const competitions = await db.competition.findMany({
    where: options.search?.trim()
      ? { title: { contains: options.search.trim() } }
      : {},
    orderBy: [{ startsAt: "desc" }],
    take: options.limit ?? 60,
    select: {
      id: true,
      title: true,
      startsAt: true,
      endsAt: true,
      isArchived: true,
      isActive: true,
      status: true,
      maxScore: true,
    },
  });

  const rows =
    competitions.length > 0
      ? await loadCompetitionJudgments({
          competitionIds: competitions.map((competition) => competition.id),
        })
      : [];
  const byCompetition = new Map<number, CompetitionJudgmentSource[]>();
  for (const row of rows) {
    const list = byCompetition.get(row.competitionId) ?? [];
    list.push(row);
    byCompetition.set(row.competitionId, list);
  }

  return competitions.map((competition) => {
    const results = byCompetition.get(competition.id) ?? [];
    const best = [...results].sort(
      (a, b) =>
        b.score - a.score ||
        a.judgedAt.getTime() - b.judgedAt.getTime() ||
        a.studentId - b.studentId
    )[0];
    return {
      competitionId: competition.id,
      title: competition.title,
      startsAt: competition.startsAt,
      endsAt: competition.endsAt,
      isArchived: competition.isArchived,
      isActive: competition.isActive,
      status: competition.status,
      maxScore: competition.maxScore,
      results: results.length,
      totalScore: results.reduce((sum, row) => sum + row.score, 0),
      winnerName: best?.studentName ?? null,
      winnerScore: best?.score ?? null,
    };
  });
}

export interface DeletionImpact {
  records: number;
  totalScore: number;
  students: number;
  competitions: number;
  rankChanges: number;
  rows: Array<{
    judgmentId: number;
    studentId: number;
    studentName: string;
    competitionId: number;
    competitionTitle: string;
    score: number;
    judgedAt: Date;
  }>;
}

/**
 * پیش‌نمایش تأثیر حذف نتایج انتخابی بر رتبه‌بندی.
 * رتبه‌بندی قبل و بعد از حذف با همان قاعده محاسبه و مقایسه می‌شود.
 */
export async function previewResultsDeletion(input: {
  judgmentIds: number[];
}): Promise<DeletionImpact> {
  const ids = new Set(input.judgmentIds);
  const rows = await loadCompetitionJudgments({});
  const removed = rows.filter((row) => ids.has(row.id));
  const before = buildOverallLeaderboard(rows);
  const after = buildOverallLeaderboard(rows.filter((row) => !ids.has(row.id)));
  const afterByStudent = new Map(after.map((row) => [row.studentId, row]));

  let rankChanges = 0;
  for (const row of before) {
    const next = afterByStudent.get(row.studentId);
    if (!next || next.rank !== row.rank) rankChanges += 1;
  }

  return {
    records: removed.length,
    totalScore: removed.reduce((sum, row) => sum + row.score, 0),
    students: new Set(removed.map((row) => row.studentId)).size,
    competitions: new Set(removed.map((row) => row.competitionId)).size,
    rankChanges,
    rows: removed.map((row) => ({
      judgmentId: row.id,
      studentId: row.studentId,
      studentName: row.studentName,
      competitionId: row.competitionId,
      competitionTitle: row.competitionTitle,
      score: row.score,
      judgedAt: row.judgedAt,
    })),
  };
}

/** شمارش وابستگی‌های تاریخچه یک مسابقه پیش از حذف دائمی */
export async function competitionHistoryDependencies(competitionId: number): Promise<{
  competition: { id: number; title: string } | null;
  submissions: number;
  versions: number;
  files: number;
  judgments: number;
  scores: number;
  participants: number;
}> {
  // آپدیت ۱۳ — شناسه/عنوان و چهار شمارش مستقیم مسابقه در یک درخواست
  // (relations _count) و دو شمارش وابسته (نسخه‌ها و فایل‌ها) جداگانه خوانده می‌شوند.
  const [competition, versions, files] = await Promise.all([
    db.competition.findUnique({
      where: { id: competitionId },
      select: {
        id: true,
        title: true,
        _count: {
          select: {
            submissions: true,
            judgments: true,
            scores: true,
            participants: true,
          },
        },
      },
    }),
    db.competitionSubmissionVersion.count({ where: { submission: { competitionId } } }),
    db.competitionSubmissionFile.count({
      where: { version: { submission: { competitionId } } },
    }),
  ]);
  if (!competition) {
    return {
      competition: null,
      submissions: 0,
      versions: 0,
      files: 0,
      judgments: 0,
      scores: 0,
      participants: 0,
    };
  }

  return {
    competition: { id: competition.id, title: competition.title },
    submissions: competition._count.submissions,
    versions,
    files,
    judgments: competition._count.judgments,
    scores: competition._count.scores,
    participants: competition._count.participants,
  };
}
