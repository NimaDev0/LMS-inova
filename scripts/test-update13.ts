/**
 * تست‌های آپدیت ۱۳ — بهینه‌سازی لیدربورد مسابقات (Phase 2)
 *
 * اجرا (فقط روی کپی ایزولهٔ بنچمارک — هرگز روی دیتابیس واقعی):
 *   DATABASE_URL="file:$(pwd -W)/../benchmark-results/update-13/db/test.db" \
 *     npx tsx scripts/test-update13.ts
 *
 * این اسکریپت اگر DATABASE_URL به پوشهٔ benchmark-results/update-13 اشاره نکند
 * اجرا نمی‌شود. تمام مقایسه‌ها با یک پیاده‌سازی مرجع مستقل (همان کوئری‌ها و همان
 * الگوریتم قبلی) انجام می‌شود تا ثابت شود خروجی بهینه‌شده تغییری نکرده است.
 */
import { PrismaClient } from "@prisma/client";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  COMPETITION_LEADERBOARD_CACHE_TTL_MS,
  competitionHistoryDependencies,
  computeCompetitionLeaderboard,
  computeCompetitionResults,
  filterCompetitionJudgments,
  invalidateCompetitionLeaderboardCache,
  loadCompetitionJudgments,
  previewResultsDeletion,
  type CompetitionJudgmentSource,
} from "../src/lib/competition-leaderboard";
import { applyCompetitionJudgment } from "../src/lib/competitions";

const OUT_DIR = path.resolve(process.cwd(), "../benchmark-results/update-13/tests");
const PREFIX = `u13-${Date.now().toString(36)}`;

const prisma = new PrismaClient();

let pass = 0;
let fail = 0;
const failures: string[] = [];
const results: Array<{ name: string; ok: boolean; detail?: unknown }> = [];

function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`PASS  ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`FAIL  ${name}${detail === undefined ? "" : ` → ${JSON.stringify(detail).slice(0, 400)}`}`);
  }
  results.push({ name, ok: condition, detail });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------- reference
// پیاده‌سازی مرجع: دقیقاً همان کوئری و همان الگوریتم نسخهٔ قبل از بهینه‌سازی.

interface ReferenceFilter {
  competitionId?: number;
  competitionIds?: number[];
  studentIds?: number[];
  from?: Date;
  to?: Date;
}

async function referenceJudgments(filter: ReferenceFilter = {}): Promise<CompetitionJudgmentSource[]> {
  const judgmentWhere: Record<string, unknown> = { isCurrent: true };
  if (filter.competitionId) judgmentWhere.competitionId = filter.competitionId;
  if (filter.competitionIds) judgmentWhere.competitionId = { in: filter.competitionIds };
  if (filter.studentIds) judgmentWhere.studentId = { in: filter.studentIds };
  if (filter.from || filter.to) {
    judgmentWhere.judgedAt = {
      ...(filter.from ? { gte: filter.from } : {}),
      ...(filter.to ? { lte: filter.to } : {}),
    };
  }
  const rows = await prisma.competitionJudgment.findMany({
    where: judgmentWhere,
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
  const [students, competitions] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: Array.from(new Set(rows.map((row) => row.studentId))) } },
      select: { id: true, fullName: true, username: true, avatarKey: true },
    }),
    prisma.competition.findMany({
      where: { id: { in: Array.from(new Set(rows.map((row) => row.competitionId))) } },
      select: { id: true, title: true },
    }),
  ]);
  const studentById = new Map(students.map((student) => [student.id, student]));
  const titleById = new Map(competitions.map((competition) => [competition.id, competition.title]));
  return rows.map((row) => {
    const student = studentById.get(row.studentId);
    return {
      id: row.id,
      competitionId: row.competitionId,
      competitionTitle: titleById.get(row.competitionId) ?? "مسابقه",
      studentId: row.studentId,
      score: row.score,
      maxScore: row.maxScore,
      judgedAt: row.judgedAt,
      judgeName: row.judgeName,
      studentName: student?.fullName ?? "هنرجو",
      username: student?.username ?? "",
      avatarKey: student?.avatarKey ?? null,
    };
  });
}

function referenceLeaderboard(rows: CompetitionJudgmentSource[]) {
  const byCompetition = new Map<number, CompetitionJudgmentSource[]>();
  for (const row of rows) {
    const list = byCompetition.get(row.competitionId) ?? [];
    list.push(row);
    byCompetition.set(row.competitionId, list);
  }
  const winnerIds: number[] = [];
  for (const list of byCompetition.values()) {
    const best = [...list].sort(
      (a, b) =>
        b.score - a.score ||
        a.judgedAt.getTime() - b.judgedAt.getTime() ||
        a.studentId - b.studentId
    )[0];
    if (best) winnerIds.push(best.studentId);
  }
  const byStudent = new Map<
    number,
    {
      studentId: number;
      studentName: string;
      username: string;
      totalScore: number;
      competitions: Set<number>;
      wins: number;
      firstJudgedAt: number;
      lastJudgedAt: number;
    }
  >();
  for (const row of rows) {
    const entry =
      byStudent.get(row.studentId) ??
      {
        studentId: row.studentId,
        studentName: row.studentName,
        username: row.username,
        totalScore: 0,
        competitions: new Set<number>(),
        wins: 0,
        firstJudgedAt: row.judgedAt.getTime(),
        lastJudgedAt: row.judgedAt.getTime(),
      };
    entry.totalScore += row.score;
    entry.competitions.add(row.competitionId);
    entry.firstJudgedAt = Math.min(entry.firstJudgedAt, row.judgedAt.getTime());
    entry.lastJudgedAt = Math.max(entry.lastJudgedAt, row.judgedAt.getTime());
    byStudent.set(row.studentId, entry);
  }
  for (const studentId of winnerIds) {
    const entry = byStudent.get(studentId);
    if (entry) entry.wins += 1;
  }
  return Array.from(byStudent.values())
    .sort(
      (a, b) =>
        b.totalScore - a.totalScore ||
        b.wins - a.wins ||
        a.firstJudgedAt - b.firstJudgedAt ||
        a.studentId - b.studentId
    )
    .map((entry, index) => ({
      studentId: entry.studentId,
      studentName: entry.studentName,
      username: entry.username,
      totalScore: entry.totalScore,
      competitions: entry.competitions.size,
      wins: entry.wins,
      rank: index + 1,
      firstJudgedAt: entry.firstJudgedAt,
      lastJudgedAt: entry.lastJudgedAt,
    }));
}

function referenceCompetitionResults(rows: CompetitionJudgmentSource[], competitionId: number) {
  return rows
    .filter((row) => row.competitionId === competitionId)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.judgedAt.getTime() - b.judgedAt.getTime() ||
        a.studentId - b.studentId
    )
    .map((row, index) => ({
      judgmentId: row.id,
      competitionId: row.competitionId,
      studentId: row.studentId,
      score: row.score,
      maxScore: row.maxScore,
      judgedAt: row.judgedAt.getTime(),
      rank: index + 1,
    }));
}

function serializeJudgments(rows: CompetitionJudgmentSource[]): string {
  return JSON.stringify(
    rows.map((row) => [
      row.id,
      row.competitionId,
      row.competitionTitle,
      row.studentId,
      row.studentName,
      row.username,
      row.avatarKey,
      row.score,
      row.maxScore,
      row.judgedAt.getTime(),
      row.judgeName,
    ])
  );
}

async function main() {
  const dbUrl = process.env.DATABASE_URL ?? "";
  if (!/benchmark-results[\\/]update-13/i.test(dbUrl)) {
    console.error(
      "[test-update13] refusing to run: DATABASE_URL must point inside benchmark-results/update-13"
    );
    process.exit(2);
  }

  await fs.mkdir(OUT_DIR, { recursive: true });
  const judgmentsBefore = await prisma.competitionJudgment.count();

  // ------------------------------------------------ 1. برابری منبع داده
  const reference = await referenceJudgments();
  check("منبع داده: حداقل یک نتیجهٔ داوری موجود است", reference.length > 0, reference.length);

  invalidateCompetitionLeaderboardCache();
  const optimized = await loadCompetitionJudgments({});
  check(
    "منبع داده: snapshot بهینه با کوئری مرجع کاملاً یکسان است",
    serializeJudgments(optimized) === serializeJudgments(reference)
  );
  check(
    "منبع داده: ترتیب اصلی (judgedAt asc, id asc) حفظ شده است",
    optimized.every((row, index) => index === 0 || optimized[index - 1]!.judgedAt <= row.judgedAt)
  );

  // فیلترها
  const competitionIds = Array.from(new Set(reference.map((row) => row.competitionId))).slice(0, 3);
  const studentIds = Array.from(new Set(reference.map((row) => row.studentId))).slice(0, 5);

  for (const filter of [
    { name: "competitionId", value: { competitionId: competitionIds[0]! } },
    { name: "competitionIds", value: { competitionIds } },
    { name: "studentIds", value: { studentIds } },
    { name: "date range", value: { from: reference[0]!.judgedAt, to: reference[reference.length - 1]!.judgedAt } },
    { name: "empty competitionIds", value: { competitionIds: [] as number[] } },
  ] as Array<{ name: string; value: ReferenceFilter }>) {
    const expected = await referenceJudgments(filter.value);
    const actual = filterCompetitionJudgments(optimized, filter.value);
    check(
      `فیلتر ${filter.name}: نتیجه با کوئری مرجع یکسان است`,
      serializeJudgments(actual) === serializeJudgments(expected),
      { expected: expected.length, actual: actual.length }
    );
  }

  // ------------------------------------------------ 2. برابری رتبه‌بندی
  invalidateCompetitionLeaderboardCache();
  const actualOverall = await computeCompetitionLeaderboard();
  const expectedOverall = referenceLeaderboard(reference);
  check(
    "رتبه‌بندی کلی: تعداد هنرجویان یکسان است",
    actualOverall.length === expectedOverall.length,
    { actual: actualOverall.length, expected: expectedOverall.length }
  );
  check(
    "رتبه‌بندی کلی: امتیاز/رتبه/برد/تعداد مسابقه/زمان‌ها یکسان است",
    JSON.stringify(
      actualOverall.map((row) => [
        row.studentId,
        row.totalScore,
        row.wins,
        row.competitions,
        row.rank,
        row.firstJudgedAt.getTime(),
        row.lastJudgedAt.getTime(),
        row.studentName,
        row.username,
      ])
    ) ===
      JSON.stringify(
        expectedOverall.map((row) => [
          row.studentId,
          row.totalScore,
          row.wins,
          row.competitions,
          row.rank,
          row.firstJudgedAt,
          row.lastJudgedAt,
          row.studentName,
          row.username,
        ])
      )
  );
  const tieGroups = new Map<number, number>();
  for (const row of actualOverall) tieGroups.set(row.totalScore, (tieGroups.get(row.totalScore) ?? 0) + 1);
  const tieCount = Array.from(tieGroups.values()).filter((count) => count > 1).length;
  check(
    "رتبه‌بندی کلی: گروه‌های مساوی با همان قاعدهٔ Tie-break مرتب شده‌اند",
    actualOverall.every(
      (row, index) =>
        index === 0 ||
        actualOverall[index - 1]!.totalScore > row.totalScore ||
        (actualOverall[index - 1]!.totalScore === row.totalScore &&
          (actualOverall[index - 1]!.wins > row.wins ||
            (actualOverall[index - 1]!.wins === row.wins &&
              (actualOverall[index - 1]!.firstJudgedAt.getTime() < row.firstJudgedAt.getTime() ||
                (actualOverall[index - 1]!.firstJudgedAt.getTime() === row.firstJudgedAt.getTime() &&
                  actualOverall[index - 1]!.studentId < row.studentId)))))
    ),
    { tieGroups: tieCount }
  );

  for (const competitionId of competitionIds) {
    const actual = await computeCompetitionResults(competitionId);
    const expected = referenceCompetitionResults(reference, competitionId);
    check(
      `رتبه‌بندی مسابقه ${competitionId}: رتبه/امتیاز/ترتیب یکسان است`,
      JSON.stringify(
        actual.rows.map((row) => [row.judgmentId, row.studentId, row.score, row.rank, row.judgedAt.getTime()])
      ) ===
        JSON.stringify(
          expected.map((row) => [row.judgmentId, row.studentId, row.score, row.rank, row.judgedAt])
        )
    );
    check(
      `رتبه‌بندی مسابقه ${competitionId}: نتایج مسابقات دیگر داخل آن نیست`,
      actual.rows.every((row) => row.competitionId === competitionId)
    );
  }

  // ------------------------------------------------ 3. Cache
  invalidateCompetitionLeaderboardCache();
  const hit1 = await loadCompetitionJudgments({});
  const hit2 = await loadCompetitionJudgments({});
  check("کش: درخواست دوم (hit) همان snapshot را برمی‌گرداند", hit1 === hit2);

  const filteredA = await loadCompetitionJudgments({ competitionId: competitionIds[0]! });
  const filteredB = filterCompetitionJudgments(hit2, { competitionId: competitionIds[0]! });
  check(
    "کش: فیلتر در حافظه از همان snapshot بدون کوئری جدید ساخته می‌شود",
    filteredA.length === filteredB.length &&
      filteredA.every((row, index) => row === filteredB[index])
  );

  invalidateCompetitionLeaderboardCache();
  const concurrent = await Promise.all([
    loadCompetitionJudgments({}),
    loadCompetitionJudgments({}),
    loadCompetitionJudgments({}),
    loadCompetitionJudgments({}),
  ]);
  check(
    "کش: درخواست‌های هم‌زمان (single-flight) یک snapshot مشترک می‌گیرند",
    concurrent.every((rows) => rows === concurrent[0])
  );

  invalidateCompetitionLeaderboardCache();
  const beforeTtl = await loadCompetitionJudgments({});
  await sleep(COMPETITION_LEADERBOARD_CACHE_TTL_MS + 350);
  const afterTtl = await loadCompetitionJudgments({});
  check("کش: پس از انقضای TTL دوباره از دیتابیس خوانده می‌شود", afterTtl !== beforeTtl);
  check(
    "کش: داده پس از انقضای TTL دقیقاً همان داده است",
    serializeJudgments(afterTtl) === serializeJudgments(beforeTtl)
  );

  // ابطال از مسیر واقعی ثبت داوری
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN", isActive: true } });
  if (!admin) throw new Error("no admin user found");
  const student = await prisma.user.create({
    data: {
      fullName: `هنرجو تست U13 ${PREFIX}`,
      username: `${PREFIX}.student`,
      passwordHash: "test-only",
      role: "STUDENT",
      isActive: true,
    },
  });
  const competition = await prisma.competition.create({
    data: {
      title: `مسابقهٔ تست U13 ${PREFIX}`,
      organizerName: admin.fullName,
      organizerId: admin.id,
      audienceType: "SELECTED",
      startsAt: new Date(Date.now() - 86_400_000),
      endsAt: new Date(Date.now() + 86_400_000),
      status: "SCHEDULED",
      isActive: true,
      maxScore: 100,
      gamificationEnabled: false,
    },
  });
  const submission = await prisma.competitionSubmission.create({
    data: { competitionId: competition.id, studentId: student.id, status: "PENDING" },
  });
  const version = await prisma.competitionSubmissionVersion.create({
    data: { submissionId: submission.id, versionNo: 1, submittedAt: new Date() },
  });

  const warm = await loadCompetitionJudgments({});
  const judgment = await applyCompetitionJudgment({
    competitionId: competition.id,
    submissionId: submission.id,
    score: 77,
    feedback: "تست آپدیت ۱۳",
    judge: { id: admin.id, fullName: admin.fullName },
  });
  check("ثبت داوری: نسخهٔ پاسخ برای داوری پیدا شد", Boolean(version.id));
  check("ابطال کش: ثبت داوری موفق بود", judgment.ok === true, judgment);

  const afterJudgment = await loadCompetitionJudgments({});
  const newRow = afterJudgment.find((row) => row.competitionId === competition.id);
  check("ابطال کش: پس از ثبت داوری، snapshot قدیمی استفاده نشد", afterJudgment !== warm);
  check(
    "ابطال کش: امتیاز و رتبهٔ جدید در لیدربورد دیده می‌شود",
    Boolean(newRow) && newRow!.score === 77 && newRow!.studentId === student.id,
    newRow
  );
  const overallAfterJudgment = await computeCompetitionLeaderboard();
  const newEntry = overallAfterJudgment.find((row) => row.studentId === student.id);
  check(
    "ابطال کش: رتبه‌بندی کلی امتیاز هنرجوی تازه‌داوری‌شده را نشان می‌دهد",
    Boolean(newEntry) && newEntry!.totalScore === 77 && newEntry!.rank > 0,
    newEntry
  );

  // آرشیو/بازگردانی: نتایج باید حفظ شوند (رفتار قبلی)
  await prisma.competition.update({ where: { id: competition.id }, data: { isArchived: true } });
  invalidateCompetitionLeaderboardCache();
  const archivedRows = await loadCompetitionJudgments({ competitionId: competition.id });
  check(
    "آرشیو: نتایج مسابقه حفظ می‌شود و از لیدربورد حذف نمی‌شود",
    archivedRows.length === 1 && archivedRows[0]!.score === 77,
    archivedRows.length
  );
  await prisma.competition.update({ where: { id: competition.id }, data: { isArchived: false } });
  invalidateCompetitionLeaderboardCache();
  const restored = await computeCompetitionResults(competition.id);
  check(
    "بازگردانی: رتبه و امتیاز همان قبل است",
    restored.rows.length === 1 && restored.rows[0]!.score === 77 && restored.rows[0]!.rank === 1,
    restored.rows
  );

  // ------------------------------------------------ 4. وابستگی‌های تاریخچه
  const dependencyCompetition = competitionIds[0]!;
  const dependencies = await competitionHistoryDependencies(dependencyCompetition);
  const [
    directSubmissions,
    directVersions,
    directFiles,
    directJudgments,
    directScores,
    directParticipants,
  ] = await Promise.all([
    prisma.competitionSubmission.count({ where: { competitionId: dependencyCompetition } }),
    prisma.competitionSubmissionVersion.count({ where: { submission: { competitionId: dependencyCompetition } } }),
    prisma.competitionSubmissionFile.count({ where: { version: { submission: { competitionId: dependencyCompetition } } } }),
    prisma.competitionJudgment.count({ where: { competitionId: dependencyCompetition } }),
    prisma.competitionScore.count({ where: { competitionId: dependencyCompetition } }),
    prisma.competitionParticipant.count({ where: { competitionId: dependencyCompetition } }),
  ]);
  check(
    "وابستگی‌های تاریخچه: شمارش‌ها با count مستقیم یکسان است",
    dependencies.submissions === directSubmissions &&
      dependencies.versions === directVersions &&
      dependencies.files === directFiles &&
      dependencies.judgments === directJudgments &&
      dependencies.scores === directScores &&
      dependencies.participants === directParticipants,
    { dependencies, direct: { directSubmissions, directVersions, directFiles, directJudgments, directScores, directParticipants } }
  );
  check(
    "وابستگی‌های تاریخچه: مسابقهٔ ناموجود null برمی‌گرداند",
    (await competitionHistoryDependencies(999_999_99)).competition === null
  );

  // ------------------------------------------------ 5. پیش‌نمایش حذف
  const sampleIds = reference.slice(0, 3).map((row) => row.id);
  invalidateCompetitionLeaderboardCache();
  const impact = await previewResultsDeletion({ judgmentIds: sampleIds });
  const impacted = new Set(sampleIds);
  // مرجع این بخش باید وضعیت فعلی دیتابیس را داشته باشد (شامل ردیف داوری تست که بالاتر ساخته شد)
  const currentReference = await referenceJudgments();
  const remBefore = referenceLeaderboard(currentReference);
  const remAfter = referenceLeaderboard(currentReference.filter((row) => !impacted.has(row.id)));
  const remAfterByStudent = new Map(remAfter.map((row) => [row.studentId, row]));
  const expectedRankChanges = remBefore.filter((row) => {
    const next = remAfterByStudent.get(row.studentId);
    return !next || next.rank !== row.rank;
  }).length;
  const removedRows = currentReference.filter((row) => impacted.has(row.id));
  check(
    "پیش‌نمایش حذف: تعداد/امتیاز/هنرجو/مسابقه یکسان است",
    impact.records === removedRows.length &&
      Math.abs(impact.totalScore - removedRows.reduce((sum, row) => sum + row.score, 0)) < 1e-9 &&
      impact.students === new Set(removedRows.map((row) => row.studentId)).size &&
      impact.competitions === new Set(removedRows.map((row) => row.competitionId)).size
  );
  check(
    "پیش‌نمایش حذف: تغییر رتبه‌ها مانند الگوریتم مرجع است",
    impact.rankChanges === expectedRankChanges,
    { actual: impact.rankChanges, expected: expectedRankChanges }
  );

  // ------------------------------------------------ پاک‌سازی
  await prisma.competition.delete({ where: { id: competition.id } });
  await prisma.user.delete({ where: { id: student.id } });
  invalidateCompetitionLeaderboardCache();
  const judgmentsAfter = await prisma.competitionJudgment.count();
  check(
    "پاک‌سازی: دادهٔ داوری اصلی بدون تغییر ماند (فقط ردیف تست حذف شد)",
    judgmentsAfter === judgmentsBefore,
    { before: judgmentsBefore, after: judgmentsAfter }
  );

  const summary = {
    generatedAt: new Date().toISOString(),
    database: dbUrl,
    pass,
    fail,
    results,
  };
  await fs.writeFile(path.join(OUT_DIR, "update13-tests.json"), JSON.stringify(summary, null, 2));
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length > 0) console.log(`failures: ${failures.join(" | ")}`);
}

main()
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(fail === 0 ? 0 : 1);
  });
