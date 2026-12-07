/**
 * تست‌های آپدیت ۱۲ — بهینه‌سازی رتبه‌بندی، داشبورد، تکالیف و شمارنده‌ها
 *
 * اجرا (فقط روی کپی ایزولهٔ بنچمارک — هرگز روی دیتابیس واقعی):
 *   DATABASE_URL="file:$(pwd -W)/../benchmark-results/update-12/db/test.db" \
 *     npx tsx scripts/test-update12.ts
 *
 * این اسکریپت اگر DATABASE_URL به پوشهٔ benchmark-results/update-12 اشاره نکند
 * اجرا نمی‌شود. کاربران/دوره‌های موقت با پیشوند u12- ساخته و در پایان حذف می‌شوند.
 */
import { PrismaClient } from "@prisma/client";
import {
  awardEligibleBadges,
  computeCourseRanking,
  computeCourseRankings,
  computeMonthlyRanking,
  computeOverallRanking,
  getCourseLeaderboard,
  getCourseLeaderboards,
  getMonthlyLeaderboard,
  getMonthlyLeaderboards,
  getStudentOverview,
  invalidateGamificationCaches,
  rebuildMonthlyLeaderboards,
} from "../src/lib/gamification";
import { afterEvaluationEffects, applyEvaluation } from "../src/lib/scoring";
import { notifyAssignmentsPublished } from "../src/lib/notifications";
import { getStudentTicketCounts } from "../src/lib/ticket-counts";
import { monthKeyOf } from "../src/lib/validation";
import { promises as fs } from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve(process.cwd(), "../benchmark-results/update-12/tests");
const TEST_MONTH = "2099-12";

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
    console.log(`FAIL  ${name}${detail === undefined ? "" : ` → ${JSON.stringify(detail)}`}`);
  }
  results.push({ name, ok: condition, detail });
}

function sameRanking(
  actual: Array<{ studentId: number; score: number; rank: number }>,
  expected: Array<{ studentId: number; score: number; rank: number }>
) {
  if (actual.length !== expected.length) return false;
  return actual.every(
    (row, index) =>
      row.studentId === expected[index]!.studentId &&
      row.score === expected[index]!.score &&
      row.rank === expected[index]!.rank
  );
}

async function main() {
  const dbUrl = process.env.DATABASE_URL ?? "";
  if (!/benchmark-results[\\/]update-12/i.test(dbUrl)) {
    console.error(
      "[test-update12] refusing to run: DATABASE_URL must point inside benchmark-results/update-12"
    );
    process.exit(2);
  }

  await fs.mkdir(OUT_DIR, { recursive: true });

  const dbFile = dbUrl.replace(/^file:/, "");
  const { size: dbSizeBefore } = await fs.stat(path.resolve(dbFile));
  console.log(`[test-update12] database: ${dbFile} (${Math.round(dbSizeBefore / 1024)} KB)`);

  // ---------- ابزارهای مرجع مستقل (برای مقایسه با مسیر بهینه‌شده) ----------

  async function referenceOverall() {
    const [grouped, competition] = await Promise.all([
      prisma.studentScore.groupBy({
        by: ["studentId"],
        where: { isActive: true },
        _sum: { score: true },
        _min: { createdAt: true },
      }),
      prisma.competitionScore.findMany({
        where: { isActive: true },
        select: { studentId: true, score: true, createdAt: true },
      }),
    ]);
    const map = new Map<number, { score: number; firstAt: Date }>();
    for (const row of grouped) {
      map.set(row.studentId, {
        score: row._sum.score ?? 0,
        firstAt: row._min.createdAt ?? new Date(0),
      });
    }
    for (const row of competition) {
      const current = map.get(row.studentId);
      if (current) {
        current.score += row.score;
        if (row.createdAt.getTime() < current.firstAt.getTime()) current.firstAt = row.createdAt;
      } else {
        map.set(row.studentId, { score: row.score, firstAt: row.createdAt });
      }
    }
    return Array.from(map.entries())
      .map(([studentId, value]) => ({ studentId, ...value }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.firstAt.getTime() - b.firstAt.getTime() ||
          a.studentId - b.studentId
      )
      .map((row, index) => ({
        studentId: row.studentId,
        score: row.score,
        rank: index + 1,
      }));
  }

  // ---------- داده‌های مصنوعی ----------

  const prefix = `u12-${Date.now().toString(36)}`;
  const course = await prisma.course.create({
    data: { title: `دوره تست U12 ${prefix}`, description: "", isActive: true },
  });
  const teacher = await prisma.user.create({
    data: {
      fullName: `مدرس تست U12 ${prefix}`,
      username: `${prefix}.teacher`,
      passwordHash: "test-only",
      role: "TEACHER",
      isActive: true,
    },
  });
  const students: Array<{ id: number; fullName: string }> = [];
  for (let index = 1; index <= 6; index += 1) {
    students.push(
      await prisma.user.create({
        data: {
          fullName: `هنرجو تست U12 شماره ${index}`,
          username: `${prefix}.student${index}`,
          passwordHash: "test-only",
          role: "STUDENT",
          isActive: true,
        },
      })
    );
  }
  await prisma.courseEnrollment.createMany({
    data: students.map((student) => ({ studentId: student.id, courseId: course.id })),
  });
  await prisma.teacherCourse.create({
    data: { teacherId: teacher.id, courseId: course.id },
  });

  const assignment = await prisma.assignment.create({
    data: {
      courseId: course.id,
      title: `تکلیف تست U12 ${prefix}`,
      maxScore: 100,
      publishedAt: new Date(Date.now() - 86_400_000),
      dueAt: new Date(Date.now() + 86_400_000),
      audienceAll: true,
    },
  });

  // امتیازهای ثابت با createdAt مشخص برای آزمون شکست تساوی
  const baseTime = Date.UTC(2099, 11, 1, 10, 0, 0);
  const scored = [
    { student: students[0]!, score: 50, offset: 3000 }, // A
    { student: students[1]!, score: 50, offset: 1000 }, // B
    { student: students[2]!, score: 80, offset: 5000 }, // C
    { student: students[3]!, score: 50, offset: 2000 }, // D
    { student: students[4]!, score: 50, offset: 2000 }, // E — همان زمان D، شناسه بزرگ‌تر
  ];
  for (const entry of scored) {
    await prisma.studentScore.create({
      data: {
        studentId: entry.student.id,
        courseId: course.id,
        assignmentId: assignment.id,
        score: entry.score,
        maxScore: 100,
        monthKey: TEST_MONTH,
        submittedAt: new Date(baseTime + entry.offset),
        createdAt: new Date(baseTime + entry.offset),
        isActive: true,
      },
    });
  }
  invalidateGamificationCaches();

  // ---------- ۱) رتبه‌بندی دوره + شکست تساوی ----------
  const courseRanking = await computeCourseRanking(course.id);
  const expectedOrder = [
    students[2]!.id, // 80
    students[1]!.id, // 50 — زودترین createdAt
    students[3]!.id, // 50 — همان زمان با D، شناسه کوچک‌تر
    students[4]!.id, // 50 — همان زمان با E
    students[0]!.id, // 50 — دیرترین createdAt
  ];
  check(
    "رتبه‌بندی دوره: ترتیب امتیاز → زودترین امتیاز → شناسه کوچک‌تر",
    JSON.stringify(courseRanking.map((row) => row.studentId)) === JSON.stringify(expectedOrder),
    courseRanking.map((row) => ({ id: row.studentId, score: row.score, rank: row.rank }))
  );
  check(
    "رتبه‌بندی دوره: رتبه‌ها ۱ تا ۵ پشت‌سرهم",
    courseRanking.every((row, index) => row.rank === index + 1),
    courseRanking.map((row) => row.rank)
  );
  check("رتبه‌بندی دوره: هنرجوی بدون امتیاز در جدول نیست", !courseRanking.some((row) => row.studentId === students[5]!.id));

  // ---------- ۲) رتبه‌بندی ماهانه (snapshot + نام) ----------
  const monthly = await computeMonthlyRanking(TEST_MONTH, course.id);
  check(
    "رتبه‌بندی ماهانه: همان ترتیب و همان امتیازها",
    sameRanking(monthly, courseRanking),
    monthly.map((row) => ({ id: row.studentId, score: row.score, rank: row.rank }))
  );
  check(
    "رتبه‌بندی ماهانه: نام هنرجو درست متصل می‌شود",
    monthly.every((row) =>
      students.some((student) => student.id === row.studentId && student.fullName === row.studentName)
    )
  );

  // ---------- ۳) رتبه‌بندی کلی در برابر پیاده‌سازی مرجع ----------
  const overall = await computeOverallRanking();
  const reference = await referenceOverall();
  check(
    "رتبه‌بندی کلی: تعداد هنرجویان برابر با مرجع",
    overall.length === reference.length,
    { optimized: overall.length, reference: reference.length }
  );
  check(
    "رتبه‌بندی کلی: ۱۰۰ نفر اول دقیقاً برابر مرجع (امتیاز، رتبه، شکست تساوی)",
    sameRanking(overall.slice(0, 100), reference.slice(0, 100))
  );
  const fixtureIds = new Set(students.map((student) => student.id));
  check(
    "رتبه‌بندی کلی: جایگاه هنرجویان تست برابر مرجع",
    JSON.stringify(
      overall.filter((row) => fixtureIds.has(row.studentId)).map((row) => [row.studentId, row.score, row.rank])
    ) ===
      JSON.stringify(
        reference.filter((row) => fixtureIds.has(row.studentId)).map((row) => [row.studentId, row.score, row.rank])
      )
  );

  // ---------- ۴) کش: همان نتیجه در فراخوانی دوم ----------
  const secondRead = await computeCourseRanking(course.id);
  check("کش رتبه‌بندی: فراخوانی دوم همان نتیجه را می‌دهد", sameRanking(secondRead, courseRanking));

  // ---------- ۵) ارزیابی تکلیف → به‌روزرسانی فوری رتبه ----------
  // ارسال در ماه جاری تا مسیر «رتبه ماه» کارنامه هم آزموده شود
  const submittedAt = new Date();
  const submission = await prisma.submission.create({
    data: {
      assignmentId: assignment.id,
      studentId: students[5]!.id,
      status: "SUBMITTED",
      firstSubmittedAt: submittedAt,
      lastSubmittedAt: submittedAt,
      firstVersionAt: submittedAt,
      createdAt: submittedAt,
    },
  });
  await prisma.submissionVersion.create({
    data: { submissionId: submission.id, versionNo: 1, submittedAt, note: "نسخه تست" },
  });

  const evaluation = await applyEvaluation({
    submissionId: submission.id,
    score: 100,
    feedback: "ارزیابی تست آپدیت ۱۲",
    decision: "APPROVED",
    evaluator: { id: teacher.id, fullName: teacher.fullName },
  });
  check("ارزیابی: ثبت موفق پاسخ", evaluation.ok === true, evaluation);
  if (evaluation.ok) {
    check("ارزیابی: ماه امتیاز از زمان ارسال هنرجو محاسبه می‌شود", evaluation.monthKey === monthKeyOf(submittedAt), evaluation.monthKey);
    await afterEvaluationEffects({
      studentId: students[5]!.id,
      courseId: course.id,
      monthKey: evaluation.monthKey,
    });
  }

  const afterEvaluationRanking = await computeCourseRanking(course.id);
  check(
    "کش: پس از ارزیابی، رتبه فوراً بازمحاسبه می‌شود (بدون نمایش رتبه قدیمی)",
    afterEvaluationRanking[0]?.studentId === students[5]!.id &&
      afterEvaluationRanking[0]?.score === 100,
    afterEvaluationRanking.slice(0, 3).map((row) => ({ id: row.studentId, score: row.score, rank: row.rank }))
  );
  check(
    "ارزیابی: امتیاز هنرجو در رتبه‌بندی دوره ثبت شد",
    afterEvaluationRanking.some(
      (row) => row.studentId === students[5]!.id && row.score === 100 && row.rank === 1
    )
  );

  const scoreRow = await prisma.studentScore.findUnique({
    where: {
      studentId_assignmentId: { studentId: students[5]!.id, assignmentId: assignment.id },
    },
  });
  check(
    "امتیاز: یک رکورد برای (هنرجو، تکلیف) و مقدار درست",
    scoreRow?.score === 100 && scoreRow?.maxScore === 100 && scoreRow?.isActive === true,
    scoreRow
  );
  check(
    "امتیاز: تاریخچه تغییر در ScoreHistory ثبت شد",
    (await prisma.scoreHistory.count({
      where: { studentId: students[5]!.id, assignmentId: assignment.id },
    })) >= 1
  );

  // ---------- ۶) کارنامه هنرجو (Overview) ----------
  const overview = await getStudentOverview(students[5]!.id);
  check("کارنامه: مجموع امتیاز برابر مجموع امتیازهای فعال", overview.totalScore === 100, overview.totalScore);
  check(
    "کارنامه: رتبه کلی شناسه درست دارد",
    overview.overallRank !== null && overview.overallRank > 0,
    overview.overallRank
  );
  const currentMonthRanking = await computeMonthlyRanking(monthKeyOf(new Date()), null);
  const currentMonthRow = currentMonthRanking.find((row) => row.studentId === students[5]!.id);
  check(
    "کارنامه: امتیاز ماه جاری هنرجو ۱۰۰ و رتبه ماه موجود است",
    overview.monthlyScore === 100 && overview.monthlyRank !== null && overview.monthlyRank >= 1,
    { monthlyScore: overview.monthlyScore, monthlyRank: overview.monthlyRank }
  );
  check(
    "کارنامه: رتبه ماه برابر رتبه محاسبه‌شده در همان ماه است",
    overview.monthlyRank === (currentMonthRow?.rank ?? null) &&
      overview.monthlyTotalStudents === currentMonthRanking.length,
    { overview: overview.monthlyRank, computed: currentMonthRow?.rank, total: currentMonthRanking.length }
  );
  check(
    "کارنامه: رتبه دوره و تعداد هنرجویان دوره",
    overview.courses.some(
      (row) => row.courseId === course.id && row.rank === 1 && row.totalStudents === 6
    ),
    overview.courses.find((row) => row.courseId === course.id)
  );
  check(
    "کارنامه: شمارش تکالیف ارزیابی‌شده/ارسال‌شده با کوئری گروهی درست است",
    overview.evaluatedCount === 1 && overview.submittedCount === 1 && overview.pendingCount === 0 && overview.revisionCount === 0,
    {
      submitted: overview.submittedCount,
      evaluated: overview.evaluatedCount,
      pending: overview.pendingCount,
      revision: overview.revisionCount,
    }
  );

  // شمارش مستقل برای مقایسه با overview
  const referenceCounts = await prisma.submission.groupBy({
    by: ["status"],
    where: { studentId: students[5]!.id, assignment: { isArchived: false } },
    _count: { _all: true },
  });
  check(
    "کارنامه: شمارش با groupBy مستقل برابر است",
    referenceCounts.reduce((sum, row) => sum + row._count._all, 0) === overview.submittedCount,
    referenceCounts
  );

  // ---------- ۷) Badgeها ----------
  // آستانه‌ها از دیتابیس خوانده می‌شوند (در این دیتابیس ممکن است نشان‌های متفاوتی فعال باشند)
  const activeBadges = await prisma.gamificationBadge.findMany({ where: { isActive: true } });
  await awardEligibleBadges(students[5]!.id);
  const awardedRows = await prisma.studentBadge.findMany({
    where: { studentId: students[5]!.id },
    select: { badgeId: true },
  });
  const awardedBadgeIds = new Set(awardedRows.map((row) => row.badgeId));

  const eligibleScoreBadges = activeBadges.filter(
    (badge) => badge.kind === "SCORE_RANK" && badge.threshold <= 100
  );
  check(
    "Badge: همهٔ نشان‌های امتیازی با آستانه ≤ ۱۰۰ اعطا شدند",
    eligibleScoreBadges.length > 0 && eligibleScoreBadges.every((badge) => awardedBadgeIds.has(badge.id)),
    eligibleScoreBadges.map((badge) => ({ code: badge.code, threshold: badge.threshold, awarded: awardedBadgeIds.has(badge.id) }))
  );

  const eligibleSuccessBadges = activeBadges.filter(
    (badge) => badge.kind === "SUCCESS_COUNT" && badge.threshold <= 1
  );
  check(
    "Badge: نشان تکلیف موفق پس از ارزیابی مثبت اعطا شد",
    eligibleSuccessBadges.length > 0 && eligibleSuccessBadges.every((badge) => awardedBadgeIds.has(badge.id)),
    eligibleSuccessBadges.map((badge) => ({ code: badge.code, awarded: awardedBadgeIds.has(badge.id) }))
  );

  const badgeCountAfterFirstAward = awardedBadgeIds.size;
  await awardEligibleBadges(students[5]!.id);
  check(
    "Badge: اعطای دوباره رکورد تکراری نمی‌سازد (dedupeKey)",
    (await prisma.studentBadge.count({ where: { studentId: students[5]!.id } })) === badgeCountAfterFirstAward
  );
  const courseTop = await prisma.studentBadge.findFirst({
    where: { studentId: students[5]!.id, badge: { kind: "COURSE_TOP" }, courseId: course.id },
  });
  check("Badge: نشان رتبه اول دوره برای نفر اول ثبت شد", Boolean(courseTop), courseTop?.id);

  // ---------- ۸) Snapshot جدول ماهانه پس از بازسازی ----------
  await rebuildMonthlyLeaderboards(TEST_MONTH);
  const storedGlobal = await prisma.monthlyLeaderboard.findMany({
    where: { scope: "GLOBAL", courseId: 0, monthKey: TEST_MONTH },
    orderBy: { rank: "asc" },
  });
  const storedCourse = await prisma.monthlyLeaderboard.findMany({
    where: { scope: "COURSE", courseId: course.id, monthKey: TEST_MONTH },
    orderBy: { rank: "asc" },
  });
  const liveMonthlyCourse = await computeMonthlyRanking(TEST_MONTH, course.id);
  const liveMonthlyGlobal = await computeMonthlyRanking(TEST_MONTH);
  check(
    "بازسازی snapshot: ردیف‌های دوره برابر رتبه‌بندی زندهٔ همان ماه",
    JSON.stringify(storedCourse.map((row) => [row.studentId, row.score, row.rank])) ===
      JSON.stringify(liveMonthlyCourse.slice(0, 10).map((row) => [row.studentId, row.score, row.rank])),
    storedCourse.map((row) => [row.studentId, row.score, row.rank])
  );
  check(
    "بازسازی snapshot: نام هنرجو در snapshot درست ذخیره شد",
    storedCourse.every((row) => row.studentName && row.studentName !== "")
  );
  check(
    "بازسازی snapshot: جدول کلی ماه هم ساخته شد",
    storedGlobal.length === Math.min(10, liveMonthlyGlobal.length),
    { stored: storedGlobal.length, live: liveMonthlyGlobal.length }
  );

  // ---------- ۹) اعلان انتشار تکالیف (دسته‌ای) ----------
  const extraAssignments: Array<{ id: number; title: string; publishedAt: Date }> = [];
  for (let index = 1; index <= 3; index += 1) {
    extraAssignments.push(
      await prisma.assignment.create({
        data: {
          courseId: course.id,
          title: `تکلیف اعلان ${index} ${prefix}`,
          maxScore: 20,
          publishedAt: new Date(Date.now() - 3600_000),
          dueAt: new Date(Date.now() + 86_400_000),
          audienceAll: true,
        },
      })
    );
  }
  const futureAssignment = await prisma.assignment.create({
    data: {
      courseId: course.id,
      title: `تکلیف آینده ${prefix}`,
      maxScore: 20,
      publishedAt: new Date(Date.now() + 86_400_000),
      dueAt: new Date(Date.now() + 172_800_000),
      audienceAll: true,
    },
  });
  const target = students[0]!;
  await prisma.notification.deleteMany({
    where: { userId: target.id, type: "ASSIGNMENT_PUBLISHED" },
  });
  const firstBatch = await notifyAssignmentsPublished(target.id, [
    ...extraAssignments,
    futureAssignment,
  ]);
  check("اعلان تکالیف: سه اعلان با یک فراخوانی ساخته شد", firstBatch === 3, firstBatch);
  const secondBatch = await notifyAssignmentsPublished(target.id, [
    ...extraAssignments,
    futureAssignment,
  ]);
  check("اعلان تکالیف: فراخوانی دوم اعلان تکراری نمی‌سازد", secondBatch === 0, secondBatch);
  const publishedNotifications = await prisma.notification.findMany({
    where: { userId: target.id, type: "ASSIGNMENT_PUBLISHED" },
  });
  check(
    "اعلان تکالیف: دقیقاً سه ردیف و همه خوانده‌نشده",
    publishedNotifications.length === 3 && publishedNotifications.every((row) => !row.isRead),
    publishedNotifications.map((row) => ({ id: row.id, isRead: row.isRead, key: row.dedupeKey }))
  );
  check(
    "اعلان تکالیف: dedupeKey مطابق الگوی قبلی است",
    publishedNotifications.every((row) =>
      extraAssignments.some(
        (assignment) => row.dedupeKey === `notif:publish:${assignment.id}:u${target.id}`
      )
    )
  );
  check(
    "اعلان تکالیف: تکلیف با انتشار آینده اعلان نمی‌سازد",
    !publishedNotifications.some((row) => row.dedupeKey?.includes(`:${futureAssignment.id}:`))
  );
  check(
    "اعلان تکالیف: لینک و متن اعلان بدون تغییر",
    publishedNotifications.every(
      (row) =>
        row.href !== null &&
        row.href.startsWith("/dashboard/assignments/") &&
        row.title.startsWith("تکلیف جدید: ")
    )
  );

  // ---------- ۱۰) شمارنده پیام‌ها ----------
  await prisma.ticket.createMany({
    data: [
      { studentId: target.id, subject: `تیکت باز ${prefix}`, status: "OPEN" },
      { studentId: target.id, subject: `تیکت پاسخ‌داده ${prefix}`, status: "ANSWERED" },
      { studentId: target.id, subject: `تیکت بسته ${prefix}`, status: "CLOSED" },
    ],
  });
  const ticketCounts = await getStudentTicketCounts(target.id);
  check(
    "شمارنده پیام: یک کوئری همه وضعیت‌ها را درست می‌شمارد",
    ticketCounts.open === 1 && ticketCounts.answered === 1 && ticketCounts.closed === 1 && ticketCounts.total === 3,
    ticketCounts
  );
  const referenceTickets = await prisma.ticket.count({ where: { studentId: target.id } });
  check("شمارنده پیام: مجموع برابر شمارش مستقل", ticketCounts.total === referenceTickets, {
    total: ticketCounts.total,
    referenceTickets,
  });

  // ---------- ۱۱) برابری APIهای دسته‌ای با نسخه تک‌دوره ----------
  const sampleCourses = (
    await prisma.studentScore.groupBy({ by: ["courseId"], _count: { _all: true } })
  )
    .sort((a, b) => b._count._all - a._count._all)
    .slice(0, 5)
    .map((row) => row.courseId);

  const batchRankings = await computeCourseRankings(sampleCourses);
  let batchEqual = true;
  for (const courseId of sampleCourses) {
    const single = await computeCourseRanking(courseId);
    if (!sameRanking(batchRankings.get(courseId) ?? [], single)) batchEqual = false;
  }
  check("برابری: رتبه‌بندی دسته‌ای دوره‌ها == رتبه‌بندی تک‌دوره", batchEqual, sampleCourses);

  const batchBoards = await getCourseLeaderboards(sampleCourses, 5);
  let boardsEqual = true;
  for (const courseId of sampleCourses) {
    const single = await getCourseLeaderboard(courseId, 5);
    const batch = batchBoards.get(courseId) ?? [];
    if (JSON.stringify(single) !== JSON.stringify(batch)) boardsEqual = false;
  }
  check("برابری: جدول برترین‌های دسته‌ای == تک‌دوره", boardsEqual, sampleCourses);

  const snapshotMonth =
    (
      await prisma.monthlyLeaderboard.findFirst({
        orderBy: { monthKey: "desc" },
        select: { monthKey: true },
      })
    )?.monthKey ?? TEST_MONTH;

  const monthlyBatch = await getMonthlyLeaderboards(
    [
      { scope: "GLOBAL", courseId: null },
      ...sampleCourses.slice(0, 3).map((courseId) => ({ scope: "COURSE" as const, courseId })),
    ],
    snapshotMonth,
    5
  );
  let monthlyEqual = true;
  const globalSingle = await getMonthlyLeaderboard("GLOBAL", null, snapshotMonth, 5);
  if (JSON.stringify(globalSingle) !== JSON.stringify(monthlyBatch.get("GLOBAL:0") ?? [])) {
    monthlyEqual = false;
  }
  for (const courseId of sampleCourses.slice(0, 3)) {
    const single = await getMonthlyLeaderboard("COURSE", courseId, snapshotMonth, 5);
    if (JSON.stringify(single) !== JSON.stringify(monthlyBatch.get(`COURSE:${courseId}`) ?? [])) {
      monthlyEqual = false;
    }
  }
  check("برابری: جدول ماهانه دسته‌ای == تک‌دوره (snapshot)", monthlyEqual, {
    month: snapshotMonth,
    courses: sampleCourses.slice(0, 3),
  });

  // ---------- ۱۲) دادهٔ قبلی: نسخه قدیمی و جدید یک نتیجه می‌دهند ----------
  const legacyStudentId = (
    await prisma.studentScore.groupBy({
      by: ["studentId"],
      _count: { _all: true },
      orderBy: { _count: { studentId: "desc" } },
    })
  )[0]?.studentId;

  if (legacyStudentId) {
    const sums = await prisma.studentScore.aggregate({
      where: { studentId: legacyStudentId, isActive: true },
      _sum: { score: true },
    });
    const competitionSums = await prisma.competitionScore.aggregate({
      where: { studentId: legacyStudentId, isActive: true },
      _sum: { score: true },
    });
    const legacyOverview = await getStudentOverview(legacyStudentId);
    const expectedTotal = (sums._sum.score ?? 0) + (competitionSums._sum.score ?? 0);
    check(
      "دادهٔ قبلی: مجموع امتیاز کارنامه = مجموع رکوردهای فعال دیتابیس",
      Math.abs(legacyOverview.totalScore - expectedTotal) < 1e-6,
      { overview: legacyOverview.totalScore, expected: expectedTotal, scores: sums._sum.score, competitions: competitionSums._sum.score }
    );
    const legacyCourseRanks = await computeCourseRankings(
      legacyOverview.courses.map((row) => row.courseId)
    );
    check(
      "دادهٔ قبلی: رتبه هر دوره در کارنامه با رتبه‌بندی دوره هم‌خوان است",
      legacyOverview.courses.every((row) => {
        const ranking = legacyCourseRanks.get(row.courseId) ?? [];
        const found = ranking.find((item) => item.studentId === legacyStudentId);
        return (found?.rank ?? null) === row.rank && ranking.length === row.totalStudents;
      }),
      legacyOverview.courses.map((row) => ({
        courseId: row.courseId,
        rank: row.rank,
        total: row.totalStudents,
      }))
    );
  }

  // ---------- پاک‌سازی داده‌های تست ----------
  await prisma.monthlyLeaderboard.deleteMany({ where: { monthKey: TEST_MONTH } });
  await prisma.notification.deleteMany({ where: { userId: target.id, type: "ASSIGNMENT_PUBLISHED" } });
  await prisma.course.delete({ where: { id: course.id } }).catch(() => undefined);
  await prisma.user.deleteMany({
    where: { id: { in: [teacher.id, ...students.map((student) => student.id)] } },
  });

  const { size: dbSizeAfter } = await fs.stat(path.resolve(dbFile));
  check(
    "پاک‌سازی: داده‌های مصنوعی تست حذف شدند",
    (await prisma.user.count({ where: { username: { startsWith: prefix } } })) === 0 &&
      (await prisma.course.count({ where: { title: { contains: prefix } } })) === 0
  );

  const summary = {
    checkedAt: new Date().toISOString(),
    database: dbFile,
    month: TEST_MONTH,
    total: pass + fail,
    pass,
    fail,
    failures,
    dbSizeBefore,
    dbSizeAfter,
    results,
  };
  await fs.writeFile(
    path.join(OUT_DIR, "update12-tests.json"),
    JSON.stringify(summary, null, 2),
    "utf8"
  );
  console.log(`\n[test-update12] ${pass}/${pass + fail} checks passed`);
  if (fail > 0) console.log(`FAILED: ${failures.join(" | ")}`);
  await prisma.$disconnect();
  process.exit(fail === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error("[test-update12] crashed", error);
  await prisma.$disconnect();
  process.exit(1);
});
