/**
 * Update 13 — شمارش ORM برای لیدربورد مسابقات (هنرجو و ادمین)
 *
 * مثل query-count.mjs یک سرور دوم با DEBUG=prisma:query روی دیتابیس ایزوله بالا
 * می‌آورد و برای هر صفحه، تعداد فراخوانی‌های ORM و تکراری‌ها را می‌شمارد.
 * نشست ادمین/هنرجو فقط برای حساب‌های تست بنچمارک ساخته و در پایان حذف می‌شود.
 *
 *   DATABASE_URL="file:.../benchmark.db" node scripts/benchmark/query-count-leaderboard.mjs --db ... --out ...
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { openSync, closeSync, readSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { createClient } from "./lib/client.mjs";
import { APP_DIR, ensureDir, num, parseArgs, sleep } from "./lib/util.mjs";

const args = parseArgs();
const PORT = num(args.port, 3313);
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = ensureDir(path.resolve(args.out));
const DB = path.resolve(args.db);
const STORAGE = path.resolve(args.storage);
const LOG = path.join(OUT, "prisma-query.log");

const prisma = new PrismaClient();
const client = createClient({ baseUrl: BASE, maxSockets: 2, timeoutMs: 60000 });
const createdTokens = [];

async function makeSession(username) {
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) throw new Error(`user ${username} not found`);
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await prisma.authSession.create({
    data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + 3_600_000) },
  });
  createdTokens.push(tokenHash);
  return `inova_session=${token}`;
}

const logFd = openSync(LOG, "w");
const server = spawn(
  process.execPath,
  [
    path.join(APP_DIR, "scripts", "benchmark", "server-runner.mjs"),
    "--port",
    String(PORT),
    "--db",
    DB,
    "--storage",
    STORAGE,
    "--log",
    path.join(OUT, "server.log"),
    "--prisma-debug",
    "prisma:client",
  ],
  { cwd: APP_DIR, stdio: ["ignore", logFd, logFd], windowsHide: true }
);

async function waitReady() {
  for (let i = 0; i < 80; i += 1) {
    const res = await client.request({ path: "/login", timeoutMs: 2000 });
    if (res.status === 200) return true;
    await sleep(500);
  }
  return false;
}

function readFrom(offset) {
  const size = statSync(LOG).size;
  if (size <= offset) return { text: "", offset: size };
  const length = Math.min(size - offset, 8 * 1024 * 1024);
  const buffer = Buffer.alloc(length);
  const fd = openSync(LOG, "r");
  readSync(fd, buffer, 0, length, offset);
  closeSync(fd);
  return { text: buffer.toString("utf8"), offset: offset + length };
}

async function count(label, spec, cookie, { warm }) {
  if (warm) {
    await client.request({ ...spec, cookie });
    await sleep(120);
  }
  let offset = statSync(LOG).size;
  const res = await client.request({ ...spec, cookie });
  await sleep(400);
  const { text } = readFrom(offset);
  const calls = [];
  const pattern = /Prisma Client call:[\s\S]{0,600}?prisma\.([A-Za-z_]+)\.([A-Za-z_]+)\(/g;
  let match;
  while ((match = pattern.exec(text)) !== null) calls.push(`${match[1]}.${match[2]}`);
  const unique = new Set(calls);
  const breakdown = calls.reduce((acc, key) => {
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
  const row = {
    label,
    path: spec.path,
    status: res.status,
    ms: Number(res.totalMs.toFixed(1)),
    queries: calls.length,
    uniqueQueries: unique.size,
    duplicateQueries: calls.length - unique.size,
    breakdown,
  };
  console.log(
    `${label.padEnd(34)} ${res.status} ${String(Math.round(res.totalMs)).padStart(5)}ms ormCalls=${String(calls.length).padStart(3)} unique=${unique.size} dup=${row.duplicateQueries} ${JSON.stringify(breakdown).slice(0, 140)}`
  );
  return row;
}

async function main() {
  if (!(await waitReady())) throw new Error("instrumented server did not start");
  await sleep(1500);

  const adminCookie = await makeSession("bench.admin");
  const student = await prisma.user.findFirst({
    where: { username: { startsWith: "bench.student" }, role: "STUDENT", isActive: true },
    select: { username: true },
  });
  const studentCookie = await makeSession(student.username);

  const competitionWithResults = await prisma.competitionJudgment.findFirst({
    orderBy: { id: "asc" },
    select: { competitionId: true },
  });

  const rows = [];
  for (const warm of [false, true]) {
    const suffix = warm ? "warm" : "cold";
    rows.push(await count(`student-leaderboard-${suffix}`, { path: "/dashboard/competitions/leaderboard" }, studentCookie, { warm }));
    rows.push(await count(`admin-leaderboard-${suffix}`, { path: "/admin/competitions/leaderboard" }, adminCookie, { warm }));
    rows.push(
      await count(
        `admin-leaderboard-selected-${suffix}`,
        { path: `/admin/competitions/leaderboard?competition=${competitionWithResults.competitionId}` },
        adminCookie,
        { warm }
      )
    );
  }

  writeFileSync(path.join(OUT, "query-counts.json"), JSON.stringify({ baseUrl: BASE, rows }, null, 2));
  await prisma.authSession.deleteMany({ where: { tokenHash: { in: createdTokens } } });
  await prisma.$disconnect();
  client.destroy();
  server.kill();
  await sleep(800);
  process.exit(0);
}

main().catch(async (error) => {
  console.error(error);
  try {
    await prisma.authSession.deleteMany({ where: { tokenHash: { in: createdTokens } } });
    await prisma.$disconnect();
  } catch {}
  server.kill();
  process.exit(1);
});
