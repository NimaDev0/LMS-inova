/**
 * تست‌های آپدیت ۱۵ — صفحه‌بندی سمت سرور Audit Log و حذف تکی/گروهی با سابقه مستقل
 *
 * اجرا (فقط روی کپی کاری دیتابیس، هرگز روی prisma/dev.db):
 *   DATABASE_URL="file:../../benchmark-results/update-15/work.db" npx tsx scripts/test-update15.ts
 *
 * این اسکریپت داده‌های آزمایشی خودش را در پایان پاک می‌کند و به داده‌های اصلی
 * گیمیفیکیشن دست نمی‌زند.
 */
import { PrismaClient } from "@prisma/client";
import {
  AUDIT_LOG_PAGE_SIZE,
  auditLogPageHref,
  clampAuditLogPage,
  deleteAuditLogRows,
  parseAuditLogPage,
  AUDIT_DELETION_KEY_PREFIX,
} from "../src/lib/audit-log";
import { auditLogTotalPages } from "../src/lib/audit-log-shared";

const url = process.env.DATABASE_URL ?? "";
if (!/benchmark-results[\\/]update-15[\\/]work\.db/.test(url)) {
  console.error("REFUSED: DATABASE_URL must point to benchmark-results/update-15/work.db — got:", url);
  process.exit(1);
}

const db = new PrismaClient();

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`  ✓ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.error(`  ✗ ${name}`, extra === undefined ? "" : JSON.stringify(extra));
  }
}

const ADMIN = { id: 0, fullName: "مدیر کنترل کیفیت", role: "ADMIN", isActive: true };
const STUDENT = { id: 0, fullName: "هنرجوی کنترل کیفیت", role: "STUDENT", isActive: true };

const TEST_TAG = "[QA-U15-TEST]";
const createdAuditIds: number[] = [];

async function createAuditRow(details: string, createdAt?: Date): Promise<number> {
  const row = await db.auditLog.create({
    data: {
      actorId: ADMIN.id,
      actorName: ADMIN.fullName,
      action: "GAMIFICATION_SETTINGS_UPDATED",
      entityType: "AppSetting",
      details,
      createdAt: createdAt ?? new Date(),
    },
  });
  createdAuditIds.push(row.id);
  return row.id;
}

async function historyCount(): Promise<number> {
  return db.appSetting.count({ where: { key: { startsWith: AUDIT_DELETION_KEY_PREFIX } } });
}

async function latestHistory() {
  const row = await db.appSetting.findFirst({
    where: { key: { startsWith: AUDIT_DELETION_KEY_PREFIX } },
    orderBy: { updatedAt: "desc" },
  });
  return row ? (JSON.parse(row.value) as Record<string, unknown>) : null;
}

async function main() {
  const admin = await db.user.findUnique({ where: { username: "qa.admin" } });
  const student = await db.user.findUnique({ where: { username: "qa.student" } });
  if (!admin || !student) throw new Error("QA users missing — run update15-qa-fixtures.mjs first");
  ADMIN.id = admin.id;
  STUDENT.id = student.id;

  // ---------- ۱) کمک‌کننده‌های صفحه‌بندی ----------
  console.log("\n[1] صفحه‌بندی سمت سرور — اندازه صفحه و اعتبارسنجی ورودی");
  check("اندازه هر صفحه ۱۰ رکورد است", AUDIT_LOG_PAGE_SIZE === 10);
  check("پارامتر خالی → صفحه ۱", parseAuditLogPage(undefined) === 1);
  check("پارامتر «3» → صفحه ۳", parseAuditLogPage("3") === 3);
  check("پارامتر «0» → صفحه ۱", parseAuditLogPage("0") === 1);
  check("پارامتر منفی → صفحه ۱", parseAuditLogPage("-2") === 1);
  check("پارامتر غیرعددی → صفحه ۱", parseAuditLogPage("abc") === 1);
  check("پارامتر اعشاری → صفحه ۱", parseAuditLogPage("2.5") === 1);
  check("آرایه پارامتر → اولین مقدار", parseAuditLogPage(["4"]) === 4);
  check("صفحه بزرگ‌تر از کل → آخرین صفحه", clampAuditLogPage(99, 6) === 6);
  check("صفحه صفر → صفحه ۱", clampAuditLogPage(0, 6) === 1);
  check(
    "آدرس صفحه ۱ بدون پارامتر است",
    auditLogPageHref("/admin/gamification", 1) === "/admin/gamification"
  );
  check(
    "آدرس صفحه ۳ پارامتر auditPage دارد",
    auditLogPageHref("/admin/gamification", 3) === "/admin/gamification?auditPage=3"
  );
  check("صفر رکورد → یک صفحه", auditLogTotalPages(0) === 1);
  check("۱۰ رکورد → یک صفحه (بدون نیاز به صفحه‌بندی)", auditLogTotalPages(10) === 1);
  check("۱۱ رکورد → دو صفحه", auditLogTotalPages(11) === 2);
  check("۲۰ رکورد → دو صفحه", auditLogTotalPages(20) === 2);
  check("۲۱ رکورد → سه صفحه", auditLogTotalPages(21) === 3);
  check("۵۹ رکورد → شش صفحه", auditLogTotalPages(59) === 6);

  // ---------- ۲) ترتیب پایدار ----------
  console.log("\n[2] ترتیب پایدار Audit Log");
  const sameTime = new Date(Date.UTC(2026, 0, 1, 8, 0, 0));
  await createAuditRow(`${TEST_TAG} order-a`, sameTime);
  await createAuditRow(`${TEST_TAG} order-b`, sameTime);
  await createAuditRow(`${TEST_TAG} order-c`, sameTime);

  const ordered = await db.auditLog.findMany({
    where: { details: { startsWith: `${TEST_TAG} order-` } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  const orderedAgain = await db.auditLog.findMany({
    where: { details: { startsWith: `${TEST_TAG} order-` } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  check(
    "زمان یکسان → ترتیب ثانویه شناسه نزولی",
    ordered.every((row, index) => index === 0 || ordered[index - 1].id > row.id),
    ordered.map((row) => row.id)
  );
  check("ترتیب در دو کوئری یکسان پایدار است", JSON.stringify(ordered) === JSON.stringify(orderedAgain));

  // ---------- ۳) حریم و مجوز ----------
  console.log("\n[3] مجوزسنجی و اعتبارسنجی شناسه‌ها");
  const beforeGuards = await db.auditLog.count();
  const nonAdmin = await deleteAuditLogRows({ actor: STUDENT, ids: [ordered[0].id], operation: "single" });
  check("نقش غیرادمین رد می‌شود", Boolean(nonAdmin.error) && nonAdmin.deleted === undefined, nonAdmin);
  const inactiveAdmin = await deleteAuditLogRows({
    actor: { ...ADMIN, isActive: false },
    ids: [ordered[0].id],
    operation: "single",
  });
  check("ادمین غیرفعال رد می‌شود", Boolean(inactiveAdmin.error), inactiveAdmin);
  check("تعداد رکوردها با درخواست غیرمجاز تغییر نکرد", (await db.auditLog.count()) === beforeGuards);

  const invalidIds = await deleteAuditLogRows({
    actor: ADMIN,
    ids: [0, -3, 1.5] as unknown as number[],
    operation: "bulk",
  });
  check("شناسه نامعتبر (صفر/منفی/اعشاری) رد می‌شود", Boolean(invalidIds.error), invalidIds);

  const emptyIds = await deleteAuditLogRows({ actor: ADMIN, ids: [], operation: "bulk" });
  check("فهرست خالی رد می‌شود", Boolean(emptyIds.error), emptyIds);

  const tooMany = await deleteAuditLogRows({
    actor: ADMIN,
    ids: Array.from({ length: 51 }, (_, index) => index + 1),
    operation: "bulk",
  });
  check("بیش از ۵۰ شناسه رد می‌شود", Boolean(tooMany.error) && /۵۰|50/.test(String(tooMany.error)), tooMany);

  const historyBeforeMissing = await historyCount();
  const missing = await deleteAuditLogRows({ actor: ADMIN, ids: [99_999_991], operation: "single" });
  check("شناسه ناموجود خطا می‌دهد", Boolean(missing.error), missing);
  check(
    "برای شناسه ناموجود سابقه‌ای ثبت نمی‌شود",
    (await historyCount()) === historyBeforeMissing
  );
  check(
    "رکوردهای ناموجود چیزی را حذف نکردند",
    (await db.auditLog.count()) === beforeGuards
  );

  // ---------- ۴) حذف تکی + سابقه مستقل ----------
  console.log("\n[4] حذف تکی و ثبت سابقه مستقل");
  const singleTarget = ordered[0].id;
  const historyBeforeSingle = await historyCount();
  const beforeScores = await db.studentScore.count();
  const beforeBadges = await db.studentBadge.count();
  const beforeBadgeDefs = await db.gamificationBadge.count();
  const beforeRanks = await db.gamificationRank.count();
  const beforeCompetitions = await db.competition.count();
  const beforeAssignments = await db.assignment.count();

  const singleResult = await deleteAuditLogRows({
    actor: ADMIN,
    ids: [singleTarget],
    operation: "single",
  });
  check("حذف تکی موفق است", singleResult.deleted === 1 && Boolean(singleResult.success), singleResult);
  check(
    "رکورد انتخاب‌شده حذف شد",
    (await db.auditLog.findUnique({ where: { id: singleTarget } })) === null
  );
  check("یک سابقه حذف ثبت شد", (await historyCount()) === historyBeforeSingle + 1);
  const singleHistory = await latestHistory();
  check("سابقه: شناسه ادمین", singleHistory?.actorId === ADMIN.id, singleHistory);
  check("سابقه: نوع عملیات", singleHistory?.operation === "single" && singleHistory?.kind === "AUDIT_LOG_DELETE");
  check("سابقه: تعداد رکوردها", singleHistory?.count === 1);
  check("سابقه: زمان ثبت", typeof singleHistory?.at === "string" && !Number.isNaN(Date.parse(String(singleHistory.at))));
  check("سابقه: شناسه رکورد حذف‌شده", JSON.stringify(singleHistory?.records).includes(String(singleTarget)));
  check(
    "سابقه در جدول Audit Log ذخیره نشده است",
    (await db.auditLog.count({ where: { action: "AUDIT_LOG_DELETE" } })) === 0
  );

  // ---------- ۵) حذف گروهی ----------
  console.log("\n[5] حذف گروهی");
  const bulkIds = [await createAuditRow(`${TEST_TAG} bulk-1`), await createAuditRow(`${TEST_TAG} bulk-2`), await createAuditRow(`${TEST_TAG} bulk-3`)];
  const historyBeforeBulk = await historyCount();
  const bulkResult = await deleteAuditLogRows({ actor: ADMIN, ids: bulkIds, operation: "bulk" });
  check("حذف گروهی موفق است", bulkResult.deleted === 3, bulkResult);
  check(
    "هر سه رکورد حذف شدند",
    (await db.auditLog.count({ where: { id: { in: bulkIds } } })) === 0
  );
  check("یک سابقه برای کل عملیات ثبت شد", (await historyCount()) === historyBeforeBulk + 1);
  const bulkHistory = await latestHistory();
  check("سابقه گروهی: تعداد = ۳", bulkHistory?.count === 3);
  check("سابقه گروهی: نوع bulk", bulkHistory?.operation === "bulk");

  // ---------- ۶) درخواست تکراری/هم‌زمان ----------
  console.log("\n[6] مقاومت در برابر درخواست تکراری و هم‌زمان");
  const raceIds = [await createAuditRow(`${TEST_TAG} race-1`), await createAuditRow(`${TEST_TAG} race-2`)];
  const historyBeforeRace = await historyCount();
  const [raceA, raceB] = await Promise.all([
    deleteAuditLogRows({ actor: ADMIN, ids: raceIds, operation: "bulk" }),
    deleteAuditLogRows({ actor: ADMIN, ids: raceIds, operation: "bulk" }),
  ]);
  const raceDeleted = (raceA.deleted ?? 0) + (raceB.deleted ?? 0);
  check("مجموع حذف‌شده برابر تعداد رکوردهای واقعی است", raceDeleted === 2, { raceA, raceB });
  check(
    "حذف رکوردها کامل انجام شد",
    (await db.auditLog.count({ where: { id: { in: raceIds } } })) === 0
  );
  check(
    "سابقه حذف تکراری ساخته نشد",
    (await historyCount()) === historyBeforeRace + 1,
    { before: historyBeforeRace, after: await historyCount() }
  );
  const repeat = await deleteAuditLogRows({ actor: ADMIN, ids: raceIds, operation: "bulk" });
  check("درخواست تکراری خطای کنترل‌شده می‌دهد", Boolean(repeat.error) && !repeat.deleted, repeat);

  // ---------- ۷) داده‌های اصلی گیمیفیکیشن ----------
  console.log("\n[7] دست‌نخوردن داده‌های اصلی گیمیفیکیشن");
  check("امتیازها بدون تغییر", (await db.studentScore.count()) === beforeScores);
  check("Badgeهای کسب‌شده بدون تغییر", (await db.studentBadge.count()) === beforeBadges);
  check("تعریف Badgeها بدون تغییر", (await db.gamificationBadge.count()) === beforeBadgeDefs);
  check("مقام‌ها بدون تغییر", (await db.gamificationRank.count()) === beforeRanks);
  check("مسابقات بدون تغییر", (await db.competition.count()) === beforeCompetitions);
  check("تکالیف بدون تغییر", (await db.assignment.count()) === beforeAssignments);

  // ---------- پاک‌سازی داده آزمایشی ----------
  const historyRows = await db.appSetting.findMany({
    where: { key: { startsWith: AUDIT_DELETION_KEY_PREFIX } },
    select: { key: true, value: true },
  });
  const testHistoryKeys = historyRows
    .filter((row) => row.value.includes(TEST_TAG) || row.value.includes(String(singleTarget)))
    .map((row) => row.key);
  await db.appSetting.deleteMany({ where: { key: { in: testHistoryKeys } } });
  await db.auditLog.deleteMany({
    where: {
      OR: [{ details: { startsWith: TEST_TAG } }, { details: { startsWith: "[QA-AUDIT]" } }],
    },
  });
  // رکوردهای QA که برای تست حذف شدند دوباره ساخته می‌شوند تا داده تست پایدار بماند
  const remainingQa = await db.auditLog.count({ where: { details: { startsWith: "[QA-AUDIT]" } } });
  if (remainingQa === 0) {
    for (let i = 1; i <= 26; i++) {
      const same = i >= 25;
      await db.auditLog.create({
        data: {
          actorId: ADMIN.id,
          actorName: ADMIN.fullName,
          action: "GAMIFICATION_SETTINGS_UPDATED",
          entityType: "AppSetting",
          details: `[QA-AUDIT] تغییر آزمایشی شماره ${i}`,
          createdAt: same
            ? new Date(Date.UTC(2026, 11, 1, 10, 0, 0))
            : new Date(Date.UTC(2026, 11, 1, 9, i, 0)),
        },
      });
    }
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق از ${pass + fail} تست`);
  if (failures.length > 0) console.error("تست‌های ناموفق:", failures);
  console.log("AuditLog باقی‌مانده:", await db.auditLog.count());
  await db.$disconnect();
  process.exit(fail === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error("خطای تست:", error);
  await db.$disconnect();
  process.exit(1);
});
