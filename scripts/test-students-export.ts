/**
 * تست خروجی Excel هنرجویان (پنل ادمین)
 *
 * اجرا: TEST_DB_FILE=<مسیر کپی دیتابیس> npm run test:students-export
 * پیش‌نیاز: سرور روی TEST_BASE_URL (پیش‌فرض http://localhost:3100) در حال اجرا باشد
 *          و همان TEST_DB_FILE را استفاده کند (کپی امن از دیتابیس واقعی).
 *
 * این اسکریپت فقط روی کپی دیتابیس کار می‌کند و به دیتابیس واقعی دست نمی‌زند.
 */
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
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

function parseZipEntries(buffer: Buffer): Map<string, string> {
  const entries = new Map<string, string>();
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const dataStart = offset + 30 + nameLength + extraLength;
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    const data = method === 8 ? inflateRawSync(raw) : Buffer.from(raw);
    entries.set(name, data.toString("utf8"));
    offset = dataStart + compressedSize;
  }
  return entries;
}

/** استخراج مقادیر سلول‌های هر ردیف از sheet1.xml */
function extractRows(sheetXml: string): string[][] {
  const rows: string[][] = [];
  for (const rowMatch of sheetXml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const cellMatch of rowMatch[1]!.matchAll(/<c [^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const inner = cellMatch[1] ?? "";
      const valueMatch = inner.match(/<t[^>]*>([\s\S]*?)<\/t>/) ?? inner.match(/<v>([\s\S]*?)<\/v>/);
      const raw = valueMatch?.[1] ?? "";
      cells.push(
        raw
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
      );
    }
    rows.push(cells);
  }
  return rows;
}

async function main() {
  if (!DB_FILE) throw new Error("TEST_DB_FILE لازم است (مسیر کپی دیتابیس).");
  const dbFileAbs = path.resolve(DB_FILE);
  process.env.DATABASE_URL = `file:${dbFileAbs.replace(/\\/g, "/")}`;

  const db = new PrismaClient();

  const admin = await db.user.findFirst({ where: { role: "ADMIN", isActive: true } });
  if (!admin) throw new Error("کاربر ادمین فعال پیدا نشد.");

  const createdUserIds: number[] = [];
  let tempCourseId = 0;
  let tempGroupId = 0;

  async function makeUser(fullName: string, role: "TEACHER" | "STUDENT", phone?: string) {
    const user = await db.user.create({
      data: {
        fullName,
        username: `test.exp.${STAMP}.${role.toLowerCase()}.${createdUserIds.length}`,
        passwordHash: "test-only-not-a-real-hash",
        role,
        isActive: true,
        phone: phone ?? null,
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  async function makeToken(userId: number) {
    const token = randomBytes(32).toString("base64url");
    await db.authSession.create({
      data: {
        userId,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    return token;
  }

  try {
    const teacher = await makeUser("مدرس تست خروجی", "TEACHER", "09120000001");
    const studentWithGroup = await makeUser("هنرجوی تست با گروه", "STUDENT", "09121112233");
    const studentNoGroup = await makeUser("هنرجوی تست بدون گروه", "STUDENT", "09124445566");

    const course = await db.course.create({
      data: { title: `دوره تست خروجی ${STAMP}`, description: "تست", isActive: true },
    });
    tempCourseId = course.id;
    const group = await db.courseGroup.create({
      data: { courseId: course.id, letter: "A", term: 1, code: "A1", isActive: true },
    });
    tempGroupId = group.id;
    await db.courseEnrollment.create({
      data: { studentId: studentWithGroup.id, courseId: course.id, groupId: group.id },
    });

    const adminToken = await makeToken(admin.id);
    const teacherToken = await makeToken(teacher.id);
    const studentToken = await makeToken(studentWithGroup.id);

    const adminCookie = `inova_session=${adminToken}`;
    const teacherCookie = `inova_session=${teacherToken}`;
    const studentCookie = `inova_session=${studentToken}`;

    // ---------- دسترسی ----------
    const anon = await fetch(`${BASE}/api/admin/students/export`);
    check("خروجی بدون ورود → 401", anon.status === 401, anon.status);

    const teacherRes = await fetch(`${BASE}/api/admin/students/export`, {
      headers: { Cookie: teacherCookie },
    });
    const teacherBody = await teacherRes.text();
    check("مدرس خروجی را دریافت نمی‌کند → 403", teacherRes.status === 403, teacherRes.status);
    check(
      "پاسخ مدرس هیچ داده هنرجو یا نام کاربری ندارد",
      !teacherBody.includes("09121112233") &&
        !teacherBody.includes("هنرجوی تست با گروه") &&
        !teacherBody.includes("هنرجوی تست بدون گروه")
    );

    const studentRes = await fetch(`${BASE}/api/admin/students/export`, {
      headers: { Cookie: studentCookie },
    });
    const studentBody = await studentRes.text();
    check("هنرجو خروجی را دریافت نمی‌کند → 403", studentRes.status === 403, studentRes.status);
    check(
      "پاسخ هنرجو هیچ داده حساسی ندارد",
      !studentBody.includes("09121112233") &&
        !studentBody.includes("09124445566") &&
        !studentBody.includes("هنرجوی تست با گروه")
    );

    // ---------- خروجی ادمین ----------
    // فیلتر و جست‌وجو و صفحه‌بندی عمداً فرستاده می‌شوند و باید نادیده گرفته شوند
    const exportRes = await fetch(
      `${BASE}/api/admin/students/export?q=zzz-no-match&courseId=${course.id + 9999}&page=3`,
      { headers: { Cookie: adminCookie } }
    );
    check(
      "خروجی ادمین → 200 با Content-Type درست",
      exportRes.status === 200 &&
        (exportRes.headers.get("content-type") ?? "").includes(
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
      exportRes.status
    );
    check(
      "فایل به‌صورت پیوست دانلود می‌شود",
      (exportRes.headers.get("content-disposition") ?? "").includes("attachment") &&
        (exportRes.headers.get("content-disposition") ?? "").includes(".xlsx")
    );
    check(
      "Cache-Control خصوصی است",
      (exportRes.headers.get("cache-control") ?? "").includes("no-store")
    );

    const buffer = Buffer.from(await exportRes.arrayBuffer());
    check("فایل ساختار ZIP معتبر دارد", buffer.readUInt32LE(0) === 0x04034b50);

    const entries = parseZipEntries(buffer);
    check("بخش‌های اصلی XLSX موجودند", ["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml"].every((name) => entries.has(name)));
    check(
      "نام شیت فارسی «هنرجویان» در workbook است",
      entries.get("xl/workbook.xml")?.includes('name="هنرجویان"') ?? false
    );

    const rows = extractRows(entries.get("xl/worksheets/sheet1.xml") ?? "");
    const headers = rows[0] ?? [];
    const expectedHeaders = [
      "نام",
      "نام کاربری",
      "شماره تماس",
      "وضعیت حساب",
      "تاریخ ثبت‌نام",
      "دوره‌ها",
      "گروه‌ها",
    ];
    check("سرصفحه‌های فارسی دقیقاً مطابق انتظارند", JSON.stringify(headers) === JSON.stringify(expectedHeaders), headers);

    const dataRows = rows.slice(1);
    const totalStudents = await db.user.count({ where: { role: "STUDENT" } });
    check(
      "تعداد ردیف‌ها با کل هنرجویان سیستم برابر است (مستقل از فیلتر)",
      dataRows.length === totalStudents,
      { rows: dataRows.length, totalStudents }
    );

    const names = dataRows.map((row) => row[0]);
    check("هنرجوی دارای گروه در خروجی است", names.includes("هنرجوی تست با گروه"));
    check("هنرجوی بدون گروه در خروجی است", names.includes("هنرجوی تست بدون گروه"));
    check("مدرس در خروجی نیست (فقط STUDENT)", !names.includes("مدرس تست خروجی"));
    check("ادمین در خروجی نیست", !names.includes(admin.fullName));

    const withGroupRow = dataRows.find((row) => row[0] === "هنرجوی تست با گروه");
    check("شماره تماس در خروجی درست است", withGroupRow?.[2] === "09121112233", withGroupRow);
    check("وضعیت حساب فارسی است", withGroupRow?.[3] === "فعال", withGroupRow?.[3]);
    check(
      "تاریخ ثبت‌نام شمسی است",
      Boolean(withGroupRow?.[4]) && /[\u0600-\u06FF]/.test(withGroupRow?.[4] ?? "") && !/\d{4}-\d{2}-\d{2}/.test(withGroupRow?.[4] ?? ""),
      withGroupRow?.[4]
    );
    check(
      "دوره ثبت‌نام‌شده در خروجی است",
      (withGroupRow?.[5] ?? "").includes(`دوره تست خروجی ${STAMP}`),
      withGroupRow?.[5]
    );
    check(
      "گروه ثبت‌نام‌شده در خروجی است",
      (withGroupRow?.[6] ?? "").includes(`دوره تست خروجی ${STAMP}`) && (withGroupRow?.[6] ?? "").includes("A1"),
      withGroupRow?.[6]
    );

    const noGroupRow = dataRows.find((row) => row[0] === "هنرجوی تست بدون گروه");
    check("برای هنرجوی بدون ثبت‌نام جای خالی امن است", noGroupRow?.[5] === "—" && noGroupRow?.[6] === "—", noGroupRow);

    // ---------- صفحه ادمین ----------
    const page = await fetch(`${BASE}/admin/students`, {
      headers: { Cookie: adminCookie },
      redirect: "manual",
    });
    const html = await page.text();
    check("صفحه هنرجویان ادمین → 200", page.status === 200, page.status);
    check(
      "دکمه خروجی Excel در صفحه ادمین هست",
      html.includes("خروجی Excel") && html.includes("/api/admin/students/export")
    );

    const teacherPage = await fetch(`${BASE}/admin/students`, {
      headers: { Cookie: teacherCookie },
      redirect: "manual",
    });
    check("مدرس به صفحه هنرجویان ادمین دسترسی ندارد", teacherPage.status === 307 || teacherPage.status === 302, teacherPage.status);

    const studentPage = await fetch(`${BASE}/admin/students`, {
      headers: { Cookie: studentCookie },
      redirect: "manual",
    });
    check("هنرجو به صفحه هنرجویان ادمین دسترسی ندارد", studentPage.status === 307 || studentPage.status === 302, studentPage.status);
  } finally {
    if (tempCourseId) await db.course.delete({ where: { id: tempCourseId } }).catch(() => undefined);
    if (tempGroupId) await db.courseGroup.delete({ where: { id: tempGroupId } }).catch(() => undefined);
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
