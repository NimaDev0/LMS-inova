/**
 * آپدیت ۲۱ — تست کامل چرخه مسابقه روی دیتابیس آزمایشی مستقل
 *
 * چرخه: ساخت مسابقه ← شرکت‌کننده ← ارسال پاسخ ← داوری ← ثبت امتیاز ← اصلاح داوری ← پایان مسابقه
 *
 * اجرا (فقط روی کپی دیتابیس، هرگز روی dev.db واقعی):
 *   1) کپی:  cp prisma/dev.db /tmp/inova-u21/test.db
 *   2) سرور: DATABASE_URL="file:<abs>/test.db" STORAGE_DIR=<temp> npx next start -p 3212 -H 127.0.0.1
 *   3) تست:  DATABASE_URL="file:<abs>/test.db" STORAGE_DIR=<temp> TEST_BASE_URL=http://127.0.0.1:3212 npm run test:update21
 *
 * حفاظ: اگر مسیر دیتابیس نشانه آزمایشی نداشته باشد، تست بدون هیچ تغییری متوقف می‌شود.
 */
import { createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const DB_URL = process.env.DATABASE_URL ?? "";
const BASE = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3212";

if (!/(qa|test|u21|tmp|temp|copy)/i.test(DB_URL)) {
  console.error(
    `⛔ این تست فقط روی دیتابیس آزمایشی اجرا می‌شود.\n   DATABASE_URL فعلی نشانه آزمایشی ندارد: «${DB_URL || "(خالی)"}»\n   هیچ تغییری انجام نشد.`
  );
  process.exit(2);
}

const db = new PrismaClient();
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64"
);
const STORAGE_DIR = process.env.STORAGE_DIR ?? "./storage";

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

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

async function http(
  route: string,
  init: { method?: string; token?: string; form?: FormData; jsonBody?: unknown } = {}
) {
  const headers: Record<string, string> = { origin: BASE };
  if (init.token) headers.cookie = `inova_session=${init.token}`;
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.jsonBody !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.jsonBody);
  }
  const res = await fetch(`${BASE}${route}`, {
    method: init.method ?? "GET",
    headers,
    body,
    redirect: "manual",
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = null;
  }
  return { status: res.status, text, json };
}

function competitionForm(input: {
  title: string;
  startsAt: string;
  endsAt: string;
  studentIds: number[];
}) {
  const form = new FormData();
  form.append("title", input.title);
  form.append("description", "چرخه کامل تست آپدیت ۲۱");
  form.append("rules", "قوانین تست");
  form.append("audienceType", "SELECTED");
  for (const id of input.studentIds) form.append("studentIds", String(id));
  form.append("startsAt", input.startsAt);
  form.append("endsAt", input.endsAt);
  form.append("maxFileSizeMb", "5");
  form.append("maxScore", "100");
  form.append("allowedExtensions", "png");
  form.append("gamificationEnabled", "on");
  form.append("isActive", "on");
  return form;
}

async function main() {
  const stamp = Date.now().toString(36);
  const createdUserIds: number[] = [];
  let competitionId = 0;
  let courseId = 0;

  const before = {
    competitions: await db.competition.count(),
    audit: await db.competitionAuditLog.count(),
    users: await db.user.count(),
  };

  try {
    // ---------- آماده‌سازی: کاربران و دوره آزمایشی ----------
    const admin = await db.user.create({
      data: { fullName: `ادمین چرخه ${stamp}`, username: `u21-admin-${stamp}`, passwordHash: "x", role: "ADMIN" },
    });
    const studentA = await db.user.create({
      data: { fullName: `هنرجوی چرخه الف ${stamp}`, username: `u21-sa-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    const studentB = await db.user.create({
      data: { fullName: `هنرجوی چرخه ب ${stamp}`, username: `u21-sb-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    createdUserIds.push(admin.id, studentA.id, studentB.id);

    const course = await db.course.create({
      data: { title: `دوره چرخه ${stamp}`, description: "دوره آزمایشی" },
    });
    courseId = course.id;
    await db.courseEnrollment.createMany({
      data: [
        { courseId: course.id, studentId: studentA.id },
        { courseId: course.id, studentId: studentB.id },
      ],
    });

    async function sessionFor(userId: number): Promise<string> {
      const token = randomBytes(32).toString("base64url");
      await db.authSession.create({
        data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600_000) },
      });
      return token;
    }
    const adminToken = await sessionFor(admin.id);
    const tokenA = await sessionFor(studentA.id);
    const tokenB = await sessionFor(studentB.id);

    // ---------- ۱) ساخت مسابقه ----------
    const startsAt = new Date(Date.now() - 5 * 60_000).toISOString();
    const endsAt = new Date(Date.now() + 2 * 3600_000).toISOString();
    const created = await http("/api/competitions", {
      method: "POST",
      token: adminToken,
      form: competitionForm({
        title: `مسابقه چرخه ${stamp}`,
        startsAt,
        endsAt,
        studentIds: [studentA.id, studentB.id],
      }),
    });
    competitionId = Number(created.json?.id ?? 0);
    check("۱. ساخت مسابقه با مخاطب انتخابی", created.status === 201 && competitionId > 0, created);

    const participants = await db.competitionParticipant.findMany({ where: { competitionId } });
    check(
      "۲. شرکت‌کنندگان انتخابی ثبت شدند",
      participants.length === 2 &&
        participants.some((p) => p.studentId === studentA.id) &&
        participants.some((p) => p.studentId === studentB.id),
      participants.map((p) => p.studentId)
    );

    const createAudit = await db.competitionAuditLog.count({
      where: { competitionId, action: "COMPETITION_CREATED" },
    });
    check("۳. رویداد ساخت مسابقه در Audit Log ثبت شد", createAudit === 1, createAudit);

    // ---------- ۲) دید هنرجو و ارسال پاسخ ----------
    const listA = await http("/dashboard/competitions", { token: tokenA });
    check(
      "۴. مسابقه در فهرست هنرجوی شرکت‌کننده دیده می‌شود",
      listA.status === 200 && listA.text.includes(`مسابقه چرخه ${stamp}`),
      listA.status
    );

    const outsider = await db.user.create({
      data: { fullName: `هنرجوی بیرونی ${stamp}`, username: `u21-so-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    createdUserIds.push(outsider.id);
    const tokenOut = await sessionFor(outsider.id);

    const submitOut = await http(`/api/competitions/${competitionId}/submissions`, {
      method: "POST",
      token: tokenOut,
      form: (() => {
        const f = new FormData();
        f.append("note", "پاسخ بیرونی");
        f.append("files", new Blob([PNG_1X1], { type: "image/png" }), "answer.png");
        return f;
      })(),
    });
    check("۵. هنرجوی غیرشرکت‌کننده نمی‌تواند پاسخ دهد", submitOut.status === 404, submitOut.status);

    async function submissionForm(note: string) {
      const form = new FormData();
      form.append("note", note);
      form.append("files", new Blob([PNG_1X1], { type: "image/png" }), "answer.png");
      return form;
    }

    const submitA = await http(`/api/competitions/${competitionId}/submissions`, {
      method: "POST",
      token: tokenA,
      form: await submissionForm("پاسخ هنرجوی الف"),
    });
    check("۶. هنرجوی الف پاسخ را ارسال می‌کند", submitA.status === 201, submitA);

    const subA = await db.competitionSubmission.findUnique({
      where: { competitionId_studentId: { competitionId, studentId: studentA.id } },
      include: { versions: { include: { files: true } } },
    });
    const subAFiles = subA?.versions.flatMap((version) => version.files) ?? [];
    check(
      "۷. پاسخ با یک نسخه و یک فایل ذخیره شد",
      Boolean(subA) && subA!.versions.length === 1 && subAFiles.length === 1,
      subA ? { versions: subA.versions.length, files: subAFiles.length } : null
    );
    const storedPath = subAFiles[0]?.filePath ?? "";
    const storedExists = storedPath
      ? await fs
          .stat(path.resolve(STORAGE_DIR, storedPath))
          .then(() => true)
          .catch(() => false)
      : false;
    check("۸. فایل پاسخ در فضای ذخیره‌سازی نوشته شد", storedExists, storedPath);

    const submitB = await http(`/api/competitions/${competitionId}/submissions`, {
      method: "POST",
      token: tokenB,
      form: await submissionForm("پاسخ هنرجوی ب"),
    });
    check("۹. هنرجوی ب هم پاسخ می‌دهد", submitB.status === 201, submitB);

    const subB = await db.competitionSubmission.findUnique({
      where: { competitionId_studentId: { competitionId, studentId: studentB.id } },
    });

    // ---------- ۳) داوری ----------
    async function judge(submissionId: number, score: number, reason = "") {
      const form = new FormData();
      form.append("submissionId", String(submissionId));
      form.append("score", String(score));
      form.append("feedback", "داوری تست چرخه");
      form.append("reason", reason);
      return http(`/api/competitions/${competitionId}/judgments`, {
        method: "POST",
        token: adminToken,
        form,
      });
    }

    const judgeA = await judge(subA!.id, 82);
    check("۱۰. داوری پاسخ هنرجوی الف", judgeA.status === 200, judgeA);

    const judgedA = await db.competitionSubmission.findUnique({ where: { id: subA!.id } });
    const judgmentA = await db.competitionJudgment.findMany({
      where: { submissionId: subA!.id },
      orderBy: { id: "asc" },
    });
    check(
      "۱۱. داوری جاری ثبت شد و پاسخ GRADED شد",
      judgedA?.status === "GRADED" &&
        judgmentA.length === 1 &&
        judgmentA[0].score === 82 &&
        judgmentA[0].isCurrent,
      { status: judgedA?.status, rows: judgmentA.map((j) => j.score) }
    );

    const scoreA = await db.competitionScore.findMany({
      where: { competitionId, studentId: studentA.id },
    });
    check(
      "۱۲. امتیاز در گیمیفیکیشن ثبت شد",
      scoreA.length === 1 && scoreA[0].score === 82 && scoreA[0].isActive,
      scoreA.map((s) => s.score)
    );

    const judgeBlack = await judge(subB!.id, 61);
    check("۱۳. داوری پاسخ هنرجوی ب", judgeBlack.status === 200, judgeBlack);
    const scoresAll = await db.competitionScore.findMany({ where: { competitionId } });
    check("۱۴. برای هر شرکت‌کننده یک ردیف امتیاز", scoresAll.length === 2, scoresAll.length);

    // ---------- ۴) اصلاح داوری ----------
    const correctA = await judge(subA!.id, 92, "اصلاح امتیاز");
    const scoreA2 = await db.competitionScore.findMany({
      where: { competitionId, studentId: studentA.id },
    });
    const judgmentA2 = await db.competitionJudgment.findMany({
      where: { submissionId: subA!.id },
      orderBy: { id: "asc" },
    });
    check(
      "۱۵. اصلاح امتیاز، ردیف گیمیفیکیشن را تکرار نمی‌کند",
      correctA.status === 200 && scoreA2.length === 1 && scoreA2[0].score === 92,
      scoreA2.map((s) => s.score)
    );
    check(
      "۱۶. تاریخچه داوری حفظ و فقط آخرین داوری جاری است",
      judgmentA2.length === 2 && judgmentA2.filter((j) => j.isCurrent).length === 1,
      judgmentA2.map((j) => ({ score: j.score, current: j.isCurrent }))
    );

    const repeat = await judge(subA!.id, 92, "اصلاح امتیاز");
    check("۱۷. داوری تکراری با همان امتیاز رد می‌شود", repeat.status === 409, repeat.status);

    const invalid = await judge(subA!.id, 120);
    check("۱۸. امتیاز بیشتر از سقف رد می‌شود", invalid.status === 400, invalid.status);

    // ---------- ۵) نمایش برای هنرجو ----------
    const progressA = await http("/dashboard/progress", { token: tokenA });
    check(
      "۱۹. امتیاز در صفحه پیشرفت هنرجو دیده می‌شود",
      progressA.status === 200 && progressA.text.includes(new Intl.NumberFormat("fa-IR").format(92)),
      progressA.status
    );

    const leaderboard = await http("/admin/competitions/leaderboard", { token: adminToken });
    check(
      "۲۰. لیدربورد نام و امتیاز هنرجو را نشان می‌دهد",
      leaderboard.status === 200 &&
        leaderboard.text.includes(studentA.fullName) &&
        leaderboard.text.includes(new Intl.NumberFormat("fa-IR").format(92)),
      leaderboard.status
    );

    // ---------- ۶) پایان مسابقه ----------
    const end = await http(`/api/competitions/${competitionId}`, {
      method: "PATCH",
      token: adminToken,
      jsonBody: { action: "end", reason: "پایان تست چرخه" },
    });
    const ended = await db.competition.findUnique({ where: { id: competitionId } });
    check(
      "۲۱. پایان مسابقه ثبت شد",
      end.status === 200 && ended?.status === "COMPLETED" && ended.endSource === "MANUAL",
      { status: end.status, row: ended?.status, source: ended?.endSource }
    );

    const submitAfterEnd = await http(`/api/competitions/${competitionId}/submissions`, {
      method: "POST",
      token: tokenA,
      form: await submissionForm("پاسخ پس از پایان"),
    });
    check("۲۲. ارسال پاسخ پس از پایان مسدود است", submitAfterEnd.status === 403, submitAfterEnd.status);

    const auditActions = await db.competitionAuditLog.findMany({
      where: { competitionId },
      select: { action: true },
    });
    const actionSet = new Set(auditActions.map((a) => a.action));
    check(
      "۲۳. همه گام‌ها در Audit Log ثبت شدند",
      ["COMPETITION_CREATED", "SUBMISSION_CREATED", "JUDGMENT_RECORDED", "JUDGMENT_CORRECTED", "COMPETITION_ENDED_MANUALLY"].every(
        (a) => actionSet.has(a)
      ),
      [...actionSet]
    );

    const notices = await db.notification.count({ where: { userId: admin.id } });
    check("۲۴. اعلان پنل برگزارکننده ساخته شد", notices > 0, notices);
  } finally {
    // ---------- پاک‌سازی: فقط داده‌های همین تست ----------
    if (competitionId) {
      await db.competition.delete({ where: { id: competitionId } }).catch(() => undefined);
    }
    if (courseId) {
      await db.course.delete({ where: { id: courseId } }).catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
      await db.notification.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => undefined);
      await db.authSession.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => undefined);
      await db.auditLog.deleteMany({ where: { actorId: { in: createdUserIds } } }).catch(() => undefined);
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => undefined);
    }
    if (competitionId) {
      await fs
        .rm(path.resolve(STORAGE_DIR, "uploads", "competitions", String(competitionId)), {
          recursive: true,
          force: true,
        })
        .catch(() => undefined);
    }

    const after = {
      competitions: await db.competition.count(),
      audit: await db.competitionAuditLog.count(),
      users: await db.user.count(),
    };
    check(
      "۲۵. داده‌های تست پاک شد و شمارش‌ها به حالت قبل برگشت (به‌جز Audit Log)",
      after.competitions === before.competitions && after.users === before.users,
      { before, after }
    );
    console.log(
      `یادداشت: Audit Log مسابقه پس از حذف، با competitionId=null باقی می‌ماند (قبل ${before.audit}، بعد ${after.audit}).`
    );
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (failures.length > 0) console.log("ناموفق‌ها:", failures.join(" | "));
  await db.$disconnect();
  process.exit(fail === 0 && pass > 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error("خطای اجرای تست:", error);
  await db.$disconnect();
  process.exit(1);
});
