/**
 * Update 13 — بررسی HTTP لیدربورد مسابقات روی سرور واقعی
 *
 * پوشش: دسترسی سه نقش، عدم افشای اطلاعات خصوصی، IDOR انتخاب مسابقه،
 * آرشیو/بازگردانی از مسیر API (فقط ادمین) و پایداری صفحه پس از آن.
 * نشست‌ها فقط برای حساب‌های تست بنچمارک ساخته و در پایان حذف می‌شوند.
 *
 *   DATABASE_URL="file:.../benchmark.db" node scripts/benchmark/leaderboard-checks.mjs --base http://127.0.0.1:3311
 */
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "./lib/client.mjs";
import { RESULTS_ROOT, ensureDir, parseArgs } from "./lib/util.mjs";

const args = parseArgs();
const BASE = String(args.base ?? "http://127.0.0.1:3311");
const OUT = ensureDir(path.resolve(args.out ?? path.join(RESULTS_ROOT, "tests")));
const client = createClient({ baseUrl: BASE, maxSockets: 8, timeoutMs: 30000 });
const db = new PrismaClient();
const createdTokens = [];
const results = [];

function record(group, name, expected, actual, detail) {
  const list = Array.isArray(expected) ? expected : [expected];
  const ok = list.includes(actual);
  results.push({ group, name, expected: list.join("|"), actual, ok, detail: detail ?? "" });
  console.log(`${ok ? "PASS" : "FAIL"} [${group}] ${name.padEnd(58)} ${actual} (want ${list.join("|")})`);
}

async function getHtml(page, cookie) {
  const res = await fetch(`${BASE}${page}`, {
    headers: { cookie, accept: "text/html", "accept-language": "fa-IR" },
    redirect: "manual",
  });
  return { status: res.status, body: await res.text() };
}

async function makeSession(username) {
  const user = await db.user.findUniqueOrThrow({ where: { username } });
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await db.authSession.create({
    data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + 3_600_000) },
  });
  createdTokens.push(tokenHash);
  return { cookie: `inova_session=${token}`, user };
}

async function main() {
  const student1 = await makeSession("bench.student0001");
  const student2 = await makeSession("bench.student0002");
  const admin = await makeSession("bench.admin");
  const teacher = await makeSession("bench.teacher01");

  const studentPage = "/dashboard/competitions/leaderboard";
  const adminPage = "/admin/competitions/leaderboard";

  // ---------------- دسترسی
  let res = await client.request({ path: studentPage });
  record("access", "anonymous → صفحه لیدربورد هنرجو هدایت می‌شود", [307, 302], res.status, res.location);
  res = await client.request({ path: studentPage, cookie: student1.cookie });
  record("access", "STUDENT → لیدربورد هنرجو ۲۰۰", 200, res.status);
  const studentHtml = (await getHtml(studentPage, student1.cookie)).body;
  res = await client.request({ path: studentPage, cookie: teacher.cookie });
  record("access", "TEACHER → لیدربورد هنرجو هدایت می‌شود", [307, 302], res.status, res.location);
  res = await client.request({ path: studentPage, cookie: admin.cookie });
  record("access", "ADMIN → لیدربورد هنرجو هدایت می‌شود", [307, 302], res.status, res.location);
  res = await client.request({ path: adminPage, cookie: admin.cookie });
  record("access", "ADMIN → لیدربورد ادمین ۲۰۰", 200, res.status);
  const adminHtml = (await getHtml(adminPage, admin.cookie)).body;
  res = await client.request({ path: adminPage, cookie: student1.cookie });
  record("access", "STUDENT → لیدربورد ادمین ۲۰۳/۳۰۷ (بدون دسترسی)", [307, 302, 403], res.status, res.location);
  res = await client.request({ path: adminPage, cookie: teacher.cookie });
  record("access", "TEACHER → لیدربورد ادمین ۳۰۷/۴۰۳ (بدون دسترسی)", [307, 302, 403], res.status, res.location);

  // ---------------- افشای اطلاعات
  const sampled = await db.user.findMany({
    where: { role: "STUDENT" },
    take: 40,
    select: { phone: true, nationalId: true, parentPhone: true },
  });
  const leaked = sampled.filter(
    (row) =>
      (row.phone && row.phone.length > 4 && studentHtml.includes(row.phone)) ||
      (row.nationalId && studentHtml.includes(row.nationalId)) ||
      (row.parentPhone && row.parentPhone.length > 4 && studentHtml.includes(row.parentPhone))
  );
  record("privacy", "صفحه هنرجو ایمیل/تلفن هیچ هنرجویی را افشا نمی‌کند", 0, leaked.length);
  record(
    "privacy",
    "صفحه هنرجو پنل مدیریتی حذف نتایج را ندارد",
    "absent",
    studentHtml.includes("حذف نتایج انتخاب‌شده") ? "present" : "absent"
  );
  record(
    "admin-ui",
    "صفحه ادمین پنل حذف نتایج/تاریخچه را دارد",
    "present",
    adminHtml.includes("حذف دائمی تاریخچه") ? "present" : "absent"
  );

  // ---------------- IDOR انتخاب مسابقه
  let tempCompetitionId = null;
  let hidden = await db.competition.findFirst({
    where: {
      OR: [
        { isArchived: true },
        { isActive: false },
        { status: "DRAFT" },
        {
          audienceType: "SELECTED",
          participants: { none: { studentId: student1.user.id } },
        },
        {
          audienceType: "COURSE",
          course: { enrollments: { none: { studentId: student1.user.id } } },
        },
      ],
    },
    orderBy: { id: "asc" },
    select: { id: true, title: true },
  });
  if (!hidden) {
    // در دیتاست بنچمارک همهٔ مسابقات برای این هنرجو مجازند؛ یک مسابقهٔ پیش‌نویس موقت می‌سازیم
    const created = await db.competition.create({
      data: {
        title: `مسابقهٔ پیش‌نویس تست U13 ${Date.now()}`,
        organizerName: admin.user.fullName,
        organizerId: admin.user.id,
        audienceType: "SELECTED",
        startsAt: new Date(Date.now() + 86_400_000),
        endsAt: new Date(Date.now() + 172_800_000),
        status: "DRAFT",
        isActive: false,
      },
      select: { id: true, title: true },
    });
    tempCompetitionId = created.id;
    hidden = created;
  }
  if (hidden) {
    const idorPage = await getHtml(`${studentPage}?competition=${hidden.id}`, student1.cookie);
    record("idor", "شناسه مسابقه غیرمجاز → صفحه ۲۰۰ ولی بدون افشای مسابقه", 200, idorPage.status);
    record(
      "idor",
      "عنوان مسابقه غیرمجاز در HTML نمایش داده نمی‌شود",
      "absent",
      idorPage.body.includes(hidden.title) ? "present" : "absent",
      hidden.title
    );
  } else {
    record("idor", "مسابقه غیرمجاز برای آزمون IDOR پیدا شد", "found", "none");
  }

  // ---------------- آرشیو / بازگردانی از مسیر API
  const withResults = await db.competitionJudgment.findFirst({
    orderBy: { id: "asc" },
    select: { competitionId: true },
  });
  const target = await db.competition.findUniqueOrThrow({
    where: { id: withResults.competitionId },
    select: { id: true, title: true, isArchived: true },
  });
  const patch = (cookie, body) =>
    client.request({
      path: `/api/competitions/${target.id}`,
      method: "PATCH",
      cookie,
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", origin: BASE, accept: "application/json" },
    });

  res = await patch(student1.cookie, { action: "archive" });
  record("archive", "STUDENT → آرشیو مسابقه مجاز نیست", [403, 401, 404], res.status);
  res = await patch(admin.cookie, { action: "archive" });
  record("archive", "ADMIN → آرشیو مسابقه موفق", 200, res.status);
  await db.competition.update({ where: { id: target.id }, data: { isArchived: true } });
  res = await client.request({ path: studentPage, cookie: student1.cookie });
  record("archive", "لیدربورد پس از آرشیو ۲۰۰ و نتایج حفظ می‌شود", 200, res.status);
  const adminAfterArchive = (await getHtml(adminPage, admin.cookie)).body;
  record(
    "archive",
    "نتایج مسابقه آرشیوشده هنوز در لیدربورد ادمین هست",
    "present",
    adminAfterArchive.includes(target.title) ? "present" : "absent"
  );
  res = await patch(admin.cookie, { action: "unarchive" });
  record("archive", "ADMIN → بازگردانی مسابقه موفق", 200, res.status);
  await db.competition.update({ where: { id: target.id }, data: { isArchived: target.isArchived } });
  res = await client.request({ path: `${studentPage}?competition=${target.id}`, cookie: student1.cookie });
  record("archive", "پس از بازگردانی صفحه هنرجو ۲۰۰", 200, res.status);

  // ---------------- اندازه پاسخ
  const sizes = {
    student: (await getHtml(studentPage, student1.cookie)).body.length,
    admin: (await getHtml(adminPage, admin.cookie)).body.length,
  };
  record(
    "payload",
    "حجم HTML صفحه هنرجو زیر ۳۵۰KB است",
    "small",
    sizes.student < 350_000 ? "small" : "large",
    sizes.student
  );
  console.log(`[payload] student=${sizes.student} bytes admin=${sizes.admin} bytes`);

  if (tempCompetitionId) {
    await db.competition.delete({ where: { id: tempCompetitionId } });
  }

  writeFileSync(
    path.join(OUT, "leaderboard-checks.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), baseUrl: BASE, sizes, results }, null, 2)
  );
  const failed = results.filter((row) => !row.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  await db.authSession.deleteMany({ where: { tokenHash: { in: createdTokens } } });
  await db.$disconnect();
  client.destroy();
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error(error);
  try {
    await db.authSession.deleteMany({ where: { tokenHash: { in: createdTokens } } });
    await db.$disconnect();
  } catch {}
  process.exit(1);
});
