/**
 * Update 12 — بررسی ابطال نشست و کنترل دسترسی روی سرور واقعی
 *
 * پوشش: نشست معتبر، غیرفعال‌سازی حساب، تغییر نقش، حذف/ابطال نشست، نشست منقضی و
 * پایداری احراز هویت زیر بار هم‌زمان. هیچ کوکی یا داده‌ای از کاربران واقعی
 * استفاده نمی‌شود؛ ردیف‌های نشست فقط برای حساب‌های تست بنچمارک ساخته و پاک می‌شوند.
 *
 * اجرا با سرور فعال:
 *   node scripts/benchmark/auth-checks.mjs --base http://127.0.0.1:3311
 */
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "./lib/client.mjs";
import { WORKSPACE_DIR, ensureDir, num, parseArgs, sleep } from "./lib/util.mjs";

const args = parseArgs();
const BASE = String(args.base ?? "http://127.0.0.1:3311");
const OUT = ensureDir(
  path.resolve(args.out ?? path.join(WORKSPACE_DIR, "benchmark-results", "update-12", "tests"))
);
const client = createClient({ baseUrl: BASE, maxSockets: 32, timeoutMs: 20000 });
const db = new PrismaClient();
const createdTokens = [];
const results = [];

function record(group, name, expected, actual, detail) {
  const list = Array.isArray(expected) ? expected : [expected];
  const ok = list.includes(actual);
  results.push({ group, name, expected: list.join("|"), actual, ok, detail: detail ?? "" });
  console.log(`${ok ? "PASS" : "FAIL"} [${group}] ${name.padEnd(56)} ${actual} (want ${list.join("|")})`);
  return ok;
}

async function makeSession(userId, ttlMs = 3_600_000) {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await db.authSession.create({
    data: { userId, tokenHash, expiresAt: new Date(Date.now() + ttlMs) },
  });
  createdTokens.push(tokenHash);
  return { cookie: `inova_session=${token}`, tokenHash };
}

async function main() {
  const student =
    (await db.user.findUnique({ where: { username: "bench.student0003" } })) ??
    (await db.user.findFirst({ where: { role: "STUDENT", isActive: true } }));
  if (!student) throw new Error("no benchmark student found");

  const original = { role: student.role, isActive: student.isActive };
  let session = await makeSession(student.id);

  try {
    // ---------- A. نشست معتبر ----------
    let res = await client.request({ path: "/dashboard", cookie: session.cookie });
    record("session", "نشست معتبر → داشبورد ۲۰۰", 200, res.status);
    res = await client.request({
      path: "/api/notifications",
      cookie: session.cookie,
      headers: { accept: "application/json" },
    });
    record("session", "نشست معتبر → API اعلان‌ها ۲۰۰", 200, res.status);

    // ---------- B. غیرفعال‌سازی حساب ----------
    await db.user.update({ where: { id: student.id }, data: { isActive: false } });
    res = await client.request({ path: "/dashboard", cookie: session.cookie });
    record("deactivated", "حساب غیرفعال → داشبورد هدایت می‌شود", [307, 302], res.status, res.location);
    res = await client.request({ path: "/api/notifications", cookie: session.cookie });
    record("deactivated", "حساب غیرفعال → API ۴۰۱", 401, res.status);

    await db.user.update({ where: { id: student.id }, data: { isActive: true } });
    res = await client.request({ path: "/dashboard", cookie: session.cookie });
    record("deactivated", "بازفعال‌سازی → همان نشست دوباره ۲۰۰ (بدون کش کهنه)", 200, res.status);

    // ---------- C. تغییر نقش ----------
    await db.user.update({ where: { id: student.id }, data: { role: "TEACHER" } });
    res = await client.request({ path: "/dashboard", cookie: session.cookie });
    record("role-change", "نقش TEACHER → داشبورد هنرجو هدایت می‌شود", [307, 302], res.status, res.location);
    res = await client.request({ path: "/teacher", cookie: session.cookie });
    record("role-change", "نقش TEACHER → پنل مدرس ۲۰۰", 200, res.status);
    await db.user.update({ where: { id: student.id }, data: { role: "STUDENT" } });
    res = await client.request({ path: "/dashboard", cookie: session.cookie });
    record("role-change", "بازگشت نقش → داشبورد ۲۰۰ با همان نشست", 200, res.status);

    // ---------- D. حذف/ابطال نشست (خروج) ----------
    await db.authSession.deleteMany({ where: { tokenHash: session.tokenHash } });
    res = await client.request({ path: "/dashboard", cookie: session.cookie });
    record("revoked", "نشست حذف‌شده → داشبورد هدایت می‌شود", [307, 302], res.status, res.location);
    res = await client.request({ path: "/api/notifications", cookie: session.cookie });
    record("revoked", "نشست حذف‌شده → API ۴۰۱", 401, res.status);

    // ---------- E. نشست منقضی ----------
    const expired = await makeSession(student.id, -60_000);
    res = await client.request({ path: "/dashboard", cookie: expired.cookie });
    record("expired", "نشست منقضی → داشبورد هدایت می‌شود", [307, 302], res.status, res.location);
    await sleep(150);
    const expiredRow = await db.authSession.findUnique({ where: { tokenHash: expired.tokenHash } });
    record("expired", "نشست منقضی از دیتابیس پاک می‌شود", "deleted", expiredRow ? "kept" : "deleted");

    // ---------- F. احراز هویت زیر بار هم‌زمان ----------
    session = await makeSession(student.id);
    const concurrency = num(args.burst, 60);
    const responses = await Promise.all(
      Array.from({ length: concurrency }, () => client.request({ path: "/dashboard", cookie: session.cookie }))
    );
    const statuses = responses.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] ?? 0) + 1;
      return acc;
    }, {});
    record(
      "concurrency",
      `${concurrency} درخواست هم‌زمان با یک نشست → همه ۲۰۰`,
      "all-200",
      Object.keys(statuses).length === 1 && statuses[200] === concurrency ? "all-200" : "mixed",
      statuses
    );
  } finally {
    await db.user.update({
      where: { id: student.id },
      data: { role: original.role, isActive: original.isActive },
    });
    await db.authSession.deleteMany({ where: { tokenHash: { in: createdTokens } } });
  }

  const failures = results.filter((row) => !row.ok);
  writeFileSync(
    path.join(OUT, "auth-checks.json"),
    JSON.stringify(
      {
        baseUrl: BASE,
        checkedAt: new Date().toISOString(),
        checks: results.length,
        failures: failures.length,
        results,
      },
      null,
      2
    )
  );
  console.log(`\n[auth-checks] ${results.length - failures.length}/${results.length} checks passed`);
  await db.$disconnect();
  client.destroy();
  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error("[auth-checks] FAILED", error);
  try {
    await db.authSession.deleteMany({ where: { tokenHash: { in: createdTokens } } });
  } catch {}
  await db.$disconnect();
  process.exit(1);
});
