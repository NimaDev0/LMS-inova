/**
 * تست واقعی: شروع زمان‌بندی‌شده مسابقه + صفحه‌بندی سرورساید ۱۰تایی
 *
 *   npm run build && npx next start -p 3210 -H 127.0.0.1
 *   TEST_BASE_URL=http://127.0.0.1:3210 npx tsx scripts/test-competitions-pagination.ts
 *
 * روی سرور و دیتابیس واقعی اجرا می‌شود، داده موقت می‌سازد و در پایان همه را حذف می‌کند.
 *
 * پوشش:
 *   ۱) هر صفحه دقیقاً ۱۰ مسابقه، ترتیب پایدار، شمارش کل و صفحه فعلی
 *   ۲) حفظ محدوده دسترسی نقش‌ها (مدرس فقط مسابقات خودش)
 *   ۳) حفظ فیلترها در جابه‌جایی صفحه + بازگشت به صفحه معتبر
 *   ۴) شروع مسابقه در زمان تعیین‌شده: قفل پیش از شروع، بازشدن ارسال در لحظه شروع،
 *      گذار وضعیت ذخیره‌شده SCHEDULED→ACTIVE، سابقه و اعلان شروع، پایداری پس از Refresh
 */
import { createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3210";
const db = new PrismaClient();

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

const fa = (value: number) => new Intl.NumberFormat("fa-IR").format(value);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64"
);

interface HttpResult {
  status: number;
  text: string;
  json: Record<string, unknown> | null;
}

async function http(
  path: string,
  init: { method?: string; token?: string; form?: FormData; jsonBody?: unknown } = {}
): Promise<HttpResult> {
  const headers: Record<string, string> = { origin: BASE };
  if (init.token) headers.cookie = `inova_session=${init.token}`;
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.jsonBody !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.jsonBody);
  }
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers,
    body,
    redirect: "manual",
  });
  const raw = await res.text();
  // React بین عبارت‌های JSX کامنت مرزی می‌گذارد؛ برای مقایسه متنِ دیده‌شده حذف می‌شود
  const text = raw.replace(/<!--[\s\S]*?-->/g, "");
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    json = null;
  }
  return { status: res.status, text, json };
}

async function waitForServer(): Promise<boolean> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const res = await fetch(`${BASE}/login`, { redirect: "manual" });
      if (res.status > 0) return true;
    } catch {
      // سرور هنوز بالا نیامده است
    }
    await sleep(500);
  }
  return false;
}

async function main() {
  const serverReady = await waitForServer();
  check("سرور در حال اجرا و پاسخ‌ده است", serverReady, BASE);
  if (!serverReady) return;

  const stamp = Date.now().toString(36);
  const createdUserIds: number[] = [];
  const createdCompetitionIds: number[] = [];
  const fixtureMarkers: string[] = [];
  let courseId: number | null = null;

  try {
    const admin = await db.user.create({
      data: { fullName: `ادمین پیج ${stamp}`, username: `pg-admin-${stamp}`, passwordHash: "x", role: "ADMIN" },
    });
    const teacher = await db.user.create({
      data: { fullName: `مدرس پیج ${stamp}`, username: `pg-teacher-${stamp}`, passwordHash: "x", role: "TEACHER" },
    });
    const student = await db.user.create({
      data: { fullName: `هنرجوی پیج ${stamp}`, username: `pg-student-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    createdUserIds.push(admin.id, teacher.id, student.id);

    async function sessionFor(userId: number): Promise<string> {
      const token = randomBytes(32).toString("base64url");
      await db.authSession.create({
        data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600_000) },
      });
      return token;
    }
    const adminToken = await sessionFor(admin.id);
    const teacherToken = await sessionFor(teacher.id);
    const studentToken = await sessionFor(student.id);

    const course = await db.course.create({ data: { title: `دوره پیج ${stamp}` } });
    courseId = course.id;

    // ---------- ۲۳ مسابقه نمونه (برگزارکننده: مدرس) ----------
    const now = Date.now();
    const fixtures = Array.from({ length: 23 }, (_, index) => {
      const marker = `فیکسچر-${stamp}-${String(index + 1).padStart(2, "0")}`;
      fixtureMarkers.push(marker);
      return {
        title: `مسابقه ${marker}`,
        description: "تست صفحه‌بندی",
        rules: "",
        organizerId: teacher.id,
        organizerName: teacher.fullName,
        organizerRole: "TEACHER",
        audienceType: "GLOBAL",
        // فاصله بیش از ۲۴ ساعت تا شروع تا اعلان «شروع نزدیک» برای کاربران واقعی ساخته نشود
        startsAt: new Date(now + (25 + index) * 3600_000),
        endsAt: new Date(now + (25 + index) * 3600_000 + 2 * 3600_000),
        status: "SCHEDULED",
        isActive: true,
        createdById: teacher.id,
      };
    });
    const createdFixtures = await db.competition.createManyAndReturn({ data: fixtures });
    createdCompetitionIds.push(...createdFixtures.map((row) => row.id));

    // ---------- مسابقه زمان‌بندی‌شده که باید شروع شود (ساخت با API) ----------
    const timingTitle = `مسابقه شروع-${stamp}`;
    const startsAt = new Date(Date.now() + 14_000);
    const endsAt = new Date(Date.now() + 2 * 3600_000);
    const createForm = new FormData();
    createForm.append("title", timingTitle);
    createForm.append("description", "تست شروع زمان‌بندی‌شده");
    createForm.append("rules", "");
    createForm.append("audienceType", "SELECTED");
    createForm.append("studentIds", String(student.id));
    createForm.append("startsAt", startsAt.toISOString());
    createForm.append("endsAt", endsAt.toISOString());
    createForm.append("maxFileSizeMb", "2");
    createForm.append("maxScore", "100");
    createForm.append("allowedExtensions", "png");
    createForm.append("isActive", "on");

    const created = await http("/api/competitions", {
      method: "POST",
      token: adminToken,
      form: createForm,
    });
    check("ساخت مسابقه از فرم/API موفق است", created.status === 201, created);
    const timingId = Number(created.json?.id ?? 0);
    if (!timingId) return;
    createdCompetitionIds.push(timingId);

    const timingRow = await db.competition.findUniqueOrThrow({ where: { id: timingId } });
    check(
      "زمان شروع ذخیره‌شده همان لحظه انتخاب‌شده است (بدون جابه‌جایی منطقه زمانی)",
      timingRow.startsAt.getTime() === startsAt.getTime(),
      { stored: timingRow.startsAt.toISOString(), expected: startsAt.toISOString() }
    );
    check(
      "پیش از زمان شروع، وضعیت ذخیره‌شده SCHEDULED است",
      timingRow.status === "SCHEDULED",
      timingRow.status
    );

    // ============================================================
    // ۱) صفحه‌بندی سرورساید — ادمین
    // ============================================================
    const totalAdmin = createdCompetitionIds.length; // ۲۳ فیکسچر + ۱ مسابقه شروع
    const expectedPages = Math.ceil(totalAdmin / 10);

    const adminPage1 = await http("/admin/competitions", { token: adminToken });
    check("فهرست ادمین باز می‌شود", adminPage1.status === 200, adminPage1.status);
    check(
      `ادمین: صفحه ۱ از ${fa(expectedPages)} و شمارش کل`,
      adminPage1.text.includes(`صفحه ${fa(1)} از ${fa(expectedPages)}`) &&
        adminPage1.text.includes(`از ${fa(totalAdmin)} مسابقه`),
      { totalAdmin, expectedPages }
    );

    const countOnPage = (html: string, markers: string[]) =>
      markers.filter((marker) => html.includes(marker)).length;
    const allMarkers = () => [...fixtureMarkers, `شروع-${stamp}`];

    const page1Rows = countOnPage(adminPage1.text, allMarkers());
    check("ادمین: صفحه ۱ دقیقاً ۱۰ مسابقه دارد", page1Rows === 10, page1Rows);

    const adminPage2 = await http("/admin/competitions?page=2", { token: adminToken });
    const page2Rows = countOnPage(adminPage2.text, allMarkers());
    check(
      "ادمین: صفحه ۲ دقیقاً ۱۰ مسابقه دارد و صفحه بعدی در دسترس است",
      page2Rows === 10 && adminPage2.text.includes(`صفحه ${fa(2)} از ${fa(expectedPages)}`),
      page2Rows
    );

    const adminPage3 = await http(`/admin/competitions?page=${expectedPages}`, { token: adminToken });
    const page3Rows = countOnPage(adminPage3.text, allMarkers());
    check(
      `ادمین: صفحه آخر ${fa(totalAdmin - 20)} مسابقه باقی‌مانده را نشان می‌دهد`,
      page3Rows === totalAdmin - 20,
      page3Rows
    );

    const seen = new Set<number>();
    for (const [pageIndex, html] of [adminPage1.text, adminPage2.text, adminPage3.text].entries()) {
      const found = allMarkers()
        .map((marker, index) => ({ marker, index }))
        .filter(({ marker }) => html.includes(marker))
        .map(({ index }) => index);
      for (const index of found) {
        if (seen.has(index)) {
          check(`ادمین: مسابقه ${index + 1} در دو صفحه تکرار نشده است`, false, pageIndex + 1);
        }
        seen.add(index);
      }
    }
    check(
      "ادمین: مجموع ردیف‌های سه صفحه برابر کل مسابقات است (بدون تکرار)",
      seen.size === totalAdmin,
      { seen: seen.size, totalAdmin }
    );

    // ترتیب پایدار: درخواست دوباره همان ترتیب صفحه ۱ را می‌دهد
    const adminPage1Again = await http("/admin/competitions", { token: adminToken });
    const firstOrder = allMarkers().filter((marker) => adminPage1.text.includes(marker));
    const againOrder = allMarkers().filter((marker) => adminPage1Again.text.includes(marker));
    check(
      "ترتیب مسابقات در بازخوانی همان صفحه تغییر نمی‌کند",
      firstOrder.length === againOrder.length && firstOrder.every((m, i) => m === againOrder[i])
    );

    // صفحه ناموجود → آخرین صفحه معتبر
    const adminPageOverflow = await http("/admin/competitions?page=99", { token: adminToken });
    check(
      "درخواست صفحه خارج از محدوده، به آخرین صفحه معتبر بازمی‌گردد",
      adminPageOverflow.text.includes(`صفحه ${fa(expectedPages)} از ${fa(expectedPages)}`) &&
        countOnPage(adminPageOverflow.text, allMarkers()) === totalAdmin - 20
    );

    const adminPageInvalid = await http("/admin/competitions?page=abc", { token: adminToken });
    const adminPageZero = await http("/admin/competitions?page=0", { token: adminToken });
    const adminPageNegative = await http("/admin/competitions?page=-3", { token: adminToken });
    check(
      "شماره صفحه نامعتبر (متن/صفر/منفی) صفحه ۱ را نشان می‌دهد",
      [adminPageInvalid, adminPageZero, adminPageNegative].every(
        (result) => result.text.includes(`صفحه ${fa(1)} از`) && countOnPage(result.text, allMarkers()) === 10
      )
    );

    // ---------- حفظ فیلتر در جابه‌جایی صفحه ----------
    const filtered = await http("/admin/competitions?status=SCHEDULED", { token: adminToken });
    check(
      "فیلتر وضعیت در شمارش کل اعمال می‌شود",
      filtered.text.includes(`از ${fa(totalAdmin)} مسابقه`),
      totalAdmin
    );
    check(
      "لینک صفحه ۲ فیلتر وضعیت را حفظ می‌کند",
      filtered.text.includes("status=SCHEDULED") && filtered.text.includes("page=2")
    );
    const filteredPage2 = await http("/admin/competitions?status=SCHEDULED&page=2", {
      token: adminToken,
    });
    check(
      "صفحه ۲ با فیلتر همان فیلتر را نگه می‌دارد و ۱۰ ردیف دارد",
      filteredPage2.text.includes(`صفحه ${fa(2)} از ${fa(expectedPages)}`) &&
        countOnPage(filteredPage2.text, allMarkers()) === 10,
      { rows: countOnPage(filteredPage2.text, allMarkers()) }
    );

    // ---------- محدوده دسترسی نقش‌ها ----------
    const teacherPage1 = await http("/teacher/competitions", { token: teacherToken });
    const teacherTotal = totalAdmin - 1; // مسابقه شروع با ادمین ساخته شده است
    check(
      "مدرس فقط مسابقات خودش را می‌شمارد (مسابقه ادمین در شمارش نیست)",
      teacherPage1.text.includes(`از ${fa(teacherTotal)} مسابقه`) &&
        !teacherPage1.text.includes(timingTitle),
      { teacherTotal }
    );
    check(
      "مدرس: صفحه ۱ دقیقاً ۱۰ مسابقه دارد",
      countOnPage(teacherPage1.text, allMarkers()) === 10
    );
    const teacherPage3 = await http(`/teacher/competitions?page=${expectedPages}`, {
      token: teacherToken,
    });
    check(
      "مدرس: صفحه آخر بقیه مسابقات خودش را نشان می‌دهد",
      countOnPage(teacherPage3.text, allMarkers()) === teacherTotal - 20,
      countOnPage(teacherPage3.text, allMarkers())
    );

    const studentPage1 = await http("/dashboard/competitions", { token: studentToken });
    check(
      "هنرجو: شمارش کل مسابقات مجاز و صفحه‌بندی ۱۰تایی نمایش داده می‌شود",
      studentPage1.text.includes(`از ${fa(totalAdmin)} مسابقه`) &&
        studentPage1.text.includes(`صفحه ${fa(1)} از ${fa(expectedPages)}`) &&
        countOnPage(studentPage1.text, allMarkers()) === 10,
      { rows: countOnPage(studentPage1.text, allMarkers()) }
    );
    const studentPage2 = await http("/dashboard/competitions?page=2", { token: studentToken });
    check(
      "هنرجو: صفحه ۲ دقیقاً ۱۰ مسابقه دارد",
      countOnPage(studentPage2.text, allMarkers()) === 10
    );

    // ============================================================
    // ۲) پیش از شروع: قفل ارسال
    // ============================================================
    const beforeForm = new FormData();
    beforeForm.append("note", "تلاش پیش از شروع");
    beforeForm.append("files", new Blob([PNG_1X1], { type: "image/png" }), "answer.png");
    const beforeSubmit = await http(`/api/competitions/${timingId}/submissions`, {
      method: "POST",
      token: studentToken,
      form: beforeForm,
    });
    check(
      "پیش از زمان شروع، ارسال پاسخ با 403 رد می‌شود",
      beforeSubmit.status === 403,
      beforeSubmit
    );

    const studentDetailBefore = await http(`/dashboard/competitions/${timingId}`, {
      token: studentToken,
    });
    check(
      "صفحه هنرجو پیش از شروع، مسابقه را زمان‌بندی‌شده نشان می‌دهد",
      studentDetailBefore.text.includes("زمان‌بندی‌شده") &&
        !studentDetailBefore.text.includes("در حال برگزاری")
    );

    // ============================================================
    // ۳) در لحظه شروع: بازشدن ارسال و گذار وضعیت
    // ============================================================
    const waitMs = startsAt.getTime() - Date.now() + 1500;
    if (waitMs > 0) await sleep(waitMs);

    const afterForm = new FormData();
    afterForm.append("note", "پاسخ پس از شروع");
    afterForm.append("files", new Blob([PNG_1X1], { type: "image/png" }), "answer.png");
    const afterSubmit = await http(`/api/competitions/${timingId}/submissions`, {
      method: "POST",
      token: studentToken,
      form: afterForm,
    });
    check(
      "در لحظه زمان شروع، ارسال پاسخ پذیرفته می‌شود",
      afterSubmit.status === 201,
      afterSubmit
    );

    const studentDetailAfter = await http(`/dashboard/competitions/${timingId}`, {
      token: studentToken,
    });
    check(
      "بدون Refresh دستی، صفحه هنرجو مسابقه را «در حال برگزاری» نشان می‌دهد",
      studentDetailAfter.text.includes("در حال برگزاری"),
      studentDetailAfter.status
    );

    // زمان‌سنج سرور: وضعیت ذخیره‌شده باید ACTIVE شود (حداکثر یک دوره پیمایش)
    let storedStatus = "";
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await http("/admin/competitions", { token: adminToken });
      const row = await db.competition.findUniqueOrThrow({
        where: { id: timingId },
        select: { status: true },
      });
      storedStatus = row.status;
      if (storedStatus === "ACTIVE") break;
      await sleep(3000);
    }
    check(
      "وضعیت ذخیره‌شده در دیتابیس در زمان شروع به ACTIVE تغییر می‌کند",
      storedStatus === "ACTIVE",
      storedStatus
    );

    const startAudits = await db.competitionAuditLog.count({
      where: { competitionId: timingId, action: "COMPETITION_STARTED" },
    });
    check("سابقه شروع مسابقه فقط یک‌بار ثبت می‌شود", startAudits === 1, startAudits);

    const startedNotifications = await db.notification.count({
      where: { userId: student.id, dedupeKey: `notif:comp-started:${timingId}:u${student.id}` },
    });
    check("اعلان شروع مسابقه برای هنرجوی مجاز ثبت می‌شود", startedNotifications === 1);

    // پایداری در بازخوانی: وضعیت تثبیت‌شده تغییر نمی‌کند و سابقه تکرار نمی‌شود
    await http(`/dashboard/competitions/${timingId}`, { token: studentToken });
    await http("/admin/competitions", { token: adminToken });
    const reread = await db.competition.findUniqueOrThrow({ where: { id: timingId } });
    const startAuditsAgain = await db.competitionAuditLog.count({
      where: { competitionId: timingId, action: "COMPETITION_STARTED" },
    });
    check(
      "Refresh/بازخوانی، وضعیت شروع را تغییر نمی‌دهد و سابقه را تکرار نمی‌کند",
      reread.status === "ACTIVE" && startAuditsAgain === 1,
      { status: reread.status, startAuditsAgain }
    );

    // فیلتر «در حال برگزاری» مسابقه را نشان می‌دهد و فیلتر «زمان‌بندی‌شده» نه
    const activeFilter = await http("/admin/competitions?status=ACTIVE", { token: adminToken });
    const scheduledFilter = await http("/admin/competitions?status=SCHEDULED", { token: adminToken });
    check(
      "فیلتر «در حال برگزاری» مسابقه شروع‌شده را نشان می‌دهد",
      activeFilter.text.includes(timingTitle)
    );
    check(
      "فیلتر «زمان‌بندی‌شده» مسابقه شروع‌شده را نشان نمی‌دهد",
      !scheduledFilter.text.includes(timingTitle)
    );
  } finally {
    if (createdCompetitionIds.length > 0) {
      await db.competitionAuditLog.deleteMany({
        where: { competitionId: { in: createdCompetitionIds } },
      });
      await db.competition.deleteMany({ where: { id: { in: createdCompetitionIds } } });
    }
    if (createdUserIds.length > 0) {
      await db.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.authSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (courseId) await db.course.deleteMany({ where: { id: courseId } });
  }

  console.log(`\n${pass} پاس / ${fail} خطا`);
  if (failures.length > 0) {
    console.log("موارد خطادار:", failures.join(" | "));
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error("TEST_FAILED", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
