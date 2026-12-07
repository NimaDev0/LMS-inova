/**
 * Mode B — anonymized copy of the application database, prepared for a comparison run.
 *
 *  - Source is the read-only copy made at the start (benchmark-results/.../db/benchmark.db).
 *  - Every user is renamed/renumbered, PII columns cleared, all pre-existing sessions deleted.
 *  - Time-stamped relations, row counts and score distributions stay intact.
 *  - New sessions are created ONLY for anonymized test sessions used by the harness.
 *
 * Usage: node scripts/benchmark/prepare-mode-b.mjs --db <copy> --students 60 --out <dir>
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { RESULTS_ROOT, ensureDir, num, parseArgs } from "./lib/util.mjs";

const args = parseArgs();
const DB = path.resolve(args.db ?? path.join(RESULTS_ROOT, "db", "anonymized.db"));
const OUT = ensureDir(path.resolve(args.out ?? path.join(RESULTS_ROOT, "mode-b")));
const LIMIT = num(args.students, 60);

if (!DB.includes("benchmark-results")) {
  console.error("REFUSED: Mode B must operate on a copy inside benchmark-results");
  process.exit(3);
}
process.env.DATABASE_URL = `file:${DB.replace(/\\/g, "/")}`;
const db = new PrismaClient();

async function main() {
  const passwordHash = await hash("Bench!Pass2026", {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const users = await db.user.findMany({ orderBy: { id: "asc" }, select: { id: true, role: true } });
  let renamed = 0;
  for (const user of users) {
    await db.user.update({
      where: { id: user.id },
      data: {
        fullName: `کاربر ناشناس ${String(renamed + 1).padStart(4, "0")}`,
        username: `anon.${user.role.toLowerCase()}.${user.id}`,
        passwordHash,
        phone: null,
        nationalId: null,
        parentPhone: null,
        avatarKey: null,
        deactivationReason: null,
        deactivationAmount: null,
        deactivationPayUrl: null,
        deactivationPayTitle: null,
      },
    });
    renamed += 1;
  }
  const deletedSessions = await db.authSession.deleteMany({});

  const students = await db.user.findMany({
    where: { role: "STUDENT", isActive: true },
    orderBy: { id: "asc" },
    take: LIMIT,
    select: { id: true, username: true },
  });

  const expiry = new Date(Date.now() + 7 * 86400000);
  const catalog = [];
  for (const student of students) {
    const token = randomBytes(32).toString("base64url");
    await db.authSession.create({
      data: {
        userId: student.id,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        expiresAt: expiry,
      },
    });

    // Only active courses are reachable for a student (inactive ones return 404 by design).
    const enrollments = await db.courseEnrollment.findMany({
      where: { studentId: student.id, course: { isActive: true } },
      select: { courseId: true },
    });
    const courseIds = enrollments.map((e) => e.courseId);
    const sessions = await db.session.findMany({
      where: { courseId: { in: courseIds }, course: { isActive: true } },
      select: { id: true },
      take: 12,
    });
    const materials = await db.material.findMany({
      where: { type: "FILE", sessionId: { in: sessions.map((s) => s.id) } },
      select: { id: true },
      take: 12,
    });
    const assignments = await db.assignment.findMany({
      where: {
        courseId: { in: courseIds },
        isActive: true,
        isArchived: false,
        publishedAt: { lte: new Date() },
      },
      select: { id: true },
      take: 8,
    });
    const tickets = await db.ticket.findMany({ where: { studentId: student.id }, select: { id: true }, take: 4 });
    const competitions = await db.competition.findMany({
      where: {
        isActive: true,
        OR: [{ audienceType: "GLOBAL" }, { courseId: { in: courseIds } }],
      },
      select: { id: true },
      take: 8,
    });

    catalog.push({
      userId: student.id,
      username: student.username,
      token,
      courses: courseIds,
      sessions: sessions.map((s) => s.id),
      materials: materials.map((m) => m.id),
      assignments: assignments.map((a) => a.id),
      tickets: tickets.map((t) => t.id),
      competitions: competitions.map((c) => c.id),
    });
  }

  writeFileSync(path.join(OUT, "catalog.json"), JSON.stringify(catalog));
  const report = {
    mode: "B-anonymized-copy",
    database: DB,
    usersAnonymized: renamed,
    sessionsDeleted: deletedSessions.count,
    testSessionsCreated: catalog.length,
    preparedAt: new Date().toISOString(),
    note: "No real names, usernames, phones, national IDs, parent phones or sessions remain in the copy. Files are not served from the original storage.",
  };
  writeFileSync(path.join(OUT, "dataset.json"), JSON.stringify(report, null, 2));
  console.log("[mode-b]", report);
  await db.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await db.$disconnect();
  process.exit(1);
});
