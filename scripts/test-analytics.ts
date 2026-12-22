/**
 * تست صحت بازه‌های زمانی تحلیل مدیریتی (روزانه/هفتگی/ماهانه)
 *
 *   npm run test:analytics
 *
 * روی یک دیتابیس ایزوله موقت اجرا می‌شود (هیچ تغییری در دیتابیس واقعی
 * داده نمی‌شود) و مرز نیمه‌شب تهران، ابتدا/انتهای بازه‌ها، تجمیع دیتابیس،
 * کش سرد/گرم و ابطال کش با تغییر داده را بررسی می‌کند.
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.resolve("storage", "bench", "analytics-test.db");

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`MISMATCH ${label}\n  actual:   ${a}\n  expected: ${b}`);
}

const HOUR = 3_600_000;
const DAY = 86_400_000;

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.rm(TMP_DB, { force: true });
  // کپی ایزوله از دیتابیس موجود (ساختار واقعی بدون هیچ تغییر در فایل اصلی)
  await fs.copyFile(path.resolve("prisma", "dev.db"), TMP_DB);
  process.env.DATABASE_URL = `file:${TMP_DB}`;
  process.env.PRISMA_QUERY_LOG = "1";

  const { db } = await import("../src/lib/db");
  const tables = (
    await db.$queryRawUnsafe<{ name: string }[]>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '_prisma_migrations'`
    )
  ).map((row) => row.name);
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("PRAGMA defer_foreign_keys = ON");
    for (const table of tables) await tx.$executeRawUnsafe(`DELETE FROM "${table}"`);
  });
  const analytics = await import("../src/lib/admin-analytics");
  const { dateToTehranParts } = await import("../src/lib/jalali");
  const { getAdminAnalytics, clearAnalyticsCache, resolveAnalyticsRange } = analytics;

  let queryCount = 0;
  (db as unknown as { $on: (event: "query", cb: () => void) => void }).$on("query", () => {
    queryCount += 1;
  });

  // ---------- ساخت داده پایه ----------
  const teacher = await db.user.create({
    data: { fullName: "Teacher Base", username: "teacher_base", passwordHash: "x", role: "TEACHER" },
  });
  const course = await db.course.create({ data: { title: "Analytics Test Course" } });
  const farPast = new Date("2026-01-01T00:00:00.000Z");
  const sessionRow = await db.session.create({
    data: {
      courseId: course.id,
      title: "S0",
      createdById: teacher.id,
      createdAt: farPast,
      updatedAt: farPast,
    },
  });
  const attSession = await db.attendanceSession.create({
    data: { sessionId: sessionRow.id, courseId: course.id },
  });
  const baseAssignment = await db.assignment.create({
    data: {
      courseId: course.id,
      title: "A0",
      maxScore: 100,
      dueAt: new Date("2026-12-31T00:00:00Z"),
    },
  });

  // NOW = 2026-12-22 15:30 تهران
  const NOW = new Date("2026-12-22T12:00:00.000Z");
  const rangeDay = resolveAnalyticsRange("day", NOW);
  const rangeWeek = resolveAnalyticsRange("week", NOW);
  const rangeMonth = resolveAnalyticsRange("month", NOW);

  // مرزها را صریح بررسی می‌کنیم
  eq(rangeDay.rangeStart.toISOString(), "2026-12-21T20:30:00.000Z", "day start = 00:00 تهران");
  eq(rangeDay.rangeEnd.toISOString(), "2026-12-22T20:29:59.999Z", "day end = 23:59:59.999 تهران");
  eq(rangeWeek.rangeStart.toISOString(), "2026-12-15T20:30:00.000Z", "week start = ۶ روز قبل 00:00 تهران");
  eq(rangeMonth.rangeStart.toISOString(), "2026-11-22T20:30:00.000Z", "month start = ۲۹ روز قبل 00:00 تهران");
  assert(rangeDay.buckets.length === 24, "day has 24 hourly buckets");
  assert(rangeWeek.buckets.length === 7, "week has 7 daily buckets");
  assert(rangeMonth.buckets.length === 30, "month has 30 daily buckets");

  // لحظه‌های مرزی (به وقت تهران)
  const markers: { name: string; at: Date; status: string }[] = [
    { name: "month_before", at: new Date("2026-11-22T20:29:59.999Z"), status: "PRESENT" },
    { name: "month_start", at: new Date("2026-11-22T20:30:00.000Z"), status: "ABSENT" },
    { name: "week_before", at: new Date("2026-12-15T20:29:59.999Z"), status: "LATE" },
    { name: "week_start", at: new Date("2026-12-15T20:30:00.000Z"), status: "EXCUSED" },
    { name: "day_before", at: new Date("2026-12-21T20:29:59.999Z"), status: "PRESENT" },
    { name: "day_start", at: new Date("2026-12-21T20:30:00.000Z"), status: "ABSENT" },
    { name: "day_hour_3", at: new Date("2026-12-22T00:00:00.000Z"), status: "UNRECORDED" },
    { name: "day_hour_13", at: new Date("2026-12-22T10:15:00.000Z"), status: "PRESENT" },
    { name: "day_end", at: new Date("2026-12-22T20:29:59.999Z"), status: "LATE" },
    { name: "after_today", at: new Date("2026-12-22T20:30:00.000Z"), status: "PRESENT" },
  ];

  for (const marker of markers) {
    const student = await db.user.create({
      data: {
        fullName: marker.name,
        username: `s_${marker.name}`,
        passwordHash: "x",
        role: "STUDENT",
        createdAt: marker.at,
        updatedAt: marker.at,
      },
    });
    const assignment = await db.assignment.create({
      data: {
        courseId: course.id,
        title: `A-${marker.name}`,
        maxScore: 100,
        dueAt: new Date("2026-12-31T00:00:00Z"),
        createdAt: marker.at,
        updatedAt: marker.at,
      },
    });
    await db.session.create({
      data: { courseId: course.id, title: `S-${marker.name}`, createdAt: marker.at, updatedAt: marker.at },
    });
    await db.ticket.create({
      data: { studentId: student.id, subject: `T-${marker.name}`, createdAt: marker.at, updatedAt: marker.at },
    });
    await db.submission.create({
      data: {
        assignmentId: assignment.id,
        studentId: student.id,
        createdAt: marker.at,
        updatedAt: marker.at,
        firstSubmittedAt: marker.at,
        lastSubmittedAt: marker.at,
        firstVersionAt: marker.at,
      },
    });
    await db.attendanceRecord.create({
      data: {
        attendanceSessionId: attSession.id,
        studentId: student.id,
        courseId: course.id,
        status: marker.status,
        createdAt: marker.at,
        updatedAt: marker.at,
      },
    });
  }
  // رکورد پایه بدون ارتباط با مرزها (برای FKها)
  await db.assignment.delete({ where: { id: baseAssignment.id } });

  // ---------- مرجع (محاسبه مستقیم از رکوردهای خام با ساعت تهران) ----------
  async function legacyGroundTruth(interval: "day" | "week" | "month", now: Date) {
    const range = resolveAnalyticsRange(interval, now);
    const where = { gte: range.rangeStart, lte: range.rangeEnd };
    const [learners, submissions, attendance, sessions, assignments, tickets] = await Promise.all([
      db.user.findMany({ where: { role: "STUDENT", createdAt: where }, select: { createdAt: true } }),
      db.submission.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
      db.attendanceRecord.findMany({ where: { createdAt: where }, select: { createdAt: true, status: true } }),
      db.session.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
      db.assignment.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
      db.ticket.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
    ]);

    function indexOf(date: Date): number {
      if (interval === "day") return dateToTehranParts(date).hour;
      const t = dateToTehranParts(date);
      const key = `${t.gy}-${String(t.gm).padStart(2, "0")}-${String(t.gd).padStart(2, "0")}`;
      return range.buckets.findIndex((b) => b.key === key);
    }
    const empty = (): Record<string, number> => ({
      PRESENT: 0,
      ABSENT: 0,
      LATE: 0,
      EXCUSED: 0,
      UNRECORDED: 0,
    });
    const series = range.buckets.map((b) => ({
      key: b.key,
      label: b.label,
      learners: 0,
      submissions: 0,
      activity: 0,
      attendance: empty(),
    }));
    for (const r of learners) series[indexOf(r.createdAt)]!.learners += 1;
    for (const r of submissions) {
      const p = series[indexOf(r.createdAt)]!;
      p.submissions += 1;
      p.activity += 1;
    }
    for (const r of attendance) {
      const p = series[indexOf(r.createdAt)]!;
      p.attendance[r.status] = (p.attendance[r.status] ?? 0) + 1;
    }
    for (const rows of [sessions, assignments, tickets]) {
      for (const r of rows) series[indexOf(r.createdAt)]!.activity += 1;
    }
    const totals = {
      learners: series.reduce((s, p) => s + p.learners, 0),
      submissions: series.reduce((s, p) => s + p.submissions, 0),
      activity: series.reduce((s, p) => s + p.activity, 0),
      attendance: series.reduce(
        (acc, p) => {
          for (const k of Object.keys(acc)) acc[k]! += p.attendance[k] ?? 0;
          return acc;
        },
        empty()
      ),
    };
    return { range, series, totals };
  }

  // ---------- مقایسه خروجی جدید با مرجع ----------
  for (const interval of ["day", "week", "month"] as const) {
    const truth = await legacyGroundTruth(interval, NOW);
    const actual = await analytics.queryAnalyticsFresh(resolveAnalyticsRange(interval, NOW));
    eq(
      actual.series.map((p) => ({ ...p, attendance: { ...p.attendance } })),
      truth.series.map((p) => ({ ...p })),
      `${interval} series`
    );
    eq(actual.totals, truth.totals, `${interval} totals`);

    // انتظار دقیق بر اساس نشانگرها
    const inRange = markers.filter(
      (m) => m.at >= truth.range.rangeStart && m.at <= truth.range.rangeEnd
    );
    const expectedInRange =
      interval === "day" ? inRange.filter((m) => m.name.startsWith("day_") || m.name === "after_today") : inRange;
    // after_today خارج از بازه روز است
    const dayInRange = markers.filter(
      (m) => ["day_start", "day_hour_3", "day_hour_13", "day_end"].includes(m.name)
    );
    const weekInRange = markers.filter((m) =>
      ["week_start", "day_before", "day_start", "day_hour_3", "day_hour_13", "day_end"].includes(m.name)
    );
    const monthInRange = markers.filter((m) =>
      [
        "month_start",
        "week_before",
        "week_start",
        "day_before",
        "day_start",
        "day_hour_3",
        "day_hour_13",
        "day_end",
      ].includes(m.name)
    );
    const expected =
      interval === "day" ? dayInRange : interval === "week" ? weekInRange : monthInRange;
    void expectedInRange;
    eq(actual.totals.learners, expected.length, `${interval} learners exact`);
    eq(actual.totals.submissions, expected.length, `${interval} submissions exact`);
    eq(actual.totals.activity, expected.length * 4, `${interval} activity exact`);
    const attTotal = Object.values(actual.totals.attendance).reduce((s, v) => s + v, 0);
    eq(attTotal, expected.length, `${interval} attendance exact`);
    console.log(
      `PASS ${interval}: learners=${actual.totals.learners} submissions=${actual.totals.submissions} activity=${actual.totals.activity} attendance=${attTotal}`
    );
  }

  // بلوک ساعتی روزانه: نشانگر ۱۳:۴۵ تهران باید در سطل ساعت ۱۳ باشد
  const dayFresh = await analytics.queryAnalyticsFresh(resolveAnalyticsRange("day", NOW));
  const hour13 = dayFresh.series.find((p) => p.key === "h13")!;
  const hour3 = dayFresh.series.find((p) => p.key === "h3")!;
  const hour0 = dayFresh.series.find((p) => p.key === "h0")!;
  assert(hour13.learners === 1, "hour 13 bucket has 1 learner");
  assert(hour3.learners === 1, "hour 3 bucket has 1 learner");
  assert(hour0.learners === 1, "hour 0 bucket has day_start marker");
  assert(dayFresh.series.filter((p) => p.key === "h23").length === 1, "hour 23 bucket exists");
  console.log("PASS hourly bucketing: h0=1 h3=1 h13=1");

  // ---------- مرز نیمه‌شب تهران: یک میلی‌ثانیه قبل و بعد ----------
  const beforeMidnight = new Date("2026-12-22T20:29:59.999Z"); // ۲۳:۵۹:۵۹.۹۹۹ تهران ۲۲ آذر
  const atMidnight = new Date("2026-12-22T20:30:00.000Z"); // ۰۰:۰۰:۰۰ تهران ۲۳ آذر
  const resBefore = await analytics.queryAnalyticsFresh(resolveAnalyticsRange("day", beforeMidnight));
  const resAt = await analytics.queryAnalyticsFresh(resolveAnalyticsRange("day", atMidnight));
  // در لحظه beforeMidnight، نشانگر day_end (همان لحظه) داخل روز ۲۲ آذر است؛ نشانگر after_today خارج است
  eq(resBefore.totals.learners, 4, "before midnight day includes day markers up to 23:59:59.999");
  eq(resAt.totals.learners, 1, "after midnight day includes only after_today marker");
  assert(
    Date.parse(resBefore.rangeEnd) === beforeMidnight.getTime(),
    "rangeEnd equals 23:59:59.999 Tehran"
  );
  eq(resAt.rangeStart, "2026-12-22T20:30:00.000Z", "new day starts at 00:00 Tehran");
  console.log("PASS Tehran midnight boundary (1ms before/after)");

  // ---------- کش: سرد، گرم، هم‌زمانی، ابطال با تغییر داده ----------
  clearAnalyticsCache();
  queryCount = 0;
  const cold = await getAdminAnalytics("day", NOW);
  const coldQueries = queryCount;
  eq(cold.cacheStatus, "miss", "first call is cache miss");
  assert(coldQueries === 1, `cold miss runs 1 aggregate query (got ${coldQueries})`);

  queryCount = 0;
  const warm = await getAdminAnalytics("day", NOW);
  const warmQueries = queryCount;
  eq(warm.cacheStatus, "hit", "second call is cache hit");
  assert(warmQueries === 0, `warm hit runs 0 DB queries (got ${warmQueries})`);
  eq(warm.totals, cold.totals, "warm result equals cold result");

  // درخواست‌های هم‌زمان روی کش سرد: فقط یک Query تجمیعی
  clearAnalyticsCache();
  queryCount = 0;
  const concurrent = await Promise.all(
    Array.from({ length: 5 }, () => getAdminAnalytics("week", NOW))
  );
  const concurrentQueries = queryCount;
  assert(
    concurrent.every((p) => JSON.stringify(p.totals) === JSON.stringify(concurrent[0]!.totals)),
    "concurrent requests return identical data"
  );
  assert(
    concurrentQueries === 1,
    `5 concurrent cold requests coalesce into 1 query (got ${concurrentQueries})`
  );

  // تغییر داده → ابطال کش
  const markerAt = new Date("2026-12-22T11:00:00.000Z"); // ۱۴:۳۰ تهران ۲۲ آذر
  const newStudent = await db.user.create({
    data: {
      fullName: "cache_invalidator",
      username: "cache_invalidator",
      passwordHash: "x",
      role: "STUDENT",
      createdAt: markerAt,
      updatedAt: markerAt,
    },
  });
  void newStudent;
  const afterChange = await getAdminAnalytics("day", NOW);
  eq(afterChange.cacheStatus, "miss", "data change invalidates cache");
  eq(afterChange.totals.learners, cold.totals.learners + 1, "new row appears in fresh result");
  const afterChangeWarm = await getAdminAnalytics("day", NOW);
  eq(afterChangeWarm.cacheStatus, "hit", "cache is warm again after recompute");
  console.log(
    `PASS cache: cold=${coldQueries} query, warm=${warmQueries} queries, concurrent(5)=${concurrentQueries} query, invalidation works`
  );

  // تغییر بازه → کلید کش مستقل
  clearAnalyticsCache();
  const dayRes = await getAdminAnalytics("day", NOW);
  eq(dayRes.cacheStatus, "miss", "day key");
  const weekRes = await getAdminAnalytics("week", NOW);
  eq(weekRes.cacheStatus, "miss", "week key is separate from day");
  const monthRes = await getAdminAnalytics("month", NOW);
  eq(monthRes.cacheStatus, "miss", "month key is separate");
  console.log("PASS separate cache keys per interval/range");

  assert(HOUR === 3_600_000 && DAY === 86_400_000, "constants");
  await db.$disconnect();
  await fs.rm(TMP_DB, { force: true });
  await fs.rm(`${TMP_DB}-journal`, { force: true });
  console.log("ALL ANALYTICS CORRECTNESS TESTS PASSED");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
