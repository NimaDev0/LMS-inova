/**
 * Section 5 — SQLite + Prisma analysis on the isolated database (read-only).
 *  - pragmas actually in effect
 *  - file/WAL/SHM sizes, page stats
 *  - row counts and indexes
 *  - EXPLAIN QUERY PLAN for the queries behind the main screens (SCAN vs SEARCH)
 *  - measured latency of each query shape, sequentially, without HTTP
 */
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { Histogram } from "./lib/stats.mjs";
import { RESULTS_ROOT, ensureDir, num, parseArgs } from "./lib/util.mjs";

const args = parseArgs();
const DB = path.resolve(args.db ?? path.join(RESULTS_ROOT, "db", "benchmark-a.db"));
const OUT = ensureDir(path.resolve(args.out ?? path.join(RESULTS_ROOT, "db-analysis")));
const ITERATIONS = num(args.iterations, 30);

if (!DB.includes("benchmark-results")) {
  console.error("REFUSED: analysis must target a database inside benchmark-results");
  process.exit(3);
}
process.env.DATABASE_URL = `file:${DB.replace(/\\/g, "/")}`;
const db = new PrismaClient();

const TABLES = [
  "User",
  "Course",
  "CourseEnrollment",
  "Session",
  "Material",
  "TeacherCourse",
  "Assignment",
  "AssignmentRecipient",
  "Submission",
  "SubmissionVersion",
  "SubmissionEvaluation",
  "StudentScore",
  "ScoreHistory",
  "GamificationRank",
  "GamificationBadge",
  "StudentBadge",
  "MonthlyLeaderboard",
  "Notification",
  "AuditLog",
  "AppSetting",
  "AttendanceSession",
  "AttendanceRecord",
  "AttendanceQrToken",
  "ScheduleSlot",
  "Ticket",
  "TicketMessage",
  "TicketAttachment",
  "Competition",
  "CompetitionParticipant",
  "CompetitionSubmission",
  "CompetitionJudgment",
  "CompetitionScore",
  "AuthSession",
];

const QUERIES = [
  {
    key: "dashboard.courses",
    sql: `SELECT "Course"."id","Course"."title" FROM "Course" WHERE "Course"."isActive" = 1 AND EXISTS (SELECT 1 FROM "CourseEnrollment" WHERE "CourseEnrollment"."studentId" = ? AND "CourseEnrollment"."courseId" = "Course"."id") ORDER BY "Course"."createdAt" DESC`,
    params: (u) => [u.studentId],
  },
  {
    key: "dashboard.assignments",
    sql: `SELECT "Assignment"."id","Assignment"."title","Assignment"."dueAt" FROM "Assignment" WHERE "Assignment"."isActive" = 1 AND "Assignment"."isArchived" = 0 AND "Assignment"."publishedAt" <= ? AND EXISTS (SELECT 1 FROM "Course" WHERE "Course"."id" = "Assignment"."courseId" AND "Course"."isActive" = 1 AND EXISTS (SELECT 1 FROM "CourseEnrollment" WHERE "CourseEnrollment"."studentId" = ? AND "CourseEnrollment"."courseId" = "Course"."id")) ORDER BY "Assignment"."dueAt" ASC LIMIT 60`,
    params: (u) => [new Date().toISOString(), u.studentId],
  },
  {
    key: "dashboard.attendance.groupBy",
    sql: `SELECT "AttendanceRecord"."status", COUNT(*) AS c FROM "AttendanceRecord" WHERE "AttendanceRecord"."studentId" = ? GROUP BY "AttendanceRecord"."status"`,
    params: (u) => [u.studentId],
  },
  {
    key: "dashboard.notifications",
    sql: `SELECT "Notification"."id","Notification"."title" FROM "Notification" WHERE "Notification"."userId" = ? ORDER BY "Notification"."createdAt" DESC LIMIT 4`,
    params: (u) => [u.studentId],
  },
  {
    key: "dashboard.openTickets",
    sql: `SELECT COUNT(*) AS c FROM "Ticket" WHERE "Ticket"."studentId" = ? AND "Ticket"."status" = 'OPEN'`,
    params: (u) => [u.studentId],
  },
  {
    key: "gamification.overallRanking",
    sql: `SELECT "StudentScore"."studentId", SUM("StudentScore"."score") AS s, MIN("StudentScore"."createdAt") AS first FROM "StudentScore" WHERE "StudentScore"."isActive" = 1 GROUP BY "StudentScore"."studentId"`,
    params: () => [],
  },
  {
    key: "gamification.competitionTotals",
    sql: `SELECT "CompetitionScore"."studentId", "CompetitionScore"."score" FROM "CompetitionScore" WHERE "CompetitionScore"."isActive" = 1`,
    params: () => [],
  },
  {
    key: "gamification.monthlyRanking",
    sql: `SELECT "StudentScore"."studentId", SUM("StudentScore"."score") AS s FROM "StudentScore" WHERE "StudentScore"."isActive" = 1 AND "StudentScore"."monthKey" = ? GROUP BY "StudentScore"."studentId"`,
    params: (u) => [u.monthKey],
  },
  {
    key: "gamification.allStudentNames",
    sql: `SELECT "User"."id","User"."fullName" FROM "User" WHERE "User"."id" IN (SELECT "studentId" FROM "StudentScore" WHERE "isActive" = 1)`,
    params: () => [],
  },
  {
    key: "courses.detail.sessions",
    sql: `SELECT "Session"."id","Session"."title" FROM "Session" WHERE "Session"."courseId" = ? ORDER BY "Session"."sortOrder" ASC, "Session"."id" ASC`,
    params: (u) => [u.courseId],
  },
  {
    key: "sessions.materials",
    sql: `SELECT "Material"."id","Material"."title" FROM "Material" WHERE "Material"."sessionId" = ? ORDER BY "Material"."createdAt" ASC`,
    params: (u) => [u.sessionId],
  },
  {
    key: "files.accessCheck",
    sql: `SELECT "CourseEnrollment"."id" FROM "CourseEnrollment" WHERE "CourseEnrollment"."studentId" = ? AND "CourseEnrollment"."courseId" = ?`,
    params: (u) => [u.studentId, u.courseId],
  },
  {
    key: "leaderboard.competition",
    sql: `SELECT "CompetitionJudgment"."studentId", "CompetitionJudgment"."score" FROM "CompetitionJudgment" WHERE "CompetitionJudgment"."isCurrent" = 1 ORDER BY "CompetitionJudgment"."score" DESC LIMIT 50`,
    params: () => [],
  },
  {
    key: "notifications.api.list",
    sql: `SELECT "Notification"."id","Notification"."title","Notification"."createdAt" FROM "Notification" WHERE "Notification"."userId" = ? ORDER BY "Notification"."createdAt" DESC LIMIT 15`,
    params: (u) => [u.studentId],
  },
  {
    key: "notifications.api.unreadCount",
    sql: `SELECT COUNT(*) AS c FROM "Notification" WHERE "Notification"."userId" = ? AND "Notification"."isRead" = 0`,
    params: (u) => [u.studentId],
  },
  {
    key: "tickets.list",
    sql: `SELECT "Ticket"."id","Ticket"."subject","Ticket"."updatedAt" FROM "Ticket" WHERE "Ticket"."studentId" = ? ORDER BY "Ticket"."updatedAt" DESC`,
    params: (u) => [u.studentId],
  },
  {
    key: "attendance.history",
    sql: `SELECT "AttendanceRecord"."id","AttendanceRecord"."status" FROM "AttendanceRecord" WHERE "AttendanceRecord"."studentId" = ? AND "AttendanceRecord"."courseId" = ? ORDER BY "AttendanceRecord"."id" DESC`,
    params: (u) => [u.studentId, u.courseId],
  },
];

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

async function main() {
  const pragmas = {};
  for (const name of [
    "journal_mode",
    "busy_timeout",
    "synchronous",
    "foreign_keys",
    "cache_size",
    "page_size",
    "page_count",
    "freelist_count",
    "mmap_size",
    "temp_store",
    "locking_mode",
    "wal_autocheckpoint",
  ]) {
    try {
      const rows = await db.$queryRawUnsafe(`PRAGMA ${name}`);
      const raw = rows[0]?.[name] ?? rows[0] ?? null;
      pragmas[name] = typeof raw === "bigint" ? Number(raw) : raw;
    } catch (e) {
      pragmas[name] = `error: ${e.message}`;
    }
  }

  const counts = {};
  for (const table of TABLES) {
    const rows = await db.$queryRawUnsafe(`SELECT COUNT(*) AS c FROM "${table}"`);
    counts[table] = Number(rows[0].c);
  }

  const indexes = await db.$queryRawUnsafe(
    `SELECT name, tbl_name, sql FROM sqlite_master WHERE type = 'index' ORDER BY tbl_name, name`
  );

  const student = await db.user.findFirstOrThrow({
    where: { username: { startsWith: "bench.student" } },
    select: { id: true },
  });
  const enrollment = await db.courseEnrollment.findFirstOrThrow({
    where: { studentId: student.id },
    select: { courseId: true },
  });
  const session = await db.session.findFirstOrThrow({
    where: { courseId: enrollment.courseId },
    select: { id: true },
  });
  const ctx = {
    studentId: student.id,
    courseId: enrollment.courseId,
    sessionId: session.id,
    monthKey: new Date().toISOString().slice(0, 7),
  };

  const plans = [];
  for (const q of QUERIES) {
    const planRows = await db.$queryRawUnsafe(`EXPLAIN QUERY PLAN ${q.sql}`, ...q.params(ctx));
    const plan = planRows.map((r) => String(r.detail)).join(" | ");
    plans.push({
      key: q.key,
      plan,
      fullScan: /SCAN /.test(plan) && !/USING (COVERING )?INDEX/.test(plan),
      temporaryBTree: /TEMP B-TREE/.test(plan),
    });
  }

  const timings = [];
  for (const q of QUERIES) {
    const hist = new Histogram();
    const values = [];
    for (let i = 0; i < ITERATIONS; i += 1) {
      const start = process.hrtime.bigint();
      await db.$queryRawUnsafe(q.sql, ...q.params(ctx));
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      hist.add(ms);
      values.push(ms);
    }
    timings.push({
      key: q.key,
      iterations: ITERATIONS,
      avgMs: Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(3)),
      p50Ms: Number(percentile(values, 50).toFixed(3)),
      p95Ms: Number(percentile(values, 95).toFixed(3)),
      maxMs: Number(Math.max(...values).toFixed(3)),
    });
  }

  const report = {
    databasePath: DB,
    analyzedAt: new Date().toISOString(),
    pragmas,
    rowCounts: counts,
    indexes: indexes.map((i) => ({ name: i.name, table: i.tbl_name })),
    plans,
    timings,
    note:
      "EXPLAIN QUERY PLAN and timings use the same SQL shapes Prisma emits for each screen; they are executed sequentially (no HTTP, no concurrency).",
  };
  const json = JSON.stringify(report, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 2);
  writeFileSync(path.join(OUT, "db-analysis.json"), json);
  console.log(
    JSON.stringify(
      {
        pragmas,
        counts,
        slowest: timings.slice().sort((a, b) => b.p95Ms - a.p95Ms).slice(0, 8),
        scans: plans.filter((p) => p.fullScan),
      },
      (_k, v) => (typeof v === "bigint" ? Number(v) : v),
      2
    )
  );
  await db.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await db.$disconnect();
  process.exit(1);
});
