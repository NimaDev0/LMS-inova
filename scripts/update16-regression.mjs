/**
 * Update 16 — سنجش زمان پاسخ و تعداد کوئری صفحات (روی سرور آزمایشی ایزوله)
 *
 * اجرا (سرور باید با PRISMA_QUERY_LOG=1 و همین دیتابیس بالا آمده باشد):
 *   BASE_URL=http://127.0.0.1:3100 LOG_FILE=storage/bench/update16/dev.log \
 *   DATABASE_URL="file:<absolute>/storage/bench/update16/work.db" npx tsx scripts/update16-regression.mjs
 */
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const url = process.env.DATABASE_URL ?? "";
if (!/storage[\\/]bench[\\/]update16[\\/]/.test(url)) {
  console.error("REFUSED: DATABASE_URL must point inside storage/bench/update16 — got:", url);
  process.exit(1);
}
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const LOG_FILE = process.env.LOG_FILE ?? "storage/bench/update16/dev.log";

const db = new PrismaClient();

async function createSession(userId) {
  const token = randomBytes(32).toString("base64url");
  await db.authSession.create({
    data: {
      userId,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 3_600_000),
    },
  });
  return `inova_session=${token}`;
}

function queryCount() {
  try {
    const text = readFileSync(LOG_FILE, "utf8");
    return (text.match(/prisma:query/g) ?? []).length;
  } catch {
    return 0;
  }
}

async function measure(path, cookie) {
  // دو بار درخواست: اولی ممکن است کامپایل مسیر را انجام دهد
  await fetch(`${BASE}${path}`, { redirect: "manual", headers: { cookie } }).catch(() => null);
  const before = queryCount();
  const started = process.hrtime.bigint();
  const response = await fetch(`${BASE}${path}`, {
    redirect: "manual",
    headers: { cookie },
  });
  const text = await response.text();
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  const queries = queryCount() - before;
  return {
    path,
    status: response.status,
    ms: Math.round(ms),
    queries,
    htmlKb: Math.round((text.length / 1024) * 10) / 10,
  };
}

const admin = await db.user.findUniqueOrThrow({ where: { username: "qa.u16.admin" } });
const student = await db.user.findUniqueOrThrow({ where: { username: "qa.u16.student" } });
const enrollment = await db.courseEnrollment.findFirstOrThrow({
  where: { studentId: student.id },
  select: { courseId: true },
});

const cookieAdmin = await createSession(admin.id);
const cookieStudent = await createSession(student.id);

const rows = [];
for (const path of [
  "/dashboard",
  "/dashboard/assignments",
  "/dashboard/attendance",
  "/dashboard/progress",
  "/dashboard/courses",
  "/dashboard/report-card",
  `/dashboard/report-card/${enrollment.courseId}`,
]) {
  rows.push(await measure(path, cookieStudent));
}
for (const path of [
  "/admin",
  "/admin/students",
  "/admin/assignments",
  "/admin/reports",
  "/admin/report-cards",
  `/admin/report-cards/${student.id}`,
]) {
  rows.push(await measure(path, cookieAdmin));
}

console.table(rows.map((row) => ({ ...row })));
console.log(JSON.stringify({ capturedAt: new Date().toISOString(), rows }, null, 2));

await db.authSession.deleteMany({ where: { userId: { in: [admin.id, student.id] } } });
await db.$disconnect();
