/**
 * تست «نشست‌های فعال» پنل ادمین
 *
 * اجرا: TEST_DB_FILE=<مسیر کپی دیتابیس> TEST_BASE_URL=http://localhost:3100 npx tsx scripts/test-admin-sessions.ts
 * پیش‌نیاز: سرور روی TEST_BASE_URL با همان TEST_DB_FILE (کپی امن) در حال اجرا باشد.
 *
 * این اسکریپت فقط روی کپی دیتابیس کار می‌کند و به دیتابیس واقعی دست نمی‌زند.
 */
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3100";
const DB_FILE = process.env.TEST_DB_FILE;
const STAMP = Date.now();
let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`PASS  ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`FAIL  ${name}`, extra === undefined ? "" : JSON.stringify(extra));
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function main() {
  if (!DB_FILE) throw new Error("TEST_DB_FILE لازم است (مسیر کپی دیتابیس).");
  const dbFileAbs = path.resolve(DB_FILE);
  const dbUrl = `file:${dbFileAbs.replace(/\\/g, "/")}`;
  process.env.DATABASE_URL = dbUrl;

  const db = new PrismaClient();
  const { listActiveAdminSessions, revokeAdminSession, revokeOtherAdminSessions } =
    await import("../src/lib/admin-sessions");

  const createdUserIds: number[] = [];
  const createdSessionIds: number[] = [];

  async function makeUser(fullName: string, role: "ADMIN" | "TEACHER" | "STUDENT") {
    const user = await db.user.create({
      data: {
        fullName,
        username: `test.sess.${STAMP}.${role.toLowerCase()}.${createdUserIds.length}`,
        passwordHash: "test-only-not-a-real-hash",
        role,
        isActive: true,
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  async function makeSession(userId: number, ttlMs = 60 * 60 * 1000) {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = sha256(token);
    const row = await db.authSession.create({
      data: {
        userId,
        tokenHash,
        expiresAt: new Date(Date.now() + ttlMs),
      },
    });
    createdSessionIds.push(row.id);
    return { token, tokenHash, id: row.id };
  }

  try {
    const admin1 = await makeUser("ادمین تست نشست یک", "ADMIN");
    const admin2 = await makeUser("ادمین تست نشست دو", "ADMIN");
    const teacher = await makeUser("مدرس تست نشست", "TEACHER");
    const student = await makeUser("هنرجوی تست نشست", "STUDENT");

    const a1Current = await makeSession(admin1.id);
    const a1Other = await makeSession(admin1.id);
    const a1Expired = await makeSession(admin1.id, -60 * 1000);
    // یک نشست دیگر هم برای ادمین ۱ تا «خروج از همه» تست شود
    const a1Other2 = await makeSession(admin1.id);
    const a2Session = await makeSession(admin2.id);
    const teacherSession = await makeSession(teacher.id);
    const studentSession = await makeSession(student.id);

    const admin1Cookie = `inova_session=${a1Current.token}`;
    const admin2Cookie = `inova_session=${a2Session.token}`;
    const teacherCookie = `inova_session=${teacherSession.token}`;
    const studentCookie = `inova_session=${studentSession.token}`;

    // ---------- فهرست نشست‌ها (سطح منطق) ----------
    const list = await listActiveAdminSessions(admin1.id, a1Current.id);
    const listIds = list.map((row) => row.id).sort((a, b) => a - b);
    check(
      "فهرست فقط نشست‌های فعال خود ادمین را برمی‌گرداند",
      JSON.stringify(listIds) ===
        JSON.stringify([a1Current.id, a1Other.id, a1Other2.id].sort((a, b) => a - b)),
      listIds
    );
    check("نشست منقضی در فهرست نیست", !listIds.includes(a1Expired.id));
    check(
      "نشست ادمین دیگر، مدرس و هنرجو در فهرست نیست",
      !listIds.includes(a2Session.id) &&
        !listIds.includes(teacherSession.id) &&
        !listIds.includes(studentSession.id)
    );
    check(
      "نشست فعلی درست علامت‌گذاری شده است",
      list.find((row) => row.id === a1Current.id)?.isCurrent === true &&
        list.filter((row) => row.isCurrent).length === 1
    );
    check(
      "فهرست هیچ توکن یا هش توکنی ندارد",
      list.every((row) => !("tokenHash" in row)) &&
        !JSON.stringify(list).includes(a1Current.tokenHash)
    );

    // ---------- حفاظت از نشست فعلی ----------
    const revokeCurrent = await revokeAdminSession(admin1.id, a1Current.id, a1Current.id);
    check(
      "لغو نشست فعلی رد می‌شود",
      !revokeCurrent.ok && revokeCurrent.reason === "CURRENT_SESSION",
      revokeCurrent
    );
    check(
      "نشست فعلی پس از تلاش لغو سالم است",
      (await db.authSession.count({ where: { id: a1Current.id } })) === 1
    );

    // ---------- تلاش برای لغو نشست کاربران دیگر ----------
    const revokeOtherAdmin = await revokeAdminSession(admin1.id, a1Current.id, a2Session.id);
    check(
      "ادمین نمی‌تواند نشست ادمین دیگر را لغو کند",
      !revokeOtherAdmin.ok && revokeOtherAdmin.reason === "NOT_FOUND",
      revokeOtherAdmin
    );
    check(
      "نشست ادمین دیگر سالم است",
      (await db.authSession.count({ where: { id: a2Session.id } })) === 1
    );

    const revokeTeacher = await revokeAdminSession(admin1.id, a1Current.id, teacherSession.id);
    const revokeStudent = await revokeAdminSession(admin1.id, a1Current.id, studentSession.id);
    check(
      "ادمین نمی‌تواند نشست مدرس یا هنرجو را لغو کند",
      !revokeTeacher.ok &&
        !revokeStudent.ok &&
        (await db.authSession.count({ where: { id: teacherSession.id } })) === 1 &&
        (await db.authSession.count({ where: { id: studentSession.id } })) === 1,
      { revokeTeacher, revokeStudent }
    );

    // ---------- لغو یک نشست دیگر خود ادمین ----------
    const revokeOwn = await revokeAdminSession(admin1.id, a1Current.id, a1Other.id);
    check("لغو نشست دیگر خود ادمین موفق است", revokeOwn.ok && revokeOwn.deleted === 1, revokeOwn);
    check(
      "نشست لغوشده از دیتابیس حذف شد",
      (await db.authSession.count({ where: { id: a1Other.id } })) === 0
    );
    check("نشست فعلی بعد از لغو نشست دیگر سالم است", (await db.authSession.count({ where: { id: a1Current.id } })) === 1);

    // ---------- خروج از همه دستگاه‌های دیگر ----------
    const revokeAll = await revokeOtherAdminSessions(admin1.id, a1Current.id);
    check(
      "خروج از همه دستگاه‌های دیگر فقط نشست‌های دیگر همان ادمین را حذف می‌کند (شامل منقضی)",
      revokeAll.ok && revokeAll.deleted === 2,
      revokeAll
    );
    check(
      "نشست منقضی همان ادمین هم پاک شد",
      (await db.authSession.count({ where: { id: a1Expired.id } })) === 0
    );
    check(
      "نشست فعلی حفظ شد",
      (await db.authSession.count({ where: { id: a1Current.id } })) === 1
    );
    check(
      "نشست ادمین دیگر، مدرس و هنرجو دست‌نخورده ماندند",
      (await db.authSession.count({ where: { id: a2Session.id } })) === 1 &&
        (await db.authSession.count({ where: { id: teacherSession.id } })) === 1 &&
        (await db.authSession.count({ where: { id: studentSession.id } })) === 1
    );

    // بدون نشست فعلی نباید چیزی حذف شود
    const noCurrent = await revokeOtherAdminSessions(admin1.id, null);
    check("بدون شناسایی نشست فعلی هیچ نشستی حذف نمی‌شود", !noCurrent.ok, noCurrent);

    // ---------- کنترل دسترسی صفحه ----------
    const guestRes = await fetch(`${BASE}/admin/sessions`, { redirect: "manual" });
    check(
      "مهمان به صفحه نشست‌های فعال دسترسی ندارد",
      guestRes.status === 307 || guestRes.status === 302,
      guestRes.status
    );

    const teacherRes = await fetch(`${BASE}/admin/sessions`, {
      headers: { Cookie: teacherCookie },
      redirect: "manual",
    });
    check(
      "مدرس به صفحه نشست‌های ادمین دسترسی ندارد",
      teacherRes.status === 307 || teacherRes.status === 302,
      teacherRes.status
    );

    const studentRes = await fetch(`${BASE}/admin/sessions`, {
      headers: { Cookie: studentCookie },
      redirect: "manual",
    });
    check(
      "هنرجو به صفحه نشست‌های ادمین دسترسی ندارد",
      studentRes.status === 307 || studentRes.status === 302,
      studentRes.status
    );

    const adminRes = await fetch(`${BASE}/admin/sessions`, {
      headers: { Cookie: admin1Cookie },
      redirect: "manual",
    });
    const html = await adminRes.text();
    check("ادمین صفحه نشست‌های فعال را می‌بیند → 200", adminRes.status === 200, adminRes.status);
    check(
      "عنوان «نشست‌های فعال» در صفحه هست",
      html.includes("نشست‌های فعال")
    );
    check(
      "دکمه خروج از دستگاه و خروج از همه دستگاه‌های دیگر در صفحه هست",
      html.includes("خروج از همه دستگاه‌های دیگر") &&
        (html.includes("نشست فعلی") || html.includes("قابل لغو نیست")) ||
        html.includes("خروج از این دستگاه")
    );
    check(
      "نشست فعلی در صفحه «قابل لغو نیست» است",
      html.includes("نشست فعلی") && html.includes("قابل لغو نیست")
    );
    check(
      "هیچ هش توکنی در HTML صفحه نیست",
      ![a1Current.tokenHash, a2Session.tokenHash, teacherSession.tokenHash, studentSession.tokenHash].some((h) =>
        html.includes(h)
      )
    );

    const admin2Res = await fetch(`${BASE}/admin/sessions`, {
      headers: { Cookie: admin2Cookie },
      redirect: "manual",
    });
    const html2 = await admin2Res.text();
    check("ادمین دوم هم صفحه را می‌بیند", admin2Res.status === 200, admin2Res.status);
    check(
      "صفحه ادمین دوم اطلاعات نشست ادمین اول را ندارد",
      !html2.includes(a1Current.tokenHash) && !html2.includes(a1Other.tokenHash)
    );
  } finally {
    if (createdSessionIds.length > 0) {
      await db.authSession.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
      await db.authSession.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => undefined);
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => undefined);
    }
    await db.$disconnect();
  }

  console.log(`\nنتیجه: ${pass} قبول، ${fail} رد`);
  if (fail > 0) {
    console.log("موارد ردشده:", failures.join(" | "));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
