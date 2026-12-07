/**
 * Update 16 — تست امنیتی سرتاسری مسیرهای کارنامه (روی سرور آزمایشی ایزوله)
 *
 * اجرا:
 *   BASE_URL=http://127.0.0.1:3100 DATABASE_URL="file:<absolute>/storage/bench/update16/work.db" \
 *     npx tsx scripts/update16-security.mjs
 *
 * نشست‌ها با درج مستقیم ردیف AuthSession (هش SHA-256) ساخته می‌شوند؛ هیچ رمزی
 * لازم نیست و همه بررسی‌ها سمت سرور انجام می‌شود.
 */
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";

const url = process.env.DATABASE_URL ?? "";
if (!/storage[\\/]bench[\\/]update16[\\/]/.test(url)) {
  console.error("REFUSED: DATABASE_URL must point inside storage/bench/update16 — got:", url);
  process.exit(1);
}
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";

const db = new PrismaClient();
let pass = 0;
let fail = 0;
const failures = [];

function check(name, condition, extra) {
  if (condition) {
    pass += 1;
    console.log(`  ✓ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.error(`  ✗ ${name}`, extra === undefined ? "" : JSON.stringify(extra));
  }
}

async function createSession(userId) {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await db.authSession.create({
    data: { userId, tokenHash, expiresAt: new Date(Date.now() + 3_600_000) },
  });
  return `inova_session=${token}`;
}

async function req(path, cookie) {
  const response = await fetch(`${BASE}${path}`, {
    redirect: "manual",
    headers: cookie ? { cookie } : {},
  });
  return {
    status: response.status,
    location: response.headers.get("location"),
    type: response.headers.get("content-type"),
    cache: response.headers.get("cache-control"),
    disposition: response.headers.get("content-disposition"),
    bytes: (await response.arrayBuffer()).byteLength,
  };
}

const admin = await db.user.findUniqueOrThrow({ where: { username: "qa.u16.admin" } });
const teacher = await db.user.findUniqueOrThrow({ where: { username: "qa.u16.teacher" } });
const studentA = await db.user.findUniqueOrThrow({ where: { username: "qa.u16.student" } });
const studentB = await db.user.findUniqueOrThrow({ where: { username: "qa.u16.student2" } });

const courseA = await db.courseEnrollment.findFirstOrThrow({
  where: { studentId: studentA.id },
  select: { courseId: true },
});
const foreignCourse = await db.course.findFirstOrThrow({
  where: { id: { not: courseA.courseId } },
  select: { id: true },
});

const cookieAdmin = await createSession(admin.id);
const cookieTeacher = await createSession(teacher.id);
const cookieA = await createSession(studentA.id);

console.log("\n[۱] دسترسی هنرجو به کارنامه خودش");
const own = await req("/dashboard/report-card", cookieA);
check("صفحه کارنامه هنرجو ۲۰۰ می‌دهد", own.status === 200, own.status);
const ownCourse = await req(`/dashboard/report-card/${courseA.courseId}`, cookieA);
check("جزئیات دوره خودش ۲۰۰ می‌دهد", ownCourse.status === 200, ownCourse.status);
const pdfOwn = await req("/api/report-card/pdf", cookieA);
check("PDF کارنامه خودش تولید می‌شود", pdfOwn.status === 200 && pdfOwn.type === "application/pdf", {
  status: pdfOwn.status,
  type: pdfOwn.type,
});
check("PDF با no-store برگردانده می‌شود", pdfOwn.cache === "private, no-store, max-age=0", pdfOwn.cache);

console.log("\n[۲] تلاش برای دیدن کارنامه دیگران");
const foreign = await req(`/dashboard/report-card/${foreignCourse.id}`, cookieA);
check("دوره غیرمجاز → ۴۰۴", foreign.status === 404, foreign.status);
const pdfForeign = await req(`/api/report-card/pdf?studentId=${studentB.id}`, cookieA);
check("PDF با شناسه هنرجوی دیگر → ۴۰۳", pdfForeign.status === 403, pdfForeign.status);
const pdfForeignCourse = await req(
  `/api/report-card/pdf?courseId=${foreignCourse.id}`,
  cookieA
);
check("PDF دوره غیرمجاز → ۴۰۴", pdfForeignCourse.status === 404, pdfForeignCourse.status);
const adminPageAsStudent = await req(`/admin/report-cards/${studentB.id}`, cookieA);
check(
  "هنرجو به صفحه ادمین کارنامه دیگران دسترسی ندارد",
  adminPageAsStudent.status === 307,
  adminPageAsStudent.status
);

console.log("\n[۳] نقش مدرس");
const teacherDashboard = await req("/dashboard/report-card", cookieTeacher);
check(
  "مدرس با URL مستقیم به کارنامه نمی‌رسد",
  teacherDashboard.status === 307 && String(teacherDashboard.location).includes("/teacher"),
  { status: teacherDashboard.status, location: teacherDashboard.location }
);
const teacherAdmin = await req("/admin/report-cards", cookieTeacher);
check("مدرس به کارنامه هنرجویان دسترسی ندارد", teacherAdmin.status === 307, teacherAdmin.status);
const teacherPdf = await req(`/api/report-card/pdf?studentId=${studentA.id}`, cookieTeacher);
check("مدرس PDF کارنامه نمی‌گیرد", teacherPdf.status === 403, teacherPdf.status);
const teacherApiOwn = await req("/api/report-card/pdf", cookieTeacher);
check("مدرس حتی PDF خودش را نمی‌گیرد", teacherApiOwn.status === 403, teacherApiOwn.status);

console.log("\n[۴] ادمین");
const adminList = await req("/admin/report-cards?q=QA-U16", cookieAdmin);
check("جست‌وجوی ادمین ۲۰۰ می‌دهد", adminList.status === 200, adminList.status);
const adminStudent = await req(`/admin/report-cards/${studentA.id}`, cookieAdmin);
check("کارنامه هنرجو برای ادمین ۲۰۰ می‌دهد", adminStudent.status === 200, adminStudent.status);
const adminCourse = await req(
  `/admin/report-cards/${studentA.id}/${courseA.courseId}`,
  cookieAdmin
);
check("جزئیات دوره برای ادمین ۲۰۰ می‌دهد", adminCourse.status === 200, adminCourse.status);
const adminPdf = await req(`/api/report-card/pdf?studentId=${studentA.id}`, cookieAdmin);
check("PDF برای ادمین تولید می‌شود", adminPdf.status === 200 && adminPdf.type === "application/pdf", {
  status: adminPdf.status,
});
const adminPdfMissing = await req("/api/report-card/pdf", cookieAdmin);
check("ادمین بدون شناسه هنرجو → ۴۰۰", adminPdfMissing.status === 400, adminPdfMissing.status);

console.log("\n[۵] بدون نشست");
const anon = await req("/api/report-card/pdf");
check("درخواست بدون ورود → ۴۰۱", anon.status === 401, anon.status);
const anonPage = await req("/dashboard/report-card");
check("صفحه بدون ورود به ورود هدایت می‌شود", anonPage.status === 307, anonPage.status);

await db.authSession.deleteMany({
  where: { userId: { in: [admin.id, teacher.id, studentA.id] } },
});
await db.$disconnect();

console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
if (failures.length > 0) console.log("ناموفق‌ها:", failures.join(" | "));
process.exit(fail === 0 ? 0 : 1);
