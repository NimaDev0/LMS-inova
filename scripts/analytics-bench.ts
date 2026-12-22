/**
 * سنجش واقعی Performance تحلیل مدیریتی — قبل/بعد
 *
 *   npm run bench:analytics
 *
 * روی یک دیتابیس ایزوله موقت با داده حجیم اجرا می‌شود (دیتابیس واقعی
 * لمس نمی‌شود).
 *   oldRoute         = پیاده‌سازی قبلی Route (findMany همه رکوردها + تجمیع در حافظه) با بازه‌های قبلی
 *   legacySameRange  = همان روش قبلی، اما با بازه‌های جدید (برای مقایسه هم‌بازه)
 *   newAggregate     = Query تجمیعی دیتابیس (بدون کش)
 *   cacheCold/Warm   = getAdminAnalytics با کش امضادار
 *
 * زمان = میانه ۵ اجرا؛ تعداد Query = شمارش واقعی رویداد Prisma؛
 * ردیف‌ها = تعداد رکورد منتقل‌شده از دیتابیس به حافظه.
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.resolve("storage", "bench", "analytics-bench.db");
const RUNS = 5;
const DAY = 86_400_000;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.rm(TMP_DB, { force: true });
  // کپی ایزوله از دیتابیس موجود (ساختار واقعی بدون هیچ تغییر در فایل اصلی)
  await fs.copyFile(path.resolve("prisma", "dev.db"), TMP_DB);
  process.env.DATABASE_URL = `file:${TMP_DB}`;
  process.env.PRISMA_QUERY_LOG = "1";

  const { db } = await import("../src/lib/db");
  const analytics = await import("../src/lib/admin-analytics");
  const { dateToTehranParts } = await import("../src/lib/jalali");
  const { getAdminAnalytics, clearAnalyticsCache, queryAnalyticsFresh, resolveAnalyticsRange } = analytics;

  const tables = (
    await db.$queryRawUnsafe<{ name: string }[]>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '_prisma_migrations'`
    )
  ).map((row) => row.name);
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("PRAGMA defer_foreign_keys = ON");
    for (const table of tables) await tx.$executeRawUnsafe(`DELETE FROM "${table}"`);
  });

  // ---------- داده پایه برای FKها ----------
  const teacher = await db.user.create({
    data: { fullName: "Bench Teacher", username: "bench_teacher", passwordHash: "x", role: "TEACHER" },
  });
  const student0 = await db.user.create({
    data: { fullName: "Bench Student", username: "bench_student_0", passwordHash: "x", role: "STUDENT" },
  });
  const course = await db.course.create({ data: { title: "Bench Course" } });
  const session0 = await db.session.create({
    data: { courseId: course.id, title: "Bench Session", createdById: teacher.id },
  });
  const attSession = await db.attendanceSession.create({
    data: { sessionId: session0.id, courseId: course.id },
  });
  const session1 = await db.session.create({
    data: { courseId: course.id, title: "Bench Session B", createdById: teacher.id },
  });
  const attSession2 = await db.attendanceSession.create({
    data: { sessionId: session1.id, courseId: course.id },
  });
  const assignment0 = await db.assignment.create({
    data: {
      courseId: course.id,
      title: "Bench Assignment",
      maxScore: 100,
      dueAt: new Date(Date.now() + DAY),
    },
  });

  // ---------- درج حجیم: ۶۸۰٬۰۰۰ ردیف در ۹۰ روز ----------
  const now = Date.now();
  const SPAN = 90 * DAY; // بازه‌ها حداکثر ۳۰ روز هستند
  const base = now - SPAN;

  const counts = {
    users: 150_000,
    submissions: 150_000,
    attendance: 200_000,
    sessions: 60_000,
    assignments: 40_000,
    tickets: 80_000,
  };

  const t0 = performance.now();
  const seqBefore = await db.$queryRawUnsafe<{ seq: number | bigint }[]>(
    `SELECT seq FROM sqlite_sequence WHERE name = 'User'`
  );
  const firstBulkUserId = Number(seqBefore[0]?.seq ?? 0) + 1;

  await db.$executeRawUnsafe(
    `WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < ${counts.users})
     INSERT INTO "User" (fullName, username, passwordHash, role, isActive, createdAt, updatedAt)
     SELECT 'Bench ' || x, 'bench_u_' || x, 'x', 'STUDENT', 1,
            ${base} + ((x * 104729) % ${SPAN}), ${base} + ((x * 104729) % ${SPAN})
     FROM cnt`
  );
  await db.$executeRawUnsafe(
    `WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < ${counts.submissions})
     INSERT INTO "Submission" (assignmentId, studentId, status, firstSubmittedAt, lastSubmittedAt, firstVersionAt, createdAt, updatedAt)
     SELECT ${assignment0.id}, ${firstBulkUserId} + ((x - 1) % ${counts.users}), 'SUBMITTED',
            ${base} + ((x * 104723) % ${SPAN}), ${base} + ((x * 104723) % ${SPAN}),
            ${base} + ((x * 104723) % ${SPAN}), ${base} + ((x * 104723) % ${SPAN}),
            ${base} + ((x * 104723) % ${SPAN})
     FROM cnt`
  );
  await db.$executeRawUnsafe(
    `WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < ${counts.attendance})
     INSERT INTO "AttendanceRecord" (attendanceSessionId, studentId, courseId, status, createdAt, updatedAt)
     SELECT CASE WHEN x <= ${counts.users} THEN ${attSession.id} ELSE ${attSession2.id} END,
            ${firstBulkUserId} + ((x - 1) % ${counts.users}), ${course.id},
            CASE x % 5 WHEN 0 THEN 'PRESENT' WHEN 1 THEN 'ABSENT' WHEN 2 THEN 'LATE' WHEN 3 THEN 'EXCUSED' ELSE 'UNRECORDED' END,
            ${base} + ((x * 104717) % ${SPAN}), ${base} + ((x * 104717) % ${SPAN})
     FROM cnt`
  );
  await db.$executeRawUnsafe(
    `WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < ${counts.sessions})
     INSERT INTO "Session" (courseId, title, sortOrder, description, createdAt, updatedAt)
     SELECT ${course.id}, 'Bench Session ' || x, 0, '',
            ${base} + ((x * 104711) % ${SPAN}), ${base} + ((x * 104711) % ${SPAN})
     FROM cnt`
  );
  await db.$executeRawUnsafe(
    `WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < ${counts.assignments})
     INSERT INTO "Assignment" (courseId, title, description, maxScore, dueAt, publishedAt, createdAt, updatedAt)
     SELECT ${course.id}, 'Bench Assignment ' || x, '', 100,
            ${now + DAY}, ${base} + ((x * 104707) % ${SPAN}),
            ${base} + ((x * 104707) % ${SPAN}), ${base} + ((x * 104707) % ${SPAN})
     FROM cnt`
  );
  await db.$executeRawUnsafe(
    `WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < ${counts.tickets})
     INSERT INTO "Ticket" (studentId, subject, status, createdAt, updatedAt)
     SELECT ${student0.id}, 'Bench ticket ' || x, 'OPEN',
            ${base} + ((x * 104693) % ${SPAN}), ${base} + ((x * 104693) % ${SPAN})
     FROM cnt`
  );
  const seedMs = performance.now() - t0;
  const totalRows =
    counts.users +
    counts.submissions +
    counts.attendance +
    counts.sessions +
    counts.assignments +
    counts.tickets;
  console.log(`seeded ${totalRows.toLocaleString()} rows in ${seedMs.toFixed(0)} ms (isolated DB)`);

  // ---------- شمارش Query و ردیف ----------
  let queryCount = 0;
  let rowCount = 0;
  (db as unknown as { $on: (event: "query", cb: () => void) => void }).$on("query", () => {
    queryCount += 1;
  });

  const ATT = ["PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"] as const;
  type AttKey = (typeof ATT)[number];
  type OldInterval = "day" | "week" | "month";

  // ---------- «قبل»: همان Route قبلی (بازه‌های قدیمی: ۳۰ روز / ۱۲ هفته / ۱۲ ماه) ----------
  const OLD_BUCKETS: Record<OldInterval, number> = { day: 30, week: 12, month: 12 };
  const jalaliDay = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const jalaliMonth = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "long",
  });
  function shifted(date: Date): Date {
    const t = dateToTehranParts(date);
    return new Date(Date.UTC(t.gy, t.gm - 1, t.gd));
  }
  function dayKey(date: Date): string {
    const d = shifted(date);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }
  function weekKey(date: Date): string {
    const d = shifted(date);
    const dow = d.getUTCDay();
    const daysSinceSaturday = (dow + 1) % 7;
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    start.setUTCDate(start.getUTCDate() - daysSinceSaturday);
    return start.toISOString().slice(0, 10);
  }
  function oldKeyFor(date: Date, interval: OldInterval): string {
    if (interval === "day") return dayKey(date);
    if (interval === "week") return weekKey(date);
    return dayKey(date).slice(0, 7);
  }
  async function oldRoute(interval: OldInterval) {
    const count = OLD_BUCKETS[interval];
    const current = new Date();
    const buckets: { key: string; label: string }[] = [];
    const seen = new Set<string>();
    if (interval === "month") {
      const t = shifted(current);
      for (let i = count - 1; i >= 0; i -= 1) {
        const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1));
        const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        buckets.push({ key, label: jalaliMonth.format(d) });
      }
    } else {
      const step = interval === "day" ? DAY : 7 * DAY;
      for (let i = count - 1; i >= 0; i -= 1) {
        const d = new Date(current.getTime() - i * step);
        const key = oldKeyFor(d, interval);
        if (seen.has(key)) continue;
        seen.add(key);
        buckets.push({ key, label: jalaliDay.format(d) });
      }
    }
    const first = buckets[0]!.key;
    const [yy, mm, dd] = first.split("-").map(Number);
    const since = new Date(Date.UTC(yy!, (mm ?? 1) - 1, dd ?? 1));
    const where = { gte: since };

    const [learners, submissions, attendance, sessions, assignments, tickets] = await Promise.all([
      db.user.findMany({ where: { role: "STUDENT", createdAt: where }, select: { createdAt: true } }),
      db.submission.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
      db.attendanceRecord.findMany({ where: { createdAt: where }, select: { createdAt: true, status: true } }),
      db.session.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
      db.assignment.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
      db.ticket.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
    ]);
    rowCount =
      learners.length +
      submissions.length +
      attendance.length +
      sessions.length +
      assignments.length +
      tickets.length;

    const map = new Map<
      string,
      { learners: number; submissions: number; activity: number; attendance: Record<AttKey, number> }
    >();
    for (const b of buckets) {
      map.set(b.key, {
        learners: 0,
        submissions: 0,
        activity: 0,
        attendance: { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, UNRECORDED: 0 },
      });
    }
    const at = (date: Date) => map.get(oldKeyFor(date, interval));
    for (const r of learners) at(r.createdAt)!.learners += 1;
    for (const r of submissions) {
      const p = at(r.createdAt)!;
      p.submissions += 1;
      p.activity += 1;
    }
    for (const r of attendance) {
      const p = at(r.createdAt);
      if (p && (ATT as readonly string[]).includes(r.status)) p.attendance[r.status as AttKey] += 1;
    }
    for (const rows of [sessions, assignments, tickets]) {
      for (const r of rows) at(r.createdAt)!.activity += 1;
    }
    const series = buckets.map((b) => ({ key: b.key, label: b.label, ...map.get(b.key)! }));
    return { interval, rangeLabel: `old-${interval}`, series, generatedAt: new Date().toISOString() };
  }

  // ---------- «قبل با بازه جدید»: findMany + تجمیع در حافظه ----------
  async function legacySameRange(interval: "day" | "week" | "month") {
    const range = resolveAnalyticsRange(interval);
    const where = { gte: range.rangeStart, lte: range.rangeEnd };
    const [learners, submissions, attendance, sessions, assignments, tickets] = await Promise.all([
      db.user.findMany({ where: { role: "STUDENT", createdAt: where }, select: { createdAt: true } }),
      db.submission.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
      db.attendanceRecord.findMany({ where: { createdAt: where }, select: { createdAt: true, status: true } }),
      db.session.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
      db.assignment.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
      db.ticket.findMany({ where: { createdAt: where }, select: { createdAt: true } }),
    ]);
    rowCount =
      learners.length +
      submissions.length +
      attendance.length +
      sessions.length +
      assignments.length +
      tickets.length;
    const points = range.buckets.map(() => ({
      learners: 0,
      submissions: 0,
      activity: 0,
      attendance: { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, UNRECORDED: 0 },
    }));
    const idx = (date: Date): number => {
      if (interval === "day") return dateToTehranParts(date).hour;
      const t = dateToTehranParts(date);
      const key = `${t.gy}-${String(t.gm).padStart(2, "0")}-${String(t.gd).padStart(2, "0")}`;
      return range.buckets.findIndex((b) => b.key === key);
    };
    for (const r of learners) points[idx(r.createdAt)]!.learners += 1;
    for (const r of submissions) {
      const p = points[idx(r.createdAt)]!;
      p.submissions += 1;
      p.activity += 1;
    }
    for (const r of attendance) {
      const p = points[idx(r.createdAt)]!;
      if ((ATT as readonly string[]).includes(r.status)) p.attendance[r.status as AttKey] += 1;
    }
    for (const rows of [sessions, assignments, tickets]) {
      for (const r of rows) points[idx(r.createdAt)]!.activity += 1;
    }
    return { interval, rangeLabel: "legacy", series: points, generatedAt: new Date().toISOString() };
  }

  // ---------- شمارش ردیف‌های تجمیع برگشتی در Query جدید ----------
  let lastAggRows = 0;
  const originalQueryRaw = db.$queryRaw.bind(db);
  (db as unknown as { $queryRaw: typeof originalQueryRaw }).$queryRaw = (async (
    ...args: Parameters<typeof originalQueryRaw>
  ) => {
    const result = await originalQueryRaw(...args);
    if (Array.isArray(result)) lastAggRows = result.length;
    return result;
  }) as typeof originalQueryRaw;

  // ---------- مقایسه ----------
  const report: {
    name: string;
    oldMs: number;
    oldQ: number;
    oldRows: number;
    oldBytes: number;
    legacySameRangeMs: number;
    sameRangeRows: number;
    newMs: number;
    newQ: number;
    newRows: number;
    newBytes: number;
    coldMs: number;
    coldQ: number;
    warmMs: number;
    warmQ: number;
  }[] = [];

  for (const interval of ["day", "week", "month"] as const) {
    const oldTimes: number[] = [];
    const legacyTimes: number[] = [];
    const newTimes: number[] = [];
    let oldQ = 0;
    let oldRows = 0;
    let sameRangeRows = 0;
    let newQ = 0;
    let newRows = 0;

    for (let i = 0; i < RUNS; i += 1) {
      queryCount = 0;
      rowCount = 0;
      let start = performance.now();
      await oldRoute(interval);
      oldTimes.push(performance.now() - start);
      oldQ = Math.max(oldQ, queryCount);
      oldRows = Math.max(oldRows, rowCount);

      queryCount = 0;
      rowCount = 0;
      start = performance.now();
      await legacySameRange(interval);
      legacyTimes.push(performance.now() - start);
      sameRangeRows = Math.max(sameRangeRows, rowCount);

      queryCount = 0;
      lastAggRows = 0;
      start = performance.now();
      await queryAnalyticsFresh(resolveAnalyticsRange(interval));
      newTimes.push(performance.now() - start);
      newQ = Math.max(newQ, queryCount);
      newRows = Math.max(newRows, lastAggRows);
    }

    clearAnalyticsCache();
    queryCount = 0;
    let start = performance.now();
    const coldPayload = await getAdminAnalytics(interval);
    const coldMs = performance.now() - start;
    const coldQ = queryCount;

    queryCount = 0;
    const warmTimes: number[] = [];
    let warmPayload = coldPayload;
    for (let i = 0; i < RUNS; i += 1) {
      start = performance.now();
      warmPayload = await getAdminAnalytics(interval);
      warmTimes.push(performance.now() - start);
    }
    const warmQ = queryCount;
    const warmMs = median(warmTimes);

    const oldBytes = Buffer.byteLength(JSON.stringify(await oldRoute(interval)));
    const newBytes = Buffer.byteLength(JSON.stringify(coldPayload));

    report.push({
      name: interval,
      oldMs: median(oldTimes),
      oldQ,
      oldRows,
      oldBytes,
      legacySameRangeMs: median(legacyTimes),
      sameRangeRows,
      newMs: median(newTimes),
      newQ,
      newRows,
      newBytes,
      coldMs,
      coldQ,
      warmMs,
      warmQ,
    });
    console.log(
      `[${interval}] oldRoute: ${median(oldTimes).toFixed(2)}ms, ${oldQ}q, ${oldRows.toLocaleString()} rows, ${(oldBytes / 1024).toFixed(1)}KB | legacySameRange: ${median(legacyTimes).toFixed(2)}ms, ${sameRangeRows.toLocaleString()} rows | newAggregate: ${median(newTimes).toFixed(2)}ms, ${newQ}q, ${newRows} agg rows, ${(newBytes / 1024).toFixed(1)}KB | cacheCold=${coldMs.toFixed(2)}ms(${coldQ}q) cacheWarm=${warmMs.toFixed(2)}ms(${warmQ}q, ${warmPayload.cacheStatus})`
    );
  }

  // ---------- EXPLAIN QUERY PLAN کوئری واقعی ----------
  const r = resolveAnalyticsRange("month");
  const startMs = r.rangeStart.getTime();
  const endMs = r.rangeEnd.getTime();
  const explainSql = `EXPLAIN QUERY PLAN SELECT 'learners' AS metric, '' AS status, CAST((createdAt - ?) / ? AS INTEGER) AS bucket, COUNT(*) AS c FROM "User" WHERE role = 'STUDENT' AND createdAt >= ? AND createdAt <= ? GROUP BY 3`;
  const planRows = await db.$queryRawUnsafe(explainSql, startMs, r.bucketMs, startMs, endMs);
  console.log("EXPLAIN_QUERY_PLAN_BEFORE_INDEX:");
  for (const row of planRows as { detail?: string }[]) console.log("  " + (row.detail ?? JSON.stringify(row)));

  // ---------- آزمایش ایندکس پیشنهادی فقط روی کپی ایزوله ----------
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS bench_user_role_created ON "User"(role, createdAt)`);
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS bench_submission_created ON "Submission"(createdAt)`);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS bench_attendance_created_status ON "AttendanceRecord"(createdAt, status)`
  );
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS bench_session_created ON "Session"(createdAt)`);
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS bench_assignment_created ON "Assignment"(createdAt)`);
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS bench_ticket_created ON "Ticket"(createdAt)`);

  const indexedTimes: number[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    const start = performance.now();
    const payload = await queryAnalyticsFresh(resolveAnalyticsRange("month"));
    indexedTimes.push(performance.now() - start);
    void payload;
  }
  const planIndexed = await db.$queryRawUnsafe(explainSql, startMs, r.bucketMs, startMs, endMs);
  console.log(
    `[index experiment, isolated copy only] month aggregate median=${median(indexedTimes).toFixed(2)}ms`
  );
  console.log("EXPLAIN_QUERY_PLAN_WITH_INDEX:");
  for (const row of planIndexed as { detail?: string }[]) console.log("  " + (row.detail ?? JSON.stringify(row)));

  console.log("SUMMARY_JSON " + JSON.stringify({ totalRows, report }));

  await db.$disconnect();
  await fs.rm(TMP_DB, { force: true });
  await fs.rm(`${TMP_DB}-journal`, { force: true });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
