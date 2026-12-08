/**
 * تست یکپارچه چهار مشکل مسابقات — روی سرور و دیتابیس واقعی
 *
 *   npm run build && npx next start -p 3210
 *   TEST_BASE_URL=http://localhost:3210 npm run test:competitions-critical
 *
 * این تست داده‌های موقت می‌سازد و در پایان همه را حذف می‌کند.
 *
 * پوشش:
 *   ۱) دیده‌شدن دکمه «پایان دستی مسابقه» در پنل ادمین/مدرس و نبودن آن برای هنرجو
 *   ۲) یکسانی زمان شروع در فرم، API، دیتابیس، پنل ادمین/مدرس/هنرجو و پایداری پس از ویرایش
 *   ۳) ثبت فوری امتیاز داوری در امتیاز هنرجو بدون تکرار و با اصلاح درست
 *   ۴) زمان پایان در اعلان‌ها: برنامه‌ریزی‌شده در اعلان زمان‌بندی، واقعی در اعلان پایان
 */
import { createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3210";
const db = new PrismaClient();
const TEHRAN = "Asia/Tehran";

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

// ---------- زمان تهران (پیاده‌سازی مستقل در تست) ----------

const tehranPartsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TEHRAN,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function tehranParts(value: Date) {
  const parts = tehranPartsFmt.formatToParts(value);
  const read = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    gy: read("year"),
    gm: read("month"),
    gd: read("day"),
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

/** ساعت دیواری تهران → لحظه UTC */
function tehranWallToUtc(gy: number, gm: number, gd: number, hour: number, minute: number) {
  const guess = Date.UTC(gy, gm - 1, gd, hour, minute, 0);
  const parts = tehranParts(new Date(guess));
  const asUtc = Date.UTC(parts.gy, parts.gm - 1, parts.gd, parts.hour, parts.minute, parts.second);
  return new Date(guess - (asUtc - guess));
}

/** همان قالب نمایشی سامانه (تاریخ شمسی + ساعت تهران) */
const labelFmt = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: TEHRAN,
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const clockFmt = new Intl.DateTimeFormat("fa-IR", {
  timeZone: TEHRAN,
  hour: "2-digit",
  minute: "2-digit",
});
const faNumberFmt = new Intl.NumberFormat("fa-IR");

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

interface HttpResult {
  status: number;
  text: string;
  json: Record<string, unknown> | null;
}

async function http(
  path: string,
  init: {
    method?: string;
    token?: string;
    form?: FormData;
    jsonBody?: unknown;
  } = {}
): Promise<HttpResult> {
  const headers: Record<string, string> = { origin: BASE };
  if (init.token) headers.cookie = `inova_session=${init.token}`;
  let body: BodyInit | undefined;
  if (init.form) {
    body = init.form;
  } else if (init.jsonBody !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.jsonBody);
  }
  const res = await fetch(`${BASE}${path}`, {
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

/** PNG ۱×۱ معتبر برای آپلود پاسخ */
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64"
);

function competitionForm(input: {
  title: string;
  startsAt: string;
  endsAt: string;
  courseId: number;
  studentIds?: number[];
  audienceType?: string;
  gamification?: boolean;
  maxScore?: number;
}): FormData {
  const form = new FormData();
  form.append("title", input.title);
  form.append("description", "مسابقه تست یکپارچه");
  form.append("rules", "قوانین تست");
  form.append("audienceType", input.audienceType ?? "COURSE");
  if ((input.audienceType ?? "COURSE") === "COURSE") {
    form.append("courseId", String(input.courseId));
  }
  for (const id of input.studentIds ?? []) form.append("studentIds", String(id));
  form.append("startsAt", input.startsAt);
  form.append("endsAt", input.endsAt);
  form.append("maxFileSizeMb", "5");
  form.append("maxScore", String(input.maxScore ?? 100));
  form.append("allowedExtensions", "png");
  if (input.gamification !== false) form.append("gamificationEnabled", "on");
  form.append("isActive", "on");
  return form;
}

async function main() {
  const stamp = Date.now().toString(36);
  const createdUserIds: number[] = [];
  const createdCompetitionIds: number[] = [];
  let courseId = 0;

  try {
    // ---------- کاربران و نشست ----------
    const admin = await db.user.create({
      data: { fullName: `ادمین تست ${stamp}`, username: `cc-admin-${stamp}`, passwordHash: "x", role: "ADMIN" },
    });
    const teacherOwner = await db.user.create({
      data: { fullName: `مدرس برگزارکننده ${stamp}`, username: `cc-towner-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });
    const teacherOther = await db.user.create({
      data: { fullName: `مدرس دیگر ${stamp}`, username: `cc-tother-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });
    const studentA = await db.user.create({
      data: { fullName: `هنرجوی الف ${stamp}`, username: `cc-sa-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    const studentB = await db.user.create({
      data: { fullName: `هنرجوی ب ${stamp}`, username: `cc-sb-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    createdUserIds.push(admin.id, teacherOwner.id, teacherOther.id, studentA.id, studentB.id);

    async function sessionFor(userId: number): Promise<string> {
      const token = randomBytes(32).toString("base64url");
      await db.authSession.create({
        data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600_000) },
      });
      return token;
    }
    const adminToken = await sessionFor(admin.id);
    const teacherToken = await sessionFor(teacherOwner.id);
    const otherTeacherToken = await sessionFor(teacherOther.id);
    const studentToken = await sessionFor(studentA.id);

    const course = await db.course.create({
      data: { title: `دوره تست ${stamp}`, description: "دوره تست" },
    });
    courseId = course.id;
    await db.teacherCourse.create({
      data: { teacherId: teacherOwner.id, courseId: course.id },
    });
    await db.courseEnrollment.createMany({
      data: [
        { courseId: course.id, studentId: studentA.id },
        { courseId: course.id, studentId: studentB.id },
      ],
    });

    // ==========================================================
    // مسابقه زمان‌بندی‌شده (آینده) — تست ۱، ۲، ۴
    // ==========================================================
    const today = tehranParts(new Date());
    const futureDay = tehranParts(new Date(Date.now() + 2 * 86_400_000));
    const plannedStart = tehranWallToUtc(futureDay.gy, futureDay.gm, futureDay.gd, 9, 15);
    const plannedEnd = tehranWallToUtc(futureDay.gy, futureDay.gm, futureDay.gd, 11, 45);

    const scheduleCreate = await http("/api/competitions", {
      method: "POST",
      token: teacherToken,
      form: competitionForm({
        title: `مسابقه آینده ${stamp}`,
        startsAt: plannedStart.toISOString(),
        endsAt: plannedEnd.toISOString(),
        courseId: course.id,
      }),
    });
    check("ساخت مسابقه زمان‌بندی‌شده موفق است", scheduleCreate.status === 201, scheduleCreate);
    const scheduleId = Number(scheduleCreate.json?.id ?? 0);
    if (scheduleId) createdCompetitionIds.push(scheduleId);

    // ==========================================================
    // ۲) یکسانی زمان شروع در همه مسیرها
    // ==========================================================
    const stored = await db.competition.findUniqueOrThrow({ where: { id: scheduleId } });
    check(
      "زمان ذخیره‌شده در دیتابیس همان ساعت دیواری تهران است (۰۹:۱۵)",
      stored.startsAt.getTime() === plannedStart.getTime() &&
        tehranParts(stored.startsAt).hour === 9 &&
        tehranParts(stored.startsAt).minute === 15,
      {
        stored: stored.startsAt.toISOString(),
        expected: plannedStart.toISOString(),
        tehran: tehranParts(stored.startsAt),
      }
    );
    check(
      "زمان پایان ذخیره‌شده ۱۱:۴۵ تهران است",
      stored.endsAt.getTime() === plannedEnd.getTime(),
      { stored: stored.endsAt.toISOString(), expected: plannedEnd.toISOString() }
    );

    const expectedStartLabel = labelFmt.format(plannedStart);
    const expectedEndLabel = labelFmt.format(plannedEnd);

    const adminDetail = await http(`/admin/competitions/${scheduleId}`, { token: adminToken });
    check("صفحه مدیریت مسابقه برای ادمین باز می‌شود", adminDetail.status === 200, adminDetail.status);
    check(
      "پنل ادمین زمان شروع را همان لحظه‌ی انتخاب‌شده نشان می‌دهد",
      adminDetail.text.includes(expectedStartLabel),
      { expected: expectedStartLabel }
    );
    check(
      "پنل ادمین زمان پایان برنامه‌ریزی‌شده را همان لحظه نشان می‌دهد",
      adminDetail.text.includes(expectedEndLabel)
    );

    const teacherDetail = await http(`/teacher/competitions/${scheduleId}`, { token: teacherToken });
    check("صفحه مدیریت مسابقه برای مدرس برگزارکننده باز می‌شود", teacherDetail.status === 200);
    check(
      "پنل مدرس همان زمان شروع را نشان می‌دهد",
      teacherDetail.text.includes(expectedStartLabel)
    );

    const studentList = await http("/dashboard/competitions", { token: studentToken });
    check("فهرست مسابقات هنرجو باز می‌شود", studentList.status === 200);
    check(
      "پنل هنرجو همان زمان شروع را نشان می‌دهد",
      studentList.text.includes(expectedStartLabel),
      { expected: expectedStartLabel }
    );
    const studentDetail = await http(`/dashboard/competitions/${scheduleId}`, { token: studentToken });
    check("جزئیات مسابقه برای هنرجو باز می‌شود", studentDetail.status === 200);
    check(
      "صفحه هنرجو همان زمان شروع را نشان می‌دهد",
      studentDetail.text.includes(expectedStartLabel)
    );

    const editPage = await http(`/teacher/competitions/${scheduleId}/edit`, { token: teacherToken });
    check("فرم ویرایش همان لحظه ISO را به فرم می‌دهد", editPage.text.includes(plannedStart.toISOString()));

    const adminDetail2 = await http(`/admin/competitions/${scheduleId}`, { token: adminToken });
    check(
      "Refresh زمان را تغییر نمی‌دهد",
      adminDetail2.text.includes(expectedStartLabel) &&
        adminDetail2.text.includes(plannedStart.toISOString().slice(0, 16))
    );

    // ورودی دارای offset صریح نباید دوباره تبدیل شود
    const offsetCreate = await http("/api/competitions", {
      method: "POST",
      token: adminToken,
      form: competitionForm({
        title: `مسابقه offset ${stamp}`,
        // همان لحظه با نمایش offset صریح تهران
        startsAt: `${futureDay.gy}-${String(futureDay.gm).padStart(2, "0")}-${String(futureDay.gd).padStart(2, "0")}T09:15:00+03:30`,
        endsAt: `${futureDay.gy}-${String(futureDay.gm).padStart(2, "0")}-${String(futureDay.gd).padStart(2, "0")}T11:45:00+03:30`,
        courseId: course.id,
      }),
    });
    const offsetId = Number(offsetCreate.json?.id ?? 0);
    if (offsetId) createdCompetitionIds.push(offsetId);
    const offsetRow = offsetId
      ? await db.competition.findUnique({ where: { id: offsetId } })
      : null;
    check(
      "ورودی دارای offset صریح دوباره تبدیل نمی‌شود",
      Boolean(offsetRow && offsetRow.startsAt.getTime() === plannedStart.getTime()),
      offsetRow?.startsAt.toISOString()
    );

    // ورودی بدون timezone = ساعت دیواری تهران (مستقل از منطقه سرور)
    const naiveCreate = await http("/api/competitions", {
      method: "POST",
      token: adminToken,
      form: competitionForm({
        title: `مسابقه بدون timezone ${stamp}`,
        startsAt: `${futureDay.gy}-${String(futureDay.gm).padStart(2, "0")}-${String(futureDay.gd).padStart(2, "0")}T09:15`,
        endsAt: `${futureDay.gy}-${String(futureDay.gm).padStart(2, "0")}-${String(futureDay.gd).padStart(2, "0")}T11:45`,
        courseId: course.id,
      }),
    });
    const naiveId = Number(naiveCreate.json?.id ?? 0);
    if (naiveId) createdCompetitionIds.push(naiveId);
    const naiveRow = naiveId ? await db.competition.findUnique({ where: { id: naiveId } }) : null;
    check(
      "ورودی بدون timezone به‌عنوان ساعت دیواری تهران ذخیره می‌شود",
      Boolean(naiveRow && naiveRow.startsAt.getTime() === plannedStart.getTime()),
      naiveRow?.startsAt.toISOString()
    );

    // ==========================================================
    // ۱) دکمه پایان دستی
    // ==========================================================
    check(
      "دکمه «پایان دستی مسابقه» در پنل ادمین دیده می‌شود",
      adminDetail.text.includes("پایان دستی مسابقه"),
      "متن دکمه در HTML صفحه ادمین پیدا نشد"
    );
    check(
      "دکمه «پایان دستی مسابقه» در پنل مدرس برگزارکننده دیده می‌شود",
      teacherDetail.text.includes("پایان دستی مسابقه")
    );
    check(
      "هنرجو هیچ دکمه مدیریتی/پایان دستی نمی‌بیند",
      !studentDetail.text.includes("پایان دستی مسابقه") &&
        !studentDetail.text.includes("لغو مسابقه")
    );

    const foreignDetail = await http(`/teacher/competitions/${scheduleId}`, { token: otherTeacherToken });
    check("مدرس غیرمجاز به صفحه مدیریت مسابقه دسترسی ندارد", foreignDetail.status === 404, foreignDetail.status);
    const foreignEnd = await http(`/api/competitions/${scheduleId}`, {
      method: "PATCH",
      token: otherTeacherToken,
      jsonBody: { action: "end" },
    });
    check("مدرس غیرمجاز نمی‌تواند مسابقه را پایان دهد", foreignEnd.status === 403, foreignEnd.status);

    // ==========================================================
    // مسابقه در حال برگزاری — پاسخ، پایان دستی، داوری، امتیاز
    // ==========================================================
    const liveStart = new Date(Date.now() - 15 * 60_000);
    const liveEnd = new Date(Date.now() + 45 * 60_000);
    const liveCreate = await http("/api/competitions", {
      method: "POST",
      token: teacherToken,
      form: competitionForm({
        title: `مسابقه در حال برگزاری ${stamp}`,
        startsAt: liveStart.toISOString(),
        endsAt: liveEnd.toISOString(),
        courseId: course.id,
      }),
    });
    check("ساخت مسابقه در حال برگزاری موفق است", liveCreate.status === 201, liveCreate);
    const liveId = Number(liveCreate.json?.id ?? 0);
    if (liveId) createdCompetitionIds.push(liveId);

    const liveAdminDetail = await http(`/admin/competitions/${liveId}`, { token: adminToken });
    check(
      "دکمه پایان دستی برای مسابقه در حال برگزاری هم دیده می‌شود",
      liveAdminDetail.text.includes("پایان دستی مسابقه")
    );

    // پاسخ هنرجو
    function submissionForm(): FormData {
      const form = new FormData();
      form.append("note", "پاسخ تست");
      form.append("files", new Blob([PNG_1X1], { type: "image/png" }), "answer.png");
      return form;
    }
    const submitA = await http(`/api/competitions/${liveId}/submissions`, {
      method: "POST",
      token: studentToken,
      form: submissionForm(),
    });
    check("هنرجو در بازه مجاز پاسخ ارسال می‌کند", submitA.status === 201, submitA);

    const submissionA = await db.competitionSubmission.findFirst({
      where: { competitionId: liveId, studentId: studentA.id },
    });
    check("پاسخ هنرجو در دیتابیس ثبت شد", Boolean(submissionA));

    // ==========================================================
    // پایان دستی توسط مدرس مجاز
    // ==========================================================
    const endRes = await http(`/api/competitions/${liveId}`, {
      method: "PATCH",
      token: teacherToken,
      jsonBody: { action: "end", reason: "پایان دستی تست" },
    });
    check("مدرس مجاز مسابقه را به‌صورت دستی پایان می‌دهد", endRes.status === 200, endRes);
    const liveRow = await db.competition.findUniqueOrThrow({ where: { id: liveId } });
    check(
      "وضعیت و زمان واقعی پایان ثبت شد",
      liveRow.status === "COMPLETED" && liveRow.endedAt !== null && liveRow.endSource === "MANUAL",
      { status: liveRow.status, endedAt: liveRow.endedAt, source: liveRow.endSource }
    );
    const endAudit = await db.competitionAuditLog.count({
      where: { competitionId: liveId, action: "COMPETITION_ENDED_MANUALLY" },
    });
    check("عملیات در Audit Log ثبت شد", endAudit === 1, endAudit);

    const submitAfterEnd = await http(`/api/competitions/${liveId}/submissions`, {
      method: "POST",
      token: studentToken,
      form: submissionForm(),
    });
    check("ارسال پاسخ پس از پایان مسابقه مسدود است", submitAfterEnd.status === 403, submitAfterEnd.status);

    const endedDetail = await http(`/admin/competitions/${liveId}`, { token: adminToken });
    check(
      "پس از پایان، دکمه پایان دستی حذف می‌شود",
      !endedDetail.text.includes("پایان دستی مسابقه")
    );
    const endAgain = await http(`/api/competitions/${liveId}`, {
      method: "PATCH",
      token: teacherToken,
      jsonBody: { action: "end" },
    });
    check("پایان دوباره مسابقه مجاز نیست", endAgain.status === 409, endAgain.status);

    // ویرایش پس از پایان نباید پایان ثبت‌شده را بازنویسی کند
    const editAfterEnd = await http(`/api/competitions/${liveId}`, {
      method: "PUT",
      token: teacherToken,
      form: competitionForm({
        title: `مسابقه ویرایش‌شده ${stamp}`,
        startsAt: liveStart.toISOString(),
        endsAt: liveEnd.toISOString(),
        courseId: course.id,
      }),
    });
    const liveAfterEdit = await db.competition.findUniqueOrThrow({ where: { id: liveId } });
    check(
      "ویرایش پس از پایان، وضعیت و زمان پایان را بازنویسی نمی‌کند",
      editAfterEnd.status === 200 &&
        liveAfterEdit.status === "COMPLETED" &&
        liveAfterEdit.endedAt?.getTime() === liveRow.endedAt?.getTime(),
      { status: editAfterEnd.status, liveStatus: liveAfterEdit.status }
    );

    // ==========================================================
    // ۳) ثبت فوری امتیاز پس از داوری
    // ==========================================================
    async function judge(
      token: string,
      competitionId: number,
      submissionId: number,
      score: number,
      reason = ""
    ) {
      const form = new FormData();
      form.append("submissionId", String(submissionId));
      form.append("score", String(score));
      form.append("feedback", "");
      form.append("reason", reason);
      return http(`/api/competitions/${competitionId}/judgments`, {
        method: "POST",
        token,
        form,
      });
    }

    const firstJudgment = await judge(teacherToken, liveId, submissionA!.id, 82);
    check("داوری پاسخ پس از پایان مسابقه انجام می‌شود", firstJudgment.status === 200, firstJudgment);

    const scoreA = await db.competitionScore.findFirst({
      where: { competitionId: liveId, studentId: studentA.id },
    });
    check(
      "امتیاز مسابقه بلافاصله (بدون Refresh) برای هنرجو ثبت شد",
      Boolean(scoreA && scoreA.score === 82 && scoreA.isActive),
      scoreA
    );

    const progressA = await http("/dashboard/progress", { token: studentToken });
    check(
      "امتیاز در پنل هنرجو فوراً دیده می‌شود",
      progressA.text.includes(faNumberFmt.format(82)),
      "امتیاز ۸۲ در صفحه پیشرفت پیدا نشد"
    );

    const correction = await judge(teacherToken, liveId, submissionA!.id, 70, "اصلاح امتیاز");
    const scoreRowsA = await db.competitionScore.findMany({
      where: { competitionId: liveId, studentId: studentA.id },
    });
    check(
      "اصلاح امتیاز مقدار قبلی را جایگزین می‌کند (بدون ردیف تکراری)",
      correction.status === 200 && scoreRowsA.length === 1 && scoreRowsA[0].score === 70,
      scoreRowsA.map((row) => row.score)
    );
    const progressA2 = await http("/dashboard/progress", { token: studentToken });
    check(
      "امتیاز کل هنرجو پس از اصلاح، مقدار جدید است",
      progressA2.text.includes(faNumberFmt.format(70)) &&
        !progressA2.text.includes(faNumberFmt.format(152)),
      "امتیاز تجمعی اشتباه (۱۵۲ = ۸۲+۷۰) یافت شد یا مقدار جدید پیدا نشد"
    );

    const repeatSame = await judge(teacherToken, liveId, submissionA!.id, 70);
    check("ثبت دوباره همان داوری، امتیاز را تکرار نمی‌کند", repeatSame.status === 409, repeatSame.status);
    const afterRepeat = await db.competitionScore.findFirst({
      where: { competitionId: liveId, studentId: studentA.id },
    });
    check("امتیاز پس از تلاش تکراری بدون تغییر می‌ماند", afterRepeat?.score === 70);

    // هنرجوی دوم
    const studentBToken = await sessionFor(studentB.id);
    const submitB = await http(`/api/competitions/${liveId}/submissions`, {
      method: "POST",
      token: studentBToken,
      form: submissionForm(),
    });
    // مسابقه پایان یافته است؛ پاسخ باید مسدود شود
    check("هنرجوی دوم پس از پایان مسابقه نمی‌تواند پاسخ دهد", submitB.status === 403, submitB.status);

    // پاسخ هنرجوی دوم را پیش از پایان، در مسابقه دیگری ثبت و داوری می‌کنیم
    const live2Create = await http("/api/competitions", {
      method: "POST",
      token: teacherToken,
      form: competitionForm({
        title: `مسابقه چند پاسخ ${stamp}`,
        startsAt: liveStart.toISOString(),
        endsAt: liveEnd.toISOString(),
        courseId: course.id,
      }),
    });
    const live2Id = Number(live2Create.json?.id ?? 0);
    if (live2Id) createdCompetitionIds.push(live2Id);
    const submitLive2A = await http(`/api/competitions/${live2Id}/submissions`, {
      method: "POST",
      token: studentToken,
      form: submissionForm(),
    });
    const submitLive2B = await http(`/api/competitions/${live2Id}/submissions`, {
      method: "POST",
      token: studentBToken,
      form: submissionForm(),
    });
    check(
      "هر دو هنرجو در مسابقه دوم پاسخ می‌دهند",
      submitLive2A.status === 201 && submitLive2B.status === 201,
      { a: submitLive2A.status, b: submitLive2B.status }
    );
    const subA2 = await db.competitionSubmission.findFirst({
      where: { competitionId: live2Id, studentId: studentA.id },
    });
    const subB2 = await db.competitionSubmission.findFirst({
      where: { competitionId: live2Id, studentId: studentB.id },
    });

    // داوری هم‌زمان دو پاسخ
    const [judgeConcurrentA, judgeConcurrentB] = await Promise.all([
      judge(teacherToken, live2Id, subA2!.id, 60),
      judge(teacherToken, live2Id, subB2!.id, 50),
    ]);
    check(
      "داوری هم‌زمان دو هنرجو موفق است",
      judgeConcurrentA.status === 200 && judgeConcurrentB.status === 200,
      { a: judgeConcurrentA.status, b: judgeConcurrentB.status }
    );
    const scoresLive2 = await db.competitionScore.findMany({ where: { competitionId: live2Id } });
    check(
      "برای هر هنرجو فقط یک ردیف امتیاز ساخته می‌شود",
      scoresLive2.length === 2,
      scoresLive2.map((row) => ({ student: row.studentId, score: row.score }))
    );
    const totalA = await db.competitionScore.aggregate({
      where: { studentId: studentA.id, isActive: true },
      _sum: { score: true },
    });
    check("امتیاز کل هنرجو مجموع داوری‌های معتبر است", totalA._sum.score === 130, totalA._sum.score);

    const leaderboardPage = await http("/admin/competitions/leaderboard", { token: adminToken });
    check(
      "لیدربورد مسابقات امتیاز جدید را نشان می‌دهد",
      leaderboardPage.status === 200 &&
        leaderboardPage.text.includes(studentA.fullName) &&
        leaderboardPage.text.includes(faNumberFmt.format(60)),
      leaderboardPage.status
    );

    // ==========================================================
    // ۴) زمان در اعلان‌ها
    // ==========================================================
    const publishNotice = await db.notification.findFirst({
      where: {
        userId: studentA.id,
        dedupeKey: `notif:comp-publish:${scheduleId}:u${studentA.id}`,
      },
    });
    check("اعلان انتشار مسابقه ساخته شد", Boolean(publishNotice));
    check(
      "اعلان زمان‌بندی، زمان شروع و پایان برنامه‌ریزی‌شده را به وقت تهران دارد",
      Boolean(
        publishNotice &&
          publishNotice.body.includes(clockFmt.format(plannedStart)) &&
          publishNotice.body.includes(clockFmt.format(plannedEnd)) &&
          !publishNotice.body.includes(plannedStart.toISOString())
      ),
      publishNotice?.body
    );

    const endNotice = await db.notification.findFirst({
      where: {
        userId: studentA.id,
        dedupeKey: `notif:comp-manual-end:${liveId}:u${studentA.id}`,
      },
    });
    check("اعلان پایان مسابقه ساخته شد", Boolean(endNotice));
    check(
      "اعلان پایان، زمان واقعی پایان را نشان می‌دهد نه زمان برنامه‌ریزی‌شده",
      Boolean(
        endNotice &&
          liveRow.endedAt &&
          endNotice.body.includes(clockFmt.format(liveRow.endedAt)) &&
          !endNotice.body.includes(clockFmt.format(liveEnd))
      ),
      { body: endNotice?.body, actual: liveRow.endedAt && clockFmt.format(liveRow.endedAt), planned: clockFmt.format(liveEnd) }
    );

    // تغییر زمان مسابقه: اعلان باید زمان جدید برنامه‌ریزی‌شده را داشته باشد
    const newPlannedEnd = tehranWallToUtc(futureDay.gy, futureDay.gm, futureDay.gd, 12, 30);
    const reschedule = await http(`/api/competitions/${scheduleId}`, {
      method: "PUT",
      token: teacherToken,
      form: competitionForm({
        title: `مسابقه آینده ${stamp}`,
        startsAt: plannedStart.toISOString(),
        endsAt: newPlannedEnd.toISOString(),
        courseId: course.id,
      }),
    });
    check("تغییر زمان مسابقه پیش از شروع مجاز است", reschedule.status === 200, reschedule);
    const rescheduledRow = await db.competition.findUniqueOrThrow({ where: { id: scheduleId } });
    check(
      "ویرایش فقط زمان پایان، زمان شروع را تغییر نمی‌دهد",
      rescheduledRow.startsAt.getTime() === plannedStart.getTime(),
      rescheduledRow.startsAt.toISOString()
    );

    const scheduleNotice = await db.notification.findFirst({
      where: {
        userId: studentA.id,
        dedupeKey: {
          startsWith: `notif:comp-schedule:${scheduleId}:`,
        },
      },
      orderBy: { id: "desc" },
    });
    check("اعلان تغییر زمان مسابقه ساخته شد", Boolean(scheduleNotice));
    check(
      "اعلان تغییر زمان، زمان جدید پایان را به وقت تهران نشان می‌دهد",
      Boolean(scheduleNotice && scheduleNotice.body.includes(clockFmt.format(newPlannedEnd))),
      scheduleNotice?.body
    );

    // ==========================================================
    // ۱) جای دکمه پایان دستی: در سربرگ صفحه (بدون اسکرول)
    // ==========================================================
    const headerIndex = liveAdminDetail.text.indexOf("پایان دستی مسابقه");
    const manageCardIndex = liveAdminDetail.text.indexOf("لغو مسابقه");
    check(
      "دکمه پایان دستی پیش از کارت عملیات مدیریت (سربرگ) قرار دارد",
      headerIndex >= 0 && manageCardIndex > 0 && headerIndex < manageCardIndex,
      { headerIndex, manageCardIndex }
    );
    const studentLiveDetail = await http(`/dashboard/competitions/${liveId}`, {
      token: studentToken,
    });
    check(
      "هنرجو هیچ دکمه مدیریتی (پایان دستی/لغو) نمی‌بیند",
      !studentLiveDetail.text.includes("پایان دستی مسابقه") &&
        !studentLiveDetail.text.includes("لغو مسابقه")
    );

    // ==========================================================
    // ۳-ب) مسابقه با گیمیفیکیشن خاموش: امتیاز داوری بدون اثر در امتیاز کل
    // ==========================================================
    const offCreate = await http("/api/competitions", {
      method: "POST",
      token: teacherToken,
      form: competitionForm({
        title: `مسابقه بدون گیمیفیکیشن ${stamp}`,
        startsAt: liveStart.toISOString(),
        endsAt: liveEnd.toISOString(),
        courseId: course.id,
        gamification: false,
      }),
    });
    check("ساخت مسابقه با گیمیفیکیشن خاموش موفق است", offCreate.status === 201, offCreate);
    const offId = Number(offCreate.json?.id ?? 0);
    if (offId) createdCompetitionIds.push(offId);

    const offStudentToken = await sessionFor(studentB.id);
    const submitBOff = await http(`/api/competitions/${offId}/submissions`, {
      method: "POST",
      token: offStudentToken,
      form: submissionForm(),
    });
    check("هنرجو در مسابقه بدون گیمیفیکیشن پاسخ می‌دهد", submitBOff.status === 201, submitBOff);
    const submissionB = await db.competitionSubmission.findFirst({
      where: { competitionId: offId, studentId: studentB.id },
    });
    const totalBeforeB = await db.competitionScore.aggregate({
      where: { studentId: studentB.id, isActive: true },
      _sum: { score: true },
    });
    const judgeOff = submissionB ? await judge(teacherToken, offId, submissionB.id, 90) : null;
    check("داوری در مسابقه بدون گیمیفیکیشن ثبت می‌شود", judgeOff?.status === 200, judgeOff);
    const offScore = await db.competitionScore.findFirst({
      where: { competitionId: offId, studentId: studentB.id },
    });
    check(
      "امتیاز مسابقه بدون گیمیفیکیشن با isActive=false ثبت می‌شود",
      Boolean(offScore && offScore.score === 90 && offScore.isActive === false),
      offScore
    );
    const totalAfterB = await db.competitionScore.aggregate({
      where: { studentId: studentB.id, isActive: true },
      _sum: { score: true },
    });
    check(
      "امتیاز مسابقه بدون گیمیفیکیشن به امتیاز کل اضافه نمی‌شود",
      (totalAfterB._sum.score ?? 0) === (totalBeforeB._sum.score ?? 0),
      { before: totalBeforeB._sum.score, after: totalAfterB._sum.score }
    );

    // ==========================================================
    // ۳-ج) خودترمیمی: داوری قدیمی بدون ردیف امتیاز
    // ==========================================================
    const beforeHeal = await db.competitionScore.deleteMany({
      where: { competitionId: liveId, studentId: studentA.id },
    });
    check("شبیه‌سازی داوری بدون ردیف امتیاز (حذف ردیف) انجام شد", beforeHeal.count >= 1);
    const healPage = await http(`/admin/competitions/${liveId}`, { token: adminToken });
    check("صفحه مدیریت ادمین پس از ترمیم باز می‌شود", healPage.status === 200);
    const healed = await db.competitionScore.findFirst({
      where: { competitionId: liveId, studentId: studentA.id },
    });
    check(
      "امتیاز داوری‌های قدیمی هنگام بازدید صفحه مدیریت ترمیم می‌شود",
      Boolean(healed && healed.score === 70),
      healed
    );

    // ==========================================================
    // ۲-ب) پیش‌فرض زمان در فرم ساخت مسابقه (باید در آینده باشد)
    // ==========================================================
    const nowWall = tehranParts(new Date(Date.now() + 3_600_000));
    const roundedStart = tehranWallToUtc(nowWall.gy, nowWall.gm, nowWall.gd, nowWall.hour, 0);
    const expectedDefaultStart =
      roundedStart.getTime() <= Date.now()
        ? new Date(roundedStart.getTime() + 3_600_000)
        : roundedStart;
    const newForm = await http("/admin/competitions/new", { token: adminToken });
    check("فرم ساخت مسابقه در ادمین باز می‌شود", newForm.status === 200);
    check(
      "پیش‌فرض فرم ساخت، شروع ساعت بعدی تهران است (نه ساعت گذشته)",
      newForm.text.includes(expectedDefaultStart.toISOString()) &&
        expectedDefaultStart.getTime() > Date.now(),
      expectedDefaultStart.toISOString()
    );

    // ==========================================================
    // ۴-ب) اعلان پایان مسابقه‌ی خودکار/دستی با زمان واقعی
    // ==========================================================
    await http("/dashboard/competitions", { token: studentToken });
    const autoEndNotice = await db.notification.findFirst({
      where: { userId: studentA.id, dedupeKey: `notif:comp-ended:${liveId}:u${studentA.id}` },
    });
    check("اعلان پایان مسابقه برای هنرجو ایجاد شد", Boolean(autoEndNotice));
    check(
      "اعلان پایان، زمان واقعی پایان را به وقت تهران دارد (نه برنامه‌ریزی‌شده)",
      Boolean(
        autoEndNotice &&
          liveRow.endedAt &&
          autoEndNotice.body.includes(clockFmt.format(liveRow.endedAt)) &&
          !autoEndNotice.body.includes(liveEnd.toISOString())
      ),
      autoEndNotice?.body
    );

    // حفظ داده‌ها
    const versions = await db.competitionSubmissionVersion.count({
      where: { submission: { competitionId: liveId } },
    });
    const judgmentsLive = await db.competitionJudgment.count({ where: { competitionId: liveId } });
    check(
      "پاسخ‌ها و سابقه داوری پس از پایان و اصلاح امتیاز حفظ شده‌اند",
      versions >= 1 && judgmentsLive >= 2,
      { versions, judgmentsLive }
    );

    console.log("");
    console.log(`تاریخ امروز تهران: ${today.gy}-${today.gm}-${today.gd}`);
  } finally {
    // ---------- پاک‌سازی ----------
    if (createdCompetitionIds.length > 0) {
      await db.competition.deleteMany({ where: { id: { in: createdCompetitionIds } } }).catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
      await db.monthlyLeaderboard.deleteMany({ where: { studentId: { in: createdUserIds } } }).catch(() => undefined);
      await db.studentBadge.deleteMany({ where: { studentId: { in: createdUserIds } } }).catch(() => undefined);
      await db.notification.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => undefined);
      await db.authSession.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => undefined);
    }
    if (courseId) {
      await db.courseEnrollment.deleteMany({ where: { courseId } }).catch(() => undefined);
      await db.teacherCourse.deleteMany({ where: { courseId } }).catch(() => undefined);
      await db.course.delete({ where: { id: courseId } }).catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => undefined);
    }
    await db.$disconnect().catch(() => undefined);
  }

  console.log("");
  console.log(`نتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.log("موارد ناموفق:");
    for (const item of failures) console.log(` - ${item}`);
    process.exitCode = 1;
  }
}

void main();
