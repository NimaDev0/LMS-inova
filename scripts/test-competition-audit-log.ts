/**
 * تست تاریخچه تغییرات مسابقات (Audit Log) — صفحه‌بندی سمت سرور + حذف تکی/گروهی
 *
 *   npm run build
 *   npm run test:competition-audit-log
 *
 * به‌صورت پیش‌فرض روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود و فایل کپی را
 * در پایان پاک می‌کند؛ دیتابیس اصلی دست نمی‌خورد.
 *
 * برای بررسی رابط کاربری روی سرور واقعی:
 *   cp prisma/dev.db storage/bench/audit-ui.db
 *   DATABASE_URL="file:<abs>/storage/bench/audit-ui.db" npx next start -p 3211 -H 127.0.0.1
 *   TEST_BASE_URL=http://127.0.0.1:3211 AUDIT_DB_PATH="<abs>/storage/bench/audit-ui.db" \
 *     npx tsx scripts/test-competition-audit-log.ts
 *
 * پوشش:
 *   ۱) ۲۵ رکورد آزمایشی: صفحه‌بندی ۱۰ + ۱۰ + ۵، ترتیب پایدار، بدون تکرار/جاافتادگی
 *   ۲) نمایش سمت سرور در UI، شمارش کل، صفحه معتبر و محدوده صفحه
 *   ۳) حذف تکی، حذف گروهی، انتخاب همه رکوردهای یک صفحه
 *   ۴) دست‌نخوردن رکوردهای انتخاب‌نشده
 *   ۵) رد نقش‌های TEACHER/STUDENT/غیرفعال و درخواست‌های دستکاری‌شده/جعلی
 *   ۶) حفظ کامل اطلاعات اصلی مسابقات پس از حذف تاریخچه
 */
import { createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`PASS  ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`FAIL  ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}

const fa = (value: number) => new Intl.NumberFormat("fa-IR").format(value);
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

const BASE = process.env.TEST_BASE_URL;
const FIXED_DB = process.env.AUDIT_DB_PATH;
const TMP_DB = path.join("storage", "bench", "competition-audit-log-test.db");

interface HttpResult {
  status: number;
  location: string | null;
  text: string;
}

async function http(pathname: string, token?: string): Promise<HttpResult> {
  const headers: Record<string, string> = { origin: BASE ?? "http://127.0.0.1" };
  if (token) headers.cookie = `inova_session=${token}`;
  const res = await fetch(`${BASE}${pathname}`, { headers, redirect: "manual" });
  const raw = await res.text();
  return {
    status: res.status,
    location: res.headers.get("location"),
    // React بین عبارت‌های JSX کامنت مرزی می‌گذارد؛ برای مقایسه متن دیده‌شده حذف می‌شود
    text: raw.replace(/<!--[\s\S]*?-->/g, ""),
  };
}

function countRows(html: string): number {
  return html.split("aria-label=\"انتخاب سابقه").length - 1;
}

async function main() {
  const dbPath = FIXED_DB ? path.resolve(FIXED_DB) : path.resolve(TMP_DB);
  if (!FIXED_DB) {
    await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
    await fs.copyFile(path.join("prisma", "dev.db"), TMP_DB);
    await fs.rm(`${TMP_DB}-journal`, { force: true }).catch(() => undefined);
  }
  process.env.DATABASE_URL = `file:${dbPath}`;

  const { db } = await import("../src/lib/db");
  const auditLib = await import("../src/lib/competition-audit-log");

  const stamp = Date.now().toString(36);
  const marker = `AUDIT-QA-${stamp}`;
  const createdUserIds: number[] = [];
  let competitionId: number | null = null;
  let courseId: number | null = null;

  const admin = { id: 0, fullName: `مدیر تاریخچه ${stamp}`, role: "ADMIN", isActive: true };
  const teacher = { id: 0, fullName: `مدرس تاریخچه ${stamp}`, role: "TEACHER", isActive: true };
  const student = { id: 0, fullName: `هنرجوی تاریخچه ${stamp}`, role: "STUDENT", isActive: true };
  const inactiveAdmin = { id: 0, fullName: "مدیر غیرفعال", role: "ADMIN", isActive: false };

  async function snapshot() {
    return {
      competitions: await db.competition.count(),
      files: await db.competitionFile.count(),
      participants: await db.competitionParticipant.count(),
      submissions: await db.competitionSubmission.count(),
      versions: await db.competitionSubmissionVersion.count(),
      judgments: await db.competitionJudgment.count(),
      scores: await db.competitionScore.count(),
      notifications: await db.notification.count(),
    };
  }

  async function auditTotal() {
    return db.competitionAuditLog.count();
  }

  async function deletionHistory() {
    const rows = await db.appSetting.findMany({
      where: { key: { startsWith: auditLib.COMPETITION_AUDIT_DELETION_KEY_PREFIX } },
      orderBy: { updatedAt: "desc" },
    });
    return rows;
  }

  try {
    // ---------- آماده‌سازی ----------
    const adminRow = await db.user.create({
      data: { fullName: admin.fullName, username: `audit-admin-${stamp}`, passwordHash: "x", role: "ADMIN" },
    });
    const teacherRow = await db.user.create({
      data: { fullName: teacher.fullName, username: `audit-teacher-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });
    const studentRow = await db.user.create({
      data: { fullName: student.fullName, username: `audit-student-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    admin.id = adminRow.id;
    teacher.id = teacherRow.id;
    student.id = studentRow.id;
    inactiveAdmin.id = adminRow.id;
    createdUserIds.push(adminRow.id, teacherRow.id, studentRow.id);

    const course = await db.course.create({ data: { title: `دوره تاریخچه ${stamp}` } });
    courseId = course.id;

    const competition = await db.competition.create({
      data: {
        title: `مسابقه تاریخچه ${stamp}`,
        description: "تست حذف تاریخچه",
        organizerName: "برگزارکننده تست",
        organizerRole: "ADMIN",
        audienceType: "GLOBAL",
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        status: "ACTIVE",
        maxScore: 100,
      },
    });
    competitionId = competition.id;

    await db.competitionParticipant.create({
      data: { competitionId: competition.id, studentId: studentRow.id },
    });
    const submission = await db.competitionSubmission.create({
      data: { competitionId: competition.id, studentId: studentRow.id },
    });
    const version = await db.competitionSubmissionVersion.create({
      data: { submissionId: submission.id, versionNo: 1, note: "نسخه تست" },
    });
    await db.competitionSubmissionFile.create({
      data: {
        versionId: version.id,
        originalName: "answer.zip",
        storedName: `stored-${stamp}.zip`,
        filePath: `competitions/${competition.id}/stored-${stamp}.zip`,
        mimeType: "application/zip",
        fileSize: 1024,
      },
    });
    const judgment = await db.competitionJudgment.create({
      data: {
        competitionId: competition.id,
        submissionId: submission.id,
        versionId: version.id,
        studentId: studentRow.id,
        score: 88,
        maxScore: 100,
        judgeName: "داور تست",
      },
    });
    await db.competitionScore.create({
      data: {
        competitionId: competition.id,
        studentId: studentRow.id,
        judgmentId: judgment.id,
        courseId: course.id,
        score: 88,
        maxScore: 100,
        monthKey: "2026-12",
        submittedAt: new Date(),
      },
    });
    await db.notification.create({
      data: {
        userId: studentRow.id,
        type: "COMPETITION_JUDGED",
        title: `نتیجه مسابقه ${marker}`,
        dedupeKey: `notif:comp-judged:${competition.id}:u${studentRow.id}`,
      },
    });

    // در این کپی ایزوله فقط رکوردهای تاریخچه پاک می‌شوند تا شمارش دقیق باشد
    await db.competitionAuditLog.deleteMany({});

    const baseTime = Date.now() - 25 * 60_000;
    const fixtures = Array.from({ length: 25 }, (_, index) => ({
      competitionId: competition.id,
      actorId: adminRow.id,
      actorName: adminRow.fullName,
      actorRole: "ADMIN",
      action: "JUDGMENT_RECORDED",
      details: `${marker} رویداد ${String(index + 1).padStart(2, "0")}`,
      createdAt: new Date(baseTime + index * 60_000),
    }));
    const created = await db.competitionAuditLog.createManyAndReturn({ data: fixtures });
    const createdIds = new Set(created.map((row) => row.id));
    check("۲۵ رکورد آزمایشی ساخته شد", created.length === 25 && (await auditTotal()) === 25);

    const before = await snapshot();

    // ============================================================
    // ۱) صفحه‌بندی سمت سرور — ۱۰ + ۱۰ + ۵
    // ============================================================
    const p1 = await auditLib.listCompetitionAuditLogsPage(undefined);
    const p2 = await auditLib.listCompetitionAuditLogsPage("2");
    const p3 = await auditLib.listCompetitionAuditLogsPage("3");

    check("تعداد کل ۲۵ و تعداد صفحات ۳ است", p1.total === 25 && p1.totalPages === 3, {
      total: p1.total,
      totalPages: p1.totalPages,
    });
    check("صفحه ۱ دقیقاً ۱۰ رکورد دارد", p1.rows.length === 10 && p1.page === 1);
    check("صفحه ۲ دقیقاً ۱۰ رکورد دارد", p2.rows.length === 10 && p2.page === 2);
    check("صفحه ۳ دقیقاً ۵ رکورد دارد", p3.rows.length === 5 && p3.page === 3);

    const allPageIds = [...p1.rows, ...p2.rows, ...p3.rows].map((row) => row.id);
    check(
      "مجموع سه صفحه = همه ۲۵ رکورد، بدون تکرار و بدون جاافتادگی",
      allPageIds.length === 25 &&
        new Set(allPageIds).size === 25 &&
        allPageIds.every((id) => createdIds.has(id))
    );

    const newestId = created[created.length - 1]!.id;
    const oldestId = created[0]!.id;
    check("جدیدترین رویداد در ابتدای صفحه ۱ است", p1.rows[0]?.id === newestId);
    check("قدیمی‌ترین رویداد در انتهای صفحه ۳ است", p3.rows[4]?.id === oldestId);

    const p2Again = await auditLib.listCompetitionAuditLogsPage("2");
    check(
      "ترتیب صفحه در بازخوانی همان صفحه تغییر نمی‌کند",
      p2.rows.map((row) => row.id).join(",") === p2Again.rows.map((row) => row.id).join(",")
    );

    check(
      "صفحه نامعتبر (متن/صفر/منفی) به صفحه ۱ برمی‌گردد",
      auditLib.parseCompetitionAuditPage("abc") === 1 &&
        auditLib.parseCompetitionAuditPage("0") === 1 &&
        auditLib.parseCompetitionAuditPage("-3") === 1
    );
    check(
      "صفحه خارج از محدوده به آخرین صفحه معتبر محدود می‌شود",
      auditLib.clampCompetitionAuditPage(99, 3) === 3 &&
        auditLib.clampCompetitionAuditPage(0, 3) === 1
    );

    const pageWithQuery = await auditLib.listCompetitionAuditLogsPage("99");
    check(
      "درخواست صفحه ۹۹ در عمل صفحه ۳ را با ۵ رکورد می‌دهد",
      pageWithQuery.page === 3 && pageWithQuery.rows.length === 5
    );

    const href = auditLib.competitionAuditPageHref(
      "/admin/competitions/leaderboard",
      { q: "داوری", from: "1405-09-01", competition: String(competition.id), auditPage: "2" },
      2
    );
    check(
      "لینک صفحه‌بندی فیلترها را حفظ می‌کند و پارامتر صفحه را یکتا می‌سازد",
      href.includes("q=") &&
        href.includes("from=") &&
        href.includes("competition=") &&
        href.includes("auditPage=2") &&
        href.split("auditPage=").length === 2
    );
    check(
      "لینک صفحه ۱ بدون پارامتر صفحه است",
      auditLib.competitionAuditPageHref("/admin/competitions/leaderboard", {}, 1) ===
        "/admin/competitions/leaderboard"
    );
    check("حالت بدون رکورد یک صفحه است", auditLib.competitionAuditTotalPages(0) === 1);

    // ============================================================
    // ۲) نمایش سمت سرور (در صورت اجرای سرور)
    // ============================================================
    let adminToken: string | null = null;
    let teacherToken: string | null = null;
    let studentToken: string | null = null;

    async function sessionFor(userId: number): Promise<string> {
      const token = randomBytes(32).toString("base64url");
      await db.authSession.create({
        data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600_000) },
      });
      return token;
    }

    if (BASE) {
      adminToken = await sessionFor(admin.id);
      teacherToken = await sessionFor(teacher.id);
      studentToken = await sessionFor(student.id);

      const ui1 = await http("/admin/competitions/leaderboard", adminToken);
      check("صفحه تاریخچه برای ادمین باز می‌شود", ui1.status === 200, ui1.status);
      check(
        "UI: رکورد کل و شماره صفحه از سرور نمایش داده می‌شود",
        ui1.text.includes(`از ${fa(25)} رویداد`) && ui1.text.includes(`صفحه ${fa(1)} از ${fa(3)}`)
      );
      check("UI: صفحه ۱ دقیقاً ۱۰ ردیف قابل انتخاب دارد", countRows(ui1.text) === 10, countRows(ui1.text));
      check(
        "UI: کنترل انتخاب همه و دکمه حذف موارد انتخاب‌شده موجود است",
        ui1.text.includes("انتخاب همه رکوردهای این صفحه") &&
          ui1.text.includes("حذف موارد انتخاب‌شده")
      );

      const ui2 = await http("/admin/competitions/leaderboard?auditPage=2", adminToken);
      const ui2Ids = p2.rows.filter((row) => ui2.text.includes(`#${row.id}`)).length;
      check(
        "UI: صفحه ۲ همان ۱۰ رکورد صفحه ۲ سرور را نشان می‌دهد (بدون تکرار صفحه ۱)",
        countRows(ui2.text) === 10 && ui2Ids === 10
      );

      const uiOverflow = await http("/admin/competitions/leaderboard?auditPage=99", adminToken);
      check(
        "UI: صفحه ۹۹ به آخرین صفحه معتبر (۳ با ۵ رکورد) محدود می‌شود",
        uiOverflow.text.includes(`صفحه ${fa(3)} از ${fa(3)}`) && countRows(uiOverflow.text) === 5
      );

      const uiInvalid = await http("/admin/competitions/leaderboard?auditPage=abc", adminToken);
      check(
        "UI: صفحه نامعتبر، صفحه ۱ را نشان می‌دهد",
        uiInvalid.text.includes(`صفحه ${fa(1)} از ${fa(3)}`) && countRows(uiInvalid.text) === 10
      );

      const teacherUi = await http("/admin/competitions/leaderboard", teacherToken);
      const studentUi = await http("/admin/competitions/leaderboard", studentToken);
      check(
        "مدرس از صفحه ادمین به داشبورد خودش هدایت می‌شود",
        teacherUi.status === 307 && (teacherUi.location ?? "").includes("/teacher")
      );
      check(
        "هنرجو از صفحه ادمین به داشبورد خودش هدایت می‌شود",
        studentUi.status === 307 && (studentUi.location ?? "").includes("/dashboard")
      );
    } else {
      console.log("SKIP  بررسی UI چون TEST_BASE_URL تنظیم نشده است.");
    }

    // ============================================================
    // ۳) حذف تکی
    // ============================================================
    const singleTarget = p2.rows[3]!.id;
    const historyBefore = (await deletionHistory()).length;
    const singleResult = await auditLib.deleteCompetitionAuditLogRows({
      actor: admin,
      ids: [singleTarget],
      operation: "single",
    });
    check("حذف تکی موفق است و یک رکورد گزارش می‌دهد", singleResult.deleted === 1, singleResult);
    check("رکورد حذف‌شده دیگر وجود ندارد", (await db.competitionAuditLog.count({ where: { id: singleTarget } })) === 0);
    check("سایر ۲۴ رکورد دست‌نخورده مانده‌اند", (await auditTotal()) === 24);
    check("شمارش کل و صفحه‌بندی پس از حذف به‌روز می‌شود", (await auditLib.listCompetitionAuditLogsPage(undefined)).total === 24);

    const historyAfterSingle = await deletionHistory();
    check("سابقه حذف تکی در مخزن مستقل ثبت شد", historyAfterSingle.length === historyBefore + 1);
    const singleRecord = historyAfterSingle[0]
      ? (JSON.parse(historyAfterSingle[0].value) as Record<string, unknown>)
      : null;
    check(
      "سابقه حذف تکی: محدوده مسابقات، عملیات single و تعداد ۱",
      singleRecord?.scope === "COMPETITION" &&
        singleRecord?.operation === "single" &&
        singleRecord?.count === 1
    );

    // ============================================================
    // ۴) حذف گروهی — فقط رکوردهای انتخاب‌شده
    // ============================================================
    const pageForBulk = await auditLib.listCompetitionAuditLogsPage("1");
    const bulkIds = pageForBulk.rows.slice(0, 3).map((row) => row.id);
    const untouchedIds = pageForBulk.rows.slice(3).map((row) => row.id);
    const bulkResult = await auditLib.deleteCompetitionAuditLogRows({
      actor: admin,
      ids: bulkIds,
      operation: "bulk",
    });
    check("حذف گروهی دقیقاً ۳ رکورد را حذف می‌کند", bulkResult.deleted === 3, bulkResult);
    check(
      "فقط رکوردهای انتخاب‌شده حذف شده‌اند",
      (await db.competitionAuditLog.count({ where: { id: { in: bulkIds } } })) === 0
    );
    check(
      "رکوردهای انتخاب‌نشده همان صفحه دست‌نخورده‌اند",
      (await db.competitionAuditLog.count({ where: { id: { in: untouchedIds } } })) === untouchedIds.length
    );
    check("تعداد کل به ۲۱ کاهش یافت", (await auditTotal()) === 21);

    if (BASE) {
      const afterBulkUi = await http("/admin/competitions/leaderboard", adminToken!);
      check(
        "UI پس از حذف گروهی، شمارش و فهرست را به‌روز نشان می‌دهد",
        afterBulkUi.text.includes(`از ${fa(21)} رویداد`) && countRows(afterBulkUi.text) === 10
      );
    }

    // ============================================================
    // ۵) انتخاب همه رکوردهای یک صفحه
    // ============================================================
    const pageToClear = await auditLib.listCompetitionAuditLogsPage("1");
    const selectAllIds = pageToClear.rows.map((row) => row.id);
    check("«انتخاب همه در صفحه» فقط ۱۰ رکورد همین صفحه را انتخاب می‌کند", selectAllIds.length === 10);
    const clearResult = await auditLib.deleteCompetitionAuditLogRows({
      actor: admin,
      ids: selectAllIds,
      operation: "bulk",
    });
    check("حذف همه رکوردهای صفحه ۱۰ رکورد را حذف می‌کند", clearResult.deleted === 10, clearResult);
    check("۱۱ رکورد باقی مانده است", (await auditTotal()) === 11);
    const afterClear = await auditLib.listCompetitionAuditLogsPage("1");
    check(
      "پس از خالی‌شدن صفحه، صفحه‌بندی به ۲ صفحه معتبر کاهش می‌یابد",
      afterClear.total === 11 && afterClear.totalPages === 2 && afterClear.rows.length === 10
    );
    const lastPage = await auditLib.listCompetitionAuditLogsPage("2");
    check("صفحه آخر فقط ۱ رکورد دارد", lastPage.rows.length === 1);

    // ============================================================
    // ۶) امنیت — نقش‌ها و درخواست‌های دستکاری‌شده
    // ============================================================
    const remaining = (await auditLib.listCompetitionAuditLogsPage("1")).rows[0]!.id;

    const teacherTry = await auditLib.deleteCompetitionAuditLogRows({
      actor: teacher,
      ids: [remaining],
      operation: "single",
    });
    check("مدرس نمی‌تواند تاریخچه را حذف کند", Boolean(teacherTry.error) && (await auditTotal()) === 11);

    const studentTry = await auditLib.deleteCompetitionAuditLogRows({
      actor: student,
      ids: [remaining],
      operation: "single",
    });
    check("هنرجو نمی‌تواند تاریخچه را حذف کند", Boolean(studentTry.error) && (await auditTotal()) === 11);

    const inactiveTry = await auditLib.deleteCompetitionAuditLogRows({
      actor: inactiveAdmin,
      ids: [remaining],
      operation: "single",
    });
    check("مدیر غیرفعال نمی‌تواند حذف کند", Boolean(inactiveTry.error) && (await auditTotal()) === 11);

    const forgedTry = await auditLib.deleteCompetitionAuditLogRows({
      actor: admin,
      ids: [9_999_999],
      operation: "single",
    });
    check("شناسه جعلی/غیرموجود حذف نمی‌شود و خطا می‌دهد", Boolean(forgedTry.error) && (await auditTotal()) === 11);

    const emptyTry = await auditLib.deleteCompetitionAuditLogRows({ actor: admin, ids: [], operation: "bulk" });
    check("درخواست بدون شناسه رد می‌شود", Boolean(emptyTry.error) && (await auditTotal()) === 11);

    const tooManyTry = await auditLib.deleteCompetitionAuditLogRows({
      actor: admin,
      ids: Array.from({ length: auditLib.COMPETITION_AUDIT_DELETE_LIMIT + 1 }, (_, index) => index + 1),
      operation: "bulk",
    });
    check(
      `بیش از ${fa(auditLib.COMPETITION_AUDIT_DELETE_LIMIT)} شناسه در یک درخواست رد می‌شود`,
      Boolean(tooManyTry.error) && (await auditTotal()) === 11
    );

    const negativeTry = await auditLib.deleteCompetitionAuditLogRows({ actor: admin, ids: [-5], operation: "single" });
    const floatTry = await auditLib.deleteCompetitionAuditLogRows({ actor: admin, ids: [2.5], operation: "single" });
    const stringTry = await auditLib.deleteCompetitionAuditLogRows({
      actor: admin,
      ids: ["abc" as unknown as number],
      operation: "single",
    });
    check(
      "شناسه منفی/اعشاری/متنی با Zod رد می‌شود",
      Boolean(negativeTry.error) && Boolean(floatTry.error) && Boolean(stringTry.error) && (await auditTotal()) === 11
    );

    const duplicateTry = await auditLib.deleteCompetitionAuditLogRows({
      actor: admin,
      ids: [remaining, remaining, remaining],
      operation: "bulk",
    });
    check(
      "شناسه تکراری فقط یک رکورد را حذف می‌کند",
      duplicateTry.deleted === 1 && (await auditTotal()) === 10
    );

    // ============================================================
    // ۷) حفظ کامل اطلاعات اصلی مسابقات
    // ============================================================
    const after = await snapshot();
    check(
      "هیچ داده اصلی مسابقات (مسابقه/فایل/مخاطب/پاسخ/نسخه/داوری/امتیاز/اعلان) تغییر نکرد",
      JSON.stringify(before) === JSON.stringify(after),
      { before, after }
    );
    check(
      "مسابقه همچنان با همان شناسه و عنوان موجود است",
      (await db.competition.findUnique({ where: { id: competition.id }, select: { title: true } }))?.title ===
        competition.title
    );
    check(
      "داوری و امتیاز مسابقه دست‌نخورده‌اند",
      (await db.competitionJudgment.count({ where: { competitionId: competition.id } })) === 1 &&
        (await db.competitionScore.count({ where: { competitionId: competition.id } })) === 1
    );
    check(
      "اعلان مرتبط با مسابقه حذف نشده است",
      (await db.notification.count({ where: { dedupeKey: `notif:comp-judged:${competition.id}:u${studentRow.id}` } })) === 1
    );

    // ============================================================
    // ۸) حالت بدون رکورد
    // ============================================================
    const rest = (await auditLib.listCompetitionAuditLogsPage("1")).rows.map((row) => row.id);
    const finalDelete = await auditLib.deleteCompetitionAuditLogRows({ actor: admin, ids: rest, operation: "bulk" });
    check("حذف باقی رکوردها موفق است", finalDelete.deleted === rest.length, finalDelete);
    const emptyPage = await auditLib.listCompetitionAuditLogsPage(undefined);
    check(
      "حالت بدون رکورد: تعداد ۰، یک صفحه و فهرست خالی",
      emptyPage.total === 0 && emptyPage.totalPages === 1 && emptyPage.page === 1 && emptyPage.rows.length === 0
    );
    check("مسابقه پس از پاک‌شدن کامل تاریخچه هنوز موجود است", (await db.competition.count({ where: { id: competition.id } })) === 1);

    if (BASE && adminToken) {
      const emptyUi = await http("/admin/competitions/leaderboard", adminToken);
      check(
        "UI حالت خالی: پیام «هنوز رویدادی ثبت نشده است» و بدون شماره صفحه",
        emptyUi.text.includes("هنوز رویدادی ثبت نشده است.") && countRows(emptyUi.text) === 0
      );
    }
  } finally {
    // پاک‌سازی داده آزمایشی از همان دیتابیس تست
    await db.appSetting
      .deleteMany({ where: { key: { startsWith: auditLib.COMPETITION_AUDIT_DELETION_KEY_PREFIX } } })
      .catch(() => undefined);
    await db.notification.deleteMany({ where: { title: { contains: marker } } }).catch(() => undefined);
    if (competitionId) {
      await db.competition.deleteMany({ where: { id: competitionId } }).catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
      await db.authSession.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => undefined);
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => undefined);
    }
    if (courseId) await db.course.deleteMany({ where: { id: courseId } }).catch(() => undefined);
    await db.$disconnect();

    if (!FIXED_DB) {
      await fs.rm(dbPath, { force: true }).catch(() => undefined);
      await fs.rm(`${dbPath}-journal`, { force: true }).catch(() => undefined);
    }
  }

  console.log(`\n${pass} پاس / ${fail} خطا`);
  if (failures.length > 0) {
    console.log("موارد خطادار:", failures.join(" | "));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("TEST_FAILED", error);
  process.exitCode = 1;
});
