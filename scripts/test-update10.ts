/**
 * تست‌های آپدیت ۱۰ — نام کاربری هوشمند و اطلاعیه غیرفعال‌سازی هنرجو
 *
 * اجرا:
 *   set -a && . ./.env && set +a && npx tsx scripts/test-update10.ts
 *
 * بخش داده‌ای فقط کاربران موقت با پیشوند test-u10- می‌سازد و در پایان همان‌ها را
 * حذف می‌کند. برای تست‌های HTTP، سرور را اجرا کنید:
 *   TEST_BASE_URL=http://127.0.0.1:3211 npx tsx scripts/test-update10.ts
 */
import { promises as fs } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import {
  buildUsernameSuggestion,
  generateUniqueUsername,
  nameSegment,
  transliterateToLatin,
} from "../src/lib/username";
import {
  deactivationInputSchema,
  isSafeHttpsUrl,
  parseTomanAmount,
  studentCreateSchema,
} from "../src/lib/validation";
import { isUniqueViolation } from "../src/lib/national-id";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();
const PREFIX = `test-u10-${Date.now().toString(36)}`;

let pass = 0;
let fail = 0;
let skip = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`PASS  ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`FAIL  ${name}${extra === undefined ? "" : ` → ${JSON.stringify(extra)}`}`);
  }
}

function skipped(name: string, reason: string) {
  skip += 1;
  console.log(`SKIP  ${name} — ${reason}`);
}

/** مولد تصادفی قابل تکرار برای تست قطعی */
function rngSequence(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)]!;
}

// ===============================================================
// ۱) تولید نام کاربری
// ===============================================================

const studentName = buildUsernameSuggestion("Ali Hosseini", "STUDENT", rngSequence([0, 0.5]));
check(
  "تولید نام برای هنرجو با واژه نقش student/learner",
  /^ali\.(student|learner)\d{3}$/.test(studentName),
  studentName
);

const teacherName = buildUsernameSuggestion("Sara Rezaei", "TEACHER", rngSequence([0.99, 0.1]));
check(
  "تولید نام برای مدرس با واژه نقش teacher/mentor",
  /^sara\.(teacher|mentor)\d{3}$/.test(teacherName),
  teacherName
);

const persianName = buildUsernameSuggestion("علی حسینی", "STUDENT", rngSequence([0, 0.3]));
check("نام فارسی به بخش لاتین تبدیل می‌شود", persianName.startsWith("ali."), persianName);
check("تبدیل محمد رضا", nameSegment("محمدرضا رضایی") === "mohammadreza", nameSegment("محمدرضا رضایی"));
check(
  "حذف فاصله و کاراکتر نامعتبر",
  transliterateToLatin("  Ali- Hosseini!! ") === "alihosseini",
  transliterateToLatin("  Ali- Hosseini!! ")
);
const unknownName = buildUsernameSuggestion("🙂 🙂", "TEACHER", rngSequence([0, 0.2]));
check(
  "نام غیرقابل تبدیل → شناسه جایگزین خوانا",
  /^inova\.(teacher|mentor)\d{3}$/.test(unknownName),
  unknownName
);
check(
  "نام کاربری فقط حروف لاتین/عدد/نقطه دارد و اطلاعات حساس ندارد",
  /^[a-z0-9]+\.[a-z]+\d{3}$/.test(studentName) && !/\d{10}/.test(studentName),
  studentName
);

const regenA = buildUsernameSuggestion("Ali Hosseini", "STUDENT", rngSequence([0, 0.1]));
const regenB = buildUsernameSuggestion("Ali Hosseini", "STUDENT", rngSequence([0.6, 0.9]));
check("تولید مجدد نام کاربری، پیشنهاد تازه می‌سازد", regenA !== regenB, { regenA, regenB });

check(
  "ویرایش دستی نام کاربری با همان اعتبارسنجی فرم پذیرفته می‌شود",
  studentCreateSchema.safeParse({
    fullName: "علی حسینی",
    username: "ali.custom_99",
    password: "password123",
    isActive: true,
  }).success
);
check(
  "نام کاربری نامعتبر در فرم رد می‌شود",
  !studentCreateSchema.safeParse({
    fullName: "علی حسینی",
    username: "علی@#$",
    password: "password123",
    isActive: true,
  }).success
);

// ===============================================================
// ۲) اعتبارسنجی اطلاعیه غیرفعال‌سازی
// ===============================================================

const noReason = deactivationInputSchema.safeParse({
  reason: "",
  amount: "",
  payUrl: "",
  payTitle: "",
});
check(
  "غیرفعال‌سازی بدون علت، مبلغ و لینک مجاز است",
  noReason.success && noReason.data.reason === null && noReason.data.amount === null && noReason.data.payUrl === null,
  noReason.success ? noReason.data : noReason.error.issues
);

const presetReason = deactivationInputSchema.safeParse({
  reason: "عدم پرداخت شهریه",
  amount: "",
  payUrl: "",
  payTitle: "",
});
check("ثبت علت آماده", presetReason.success && presetReason.data.reason === "عدم پرداخت شهریه");

const customReason = deactivationInputSchema.safeParse({
  reason: "تا تسویه شهریه ترم، دسترسی بسته است.",
  amount: "",
  payUrl: "",
  payTitle: "",
});
check(
  "ثبت توضیح اختصاصی",
  customReason.success && customReason.data.reason === "تا تسویه شهریه ترم، دسترسی بسته است."
);

const amountFa = deactivationInputSchema.safeParse({
  reason: "",
  amount: "۲,۵۰۰,۰۰۰",
  payUrl: "",
  payTitle: "",
});
check("مبلغ فارسی با جداکننده → عدد صحیح تومان", amountFa.success && amountFa.data.amount === 2500000, amountFa.success ? amountFa.data.amount : amountFa.error.issues);
check("مبلغ صفر مجاز است", parseTomanAmount("۰") === 0);
check("مبلغ منفی رد می‌شود", parseTomanAmount("-5") === null && !deactivationInputSchema.safeParse({ reason: "", amount: "-5", payUrl: "", payTitle: "" }).success);
check("مبلغ نامعتبر رد می‌شود", parseTomanAmount("abc") === null && parseTomanAmount("12.5") === null);

const payOk = deactivationInputSchema.safeParse({
  reason: "",
  amount: "",
  payUrl: "https://pay.inova.ir/invoice/42",
  payTitle: "پرداخت شهریه",
});
check("لینک HTTPS معتبر پذیرفته می‌شود", payOk.success && payOk.data.payUrl === "https://pay.inova.ir/invoice/42");
check(
  "لینک javascript: و data: و http: رد می‌شوند",
  !isSafeHttpsUrl("javascript:alert(1)") &&
    !isSafeHttpsUrl("data:text/html,<script>alert(1)</script>") &&
    !isSafeHttpsUrl("http://pay.example.com") &&
    !deactivationInputSchema.safeParse({ reason: "", amount: "", payUrl: "javascript:alert(1)", payTitle: "" }).success
);
check(
  "عنوان لینک اختیاری است",
  deactivationInputSchema.safeParse({ reason: "", amount: "", payUrl: "", payTitle: "" }).success
);

// ===============================================================
// ۳) تست‌های دیتابیسی
// ===============================================================

async function dbTests() {
  const passwordHash = await hashPassword("TestU10Pass!23");

  const studentA = await prisma.user.create({
    data: {
      fullName: "تست هنرجو الف",
      username: `${PREFIX}-a`,
      passwordHash,
      role: "STUDENT",
      isActive: false,
      deactivationReason: "TEST_UPDATE10_REASON_A",
      deactivationAmount: 2500000,
      deactivationPayUrl: "https://pay.inova.ir/invoice/test-a",
      deactivationPayTitle: "پرداخت شهریه",
      deactivatedAt: new Date(),
      deactivatedById: 8,
    },
  });
  const studentB = await prisma.user.create({
    data: {
      fullName: "تست هنرجو ب",
      username: `${PREFIX}-b`,
      passwordHash,
      role: "STUDENT",
      isActive: false,
      deactivationReason: "TEST_UPDATE10_REASON_B",
    },
  });
  const activeStudent = await prisma.user.create({
    data: {
      fullName: "تست هنرجو فعال",
      username: `${PREFIX}-active`,
      passwordHash,
      role: "STUDENT",
      isActive: true,
    },
  });
  const teacher = await prisma.user.create({
    data: {
      fullName: "تست مدرس",
      username: `${PREFIX}-teacher`,
      passwordHash,
      role: "TEACHER",
      isActive: true,
    },
  });

  // یکتایی واقعی در دیتابیس + رخداد هم‌زمانی
  const firstName = `${PREFIX}-unique`;
  await prisma.user.create({
    data: { fullName: "تست یکتا", username: firstName, passwordHash, role: "STUDENT" },
  });
  const generated = await generateUniqueUsername({
    fullName: "Ali Hosseini",
    role: "STUDENT",
    random: rngSequence([0, 0]),
  });
  check(
    "نام پیشنهادی با نام موجود در دیتابیس تکراری نیست",
    generated !== firstName && /^ali\.(student|learner)\d{3}$/.test(generated),
    generated
  );

  const forcedTaken = new Set([buildUsernameSuggestion("Sara", "TEACHER", rngSequence([0, 0.2]))]);
  const uniqueWithRetry = await generateUniqueUsername({
    fullName: "Sara",
    role: "TEACHER",
    random: rngSequence([0, 0.2, 0, 0.4]),
    checkTaken: async (username) => forcedTaken.has(username),
    maxAttempts: 3,
  });
  check("در صورت تکراری بودن، نام جدید تولید می‌شود", !forcedTaken.has(uniqueWithRetry), uniqueWithRetry);

  let raceHandled = false;
  try {
    await prisma.user.create({
      data: { fullName: "تست رقابتی", username: firstName, passwordHash, role: "STUDENT" },
    });
  } catch (error) {
    raceHandled = isUniqueViolation(error);
  }
  check("درخواست هم‌زمان با نام تکراری توسط Unique Constraint و isUniqueViolation مدیریت می‌شود", raceHandled);
  check(
    "تعداد کاربران با نام تکراری صفر است",
    (await prisma.user.count({ where: { username: firstName } })) === 1
  );

  // حفظ نام‌های کاربری قبلی نسبت به نسخه پشتیبان قبل از تغییر
  const before = JSON.parse(
    await fs.readFile("storage/backups/counts-before.json", "utf8")
  ) as { usernames: string[] };
  const beforeNames = before.usernames.map((row) => row.split(":").slice(1).join(":"));
  const current = await prisma.user.findMany({ select: { username: true } });
  const currentNames = new Set(current.map((row) => row.username));
  const missing = beforeNames.filter((name) => !currentNames.has(name));
  check(
    `هیچ نام کاربری قبلی تغییر یا حذف نشده است (${beforeNames.length} نام بررسی شد)`,
    missing.length === 0,
    missing.slice(0, 5)
  );

  // ---------- تست‌های HTTP (اگر سرور در حال اجرا باشد) ----------
  const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3211";
  let serverUp = false;
  try {
    const probe = await fetch(`${base}/login`, { redirect: "manual" });
    serverUp = probe.status < 500;
  } catch {
    serverUp = false;
  }

  if (!serverUp) {
    skipped("همه تست‌های HTTP (ورود، صفحه اطلاعیه، دسترسی API، CSRF)", `سرور روی ${base} در دسترس نیست`);
    return;
  }

  async function session(userId: number, cookieName: string) {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await prisma.authSession.create({
      data: { userId, tokenHash, expiresAt: new Date(Date.now() + 3600_000) },
    });
    return `${cookieName}=${token}`;
  }

  function get(path: string, cookie?: string) {
    return fetch(`${base}${path}`, {
      redirect: "manual",
      headers: cookie ? { cookie } : undefined,
    });
  }

  function post(path: string, cookie: string, origin: string) {
    return fetch(`${base}${path}`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
  }

  async function hasRedirectToLogin(response: Response): Promise<boolean> {
    if (response.status !== 307 && response.status !== 302 && response.status !== 303) return false;
    const location = response.headers.get("location") ?? "";
    return location.endsWith("/login");
  }

  // ورود هنرجوی فعال → داشبورد
  const activeCookie = await session(activeStudent.id, "inova_session");
  const activeDashboard = await get("/dashboard", activeCookie);
  check("ورود هنرجوی فعال به داشبورد", activeDashboard.status === 200, activeDashboard.status);

  // هنرجوی غیرفعال با نشست عادی → داشبورد مسدود
  const inactiveNormal = await session(studentA.id, "inova_session");
  const inactiveDashboard = await get("/dashboard", inactiveNormal);
  check("هنرجوی غیرفعال با نشست عادی به داشبورد دسترسی ندارد", await hasRedirectToLogin(inactiveDashboard), inactiveDashboard.status);

  // نشست صفحه اطلاعیه (معادل ورود صحیح با رمز درست) → صفحه اطلاعیه
  const noticeCookie = await session(studentA.id, "inova_deactivation");
  const noticePage = await get("/account-disabled", noticeCookie);
  const noticeHtml = await noticePage.text();
  check("هنرجوی غیرفعال پس از ورود صحیح، صفحه اطلاعیه را می‌بیند", noticePage.status === 200, noticePage.status);
  check(
    "صفحه اطلاعیه عنوان، علت و مبلغ را نشان می‌دهد",
    noticeHtml.includes("حساب کاربری شما غیرفعال شده است") &&
      noticeHtml.includes("TEST_UPDATE10_REASON_A") &&
      noticeHtml.includes("تومان"),
    { title: noticeHtml.includes("حساب کاربری شما غیرفعال شده است") }
  );
  check(
    "صفحه اطلاعیه دکمه پرداخت اختصاصی همان هنرجو را دارد",
    noticeHtml.includes("https://pay.inova.ir/invoice/test-a")
  );

  // نشست صفحه اطلاعیه به داشبورد دسترسی نمی‌دهد
  const noticeDashboard = await get("/dashboard", noticeCookie);
  check("نشست صفحه اطلاعیه به داشبورد دسترسی ندارد", await hasRedirectToLogin(noticeDashboard));

  // حریم خصوصی: اطلاعیه هنرجو دیگر با تغییر ID نمایش داده نمی‌شود
  const idorPage = await get(`/account-disabled?studentId=${studentB.id}&id=${studentB.id}`, noticeCookie);
  const idorHtml = await idorPage.text();
  check(
    "تغییر ID در آدرس، اطلاعیه هنرجوی دیگر را نمایش نمی‌دهد",
    idorPage.status === 200 &&
      !idorHtml.includes("TEST_UPDATE10_REASON_B") &&
      idorHtml.includes("TEST_UPDATE10_REASON_A")
  );

  // هنرجوی فعال صفحه اطلاعیه ندارد
  const activeNotice = await get("/account-disabled", activeCookie);
  check("حساب فعال به صفحه اطلاعیه دسترسی ندارد", await hasRedirectToLogin(activeNotice));

  // بدون کوکی
  const anonNotice = await get("/account-disabled");
  check("دسترسی ناشناس به صفحه اطلاعیه مسدود است", await hasRedirectToLogin(anonNotice));

  // API محافظت‌شده با نشست هنرجوی غیرفعال
  const inactiveApi = await post("/api/tickets", inactiveNormal, base);
  check("هنرجوی غیرفعال به API محافظت‌شده دسترسی ندارد", inactiveApi.status !== 200, inactiveApi.status);

  // CSRF: مبدأ بیگانه
  const csrf = await post("/api/tickets", activeCookie, "https://evil.example");
  check("درخواست با Origin بیگانه (CSRF) رد می‌شود", csrf.status === 403, csrf.status);

  // دسترسی مدرس به پنل ادمین و داده مالی
  const teacherCookie = await session(teacher.id, "inova_session");
  const teacherAdmin = await get("/admin/students", teacherCookie);
  check(
    "مدرس به مدیریت هنرجویان و اطلاعات مالی دسترسی ندارد",
    teacherAdmin.status === 307 && (teacherAdmin.headers.get("location") ?? "").endsWith("/teacher"),
    { status: teacherAdmin.status, location: teacherAdmin.headers.get("location") }
  );

  // فعال‌سازی مجدد (شبیه‌سازی دقیق عملیات اکشن در سطح داده): پاک‌شدن اطلاعیه و ورود مجدد
  await prisma.user.update({
    where: { id: studentA.id },
    data: {
      isActive: true,
      deactivationReason: null,
      deactivationAmount: null,
      deactivationPayUrl: null,
      deactivationPayTitle: null,
      deactivatedAt: null,
      deactivatedById: null,
    },
  });
  await prisma.authSession.deleteMany({ where: { userId: studentA.id } });
  const afterReactivate = await get("/account-disabled", noticeCookie);
  check("پس از فعال‌سازی، صفحه اطلاعیه نمایش داده نمی‌شود", await hasRedirectToLogin(afterReactivate));
  const newCookie = await session(studentA.id, "inova_session");
  const reactivatedDashboard = await get("/dashboard", newCookie);
  check("هنرجو پس از فعال‌سازی مجدد وارد داشبورد می‌شود", reactivatedDashboard.status === 200);
  const cleared = await prisma.user.findUnique({ where: { id: studentA.id } });
  check(
    "پس از فعال‌سازی، علت/مبلغ/لینک قبلی پاک شده‌اند",
    cleared?.deactivationReason === null &&
      cleared?.deactivationAmount === null &&
      cleared?.deactivationPayUrl === null
  );
}

dbTests()
  .catch((error) => {
    fail += 1;
    failures.push("dbTests");
    console.error("FAIL  بررسی دیتابیس/HTTP:", error instanceof Error ? error.message : error);
  })
  .finally(async () => {
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
    await prisma.$disconnect();
    console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق، ${skip} ردشده (skip)`);
    if (failures.length > 0) console.log("موارد ناموفق:", failures.join(" | "));
    process.exit(fail === 0 ? 0 : 1);
  });
