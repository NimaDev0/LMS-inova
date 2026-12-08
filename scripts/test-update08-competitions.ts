/**
 * تست‌های واقعی سیستم مسابقات (آپدیت ۰۸) + بخش «پیام و پشتیبانی» صفحه اطلاعات شخصی
 *
 * پیش‌نیاز: سرور روی TEST_BASE_URL (پیش‌فرض http://localhost:3210) در حال اجرا باشد.
 *   npm run build && npx next start -p 3210
 *   TEST_BASE_URL=http://localhost:3210 npm run test:competitions
 *
 * این اسکریپت داده‌های موقت می‌سازد و در پایان همه را حذف می‌کند؛ شمارش ردیف‌های
 * اصلی قبل و بعد مقایسه می‌شود تا داده واقعی دست‌نخورده بماند.
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3210";
const STAMP = Date.now();
const PASSWORD = `Tst!${STAMP}aB9`;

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

// ---------- ساخت ZIP معتبر (برای تست واقعی آپلود) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makeZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const compressed = deflateRawSync(entry.data);
    const crc = crc32(entry.data);
    const name = Buffer.from(entry.name, "utf8");

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);

    locals.push(local, name, compressed);
    centrals.push(central, name);
    offset += local.length + name.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, centralBuf, eocd]);
}

// ---------- بایت‌های نمونه ----------

const PDF_BYTES = Buffer.concat([
  Buffer.from("%PDF-1.4\n"),
  Buffer.from("1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"),
]);
const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 0x11),
]);
const TEXT_SOURCE = Buffer.from("export const answer = 42;\n", "utf8");

// ---------- کلاینت HTTP ----------

interface HttpResult {
  status: number;
  text: string;
  json: unknown;
  location: string | null;
}

async function http(
  token: string | null,
  pathname: string,
  options: { method?: string; form?: FormData; json?: unknown; redirect?: boolean } = {}
): Promise<HttpResult> {
  const headers: Record<string, string> = { Origin: BASE };
  if (token) headers.Cookie = `inova_session=${token}`;
  let body: FormData | string | undefined;
  if (options.form) {
    body = options.form;
  } else if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.json);
  }

  const res = await fetch(`${BASE}${pathname}`, {
    method: options.method ?? (body ? "POST" : "GET"),
    headers,
    body,
    redirect: options.redirect ? "follow" : "manual",
  });

  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, text, json, location: res.headers.get("location") };
}

function fileOf(name: string, data: Buffer, type = "application/octet-stream"): File {
  return new File([new Uint8Array(data)], name, { type });
}

function competitionForm(overrides: Record<string, string | string[] | File | File[]>): FormData {
  const now = Date.now();
  const values: Record<string, string | string[] | File | File[]> = {
    title: `مسابقه تست ${STAMP}`,
    description: "توضیح تست",
    rules: "قوانین تست",
    audienceType: "COURSE",
    startsAt: new Date(now - 3600_000).toISOString(),
    endsAt: new Date(now + 3600_000).toISOString(),
    maxFileSizeMb: "20",
    allowedExtensions: ["zip", "pdf", "png", "ts"],
    maxScore: "100",
    isActive: "on",
    ...overrides,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item instanceof File) form.append(key, item);
        else form.append(key, String(item));
      }
    } else if (value instanceof File) {
      form.append(key, value);
    } else if (typeof value === "string") {
      form.append(key, value);
    }
  }
  return form;
}

// ---------- اجرای تست ----------

async function main() {
  process.env.DATABASE_URL = `file:${path.resolve("prisma/dev.db").replace(/\\/g, "/")}`;
  const db = new PrismaClient();
  const { hashPassword } = await import("@/lib/password");

  const health = await fetch(`${BASE}/login`).catch(() => null);
  if (!health) {
    console.error(`سرور روی ${BASE} در دسترس نیست. ابتدا اجرا کنید: npx next start -p 3210`);
    process.exit(1);
  }

  const testStart = new Date();
  const baseNotificationMaxId =
    (await db.notification.findFirst({ orderBy: { id: "desc" }, select: { id: true } }))?.id ?? 0;
  const baseCounts = {
    users: await db.user.count(),
    courses: await db.course.count(),
    competitions: await db.competition.count(),
    submissions: await db.competitionSubmission.count(),
    notifications: await db.notification.count(),
    tickets: await db.ticket.count(),
  };

  const createdUserIds: number[] = [];
  const createdCourseIds: number[] = [];
  const createdCompetitionIds: number[] = [];
  const tokens: Record<string, string> = {};
  const passwordHash = await hashPassword(PASSWORD);

  async function createUser(role: string, label: string) {
    const user = await db.user.create({
      data: {
        fullName: `T8 ${label} ${STAMP}`,
        username: `t8_${label}_${STAMP}`.toLowerCase(),
        passwordHash,
        role,
      },
    });
    createdUserIds.push(user.id);
    const token = randomBytes(32).toString("base64url");
    await db.authSession.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    tokens[label] = token;
    return user;
  }

  async function createCourse(title: string, teacherId: number, studentIds: number[]) {
    const course = await db.course.create({ data: { title } });
    createdCourseIds.push(course.id);
    await db.teacherCourse.create({ data: { teacherId, courseId: course.id } });
    for (const studentId of studentIds) {
      await db.courseEnrollment.create({ data: { studentId, courseId: course.id } });
    }
    return course;
  }

  try {
    // ---------- آماده‌سازی ----------
    const admin = await createUser("ADMIN", "admin");
    const teacherA = await createUser("TEACHER", "teachera");
    const teacherB = await createUser("TEACHER", "teacherb");
    const studentA = await createUser("STUDENT", "studenta");
    const studentB = await createUser("STUDENT", "studentb");

    const courseA = await createCourse(`T8 Course A ${STAMP}`, teacherA.id, [studentA.id]);
    const courseB = await createCourse(`T8 Course B ${STAMP}`, teacherB.id, [studentB.id]);

    // ---------- ۱) ایجاد مسابقه: نقش‌ها و محدوده مجاز ----------
    const adminCreate = await http(tokens.admin, "/api/competitions", {
      form: competitionForm({ courseId: String(courseA.id) }),
    });
    const adminCompId = (adminCreate.json as { id?: number } | null)?.id ?? 0;
    if (adminCompId) createdCompetitionIds.push(adminCompId);
    check("ادمین مسابقه دوره‌ای ایجاد می‌کند", adminCreate.status === 201 && adminCompId > 0, adminCreate.json);

    const teacherOwnCourse = await http(tokens.teachera, "/api/competitions", {
      form: competitionForm({
        courseId: String(courseA.id),
        title: `T8 TeacherA course comp ${STAMP}`,
        gamificationEnabled: "on",
      }),
    });
    const teacherCompId = (teacherOwnCourse.json as { id?: number } | null)?.id ?? 0;
    if (teacherCompId) createdCompetitionIds.push(teacherCompId);
    check("مدرس برای دوره خودش مسابقه ایجاد می‌کند", teacherOwnCourse.status === 201, teacherOwnCourse.json);

    const teacherOtherCourse = await http(tokens.teachera, "/api/competitions", {
      form: competitionForm({
        courseId: String(courseB.id),
        title: `T8 Wrong course ${STAMP}`,
      }),
    });
    check("مدرس برای دوره غیرمجاز مسابقه نمی‌سازد", teacherOtherCourse.status === 403, teacherOtherCourse.json);

    const teacherGlobal = await http(tokens.teachera, "/api/competitions", {
      form: competitionForm({
        audienceType: "GLOBAL",
        title: `T8 Global comp ${STAMP}`,
      }),
    });
    const globalCompId = (teacherGlobal.json as { id?: number } | null)?.id ?? 0;
    if (globalCompId) createdCompetitionIds.push(globalCompId);
    check("مدرس مسابقه سراسری ایجاد می‌کند", teacherGlobal.status === 201, teacherGlobal.json);

    const teacherSelectedValid = await http(tokens.teachera, "/api/competitions", {
      form: competitionForm({
        audienceType: "SELECTED",
        studentIds: [String(studentA.id)],
        title: `T8 Selected valid ${STAMP}`,
      }),
    });
    const selectedCompId = (teacherSelectedValid.json as { id?: number } | null)?.id ?? 0;
    if (selectedCompId) createdCompetitionIds.push(selectedCompId);
    check("مدرس مسابقه انتخابی برای هنرجوی مجاز می‌سازد", teacherSelectedValid.status === 201);

    const teacherSelectedInvalid = await http(tokens.teachera, "/api/competitions", {
      form: competitionForm({
        audienceType: "SELECTED",
        studentIds: [String(studentB.id)],
        title: `T8 Selected invalid ${STAMP}`,
      }),
    });
    check(
      "مدرس نمی‌تواند هنرجوی خارج از محدوده را انتخاب کند",
      teacherSelectedInvalid.status === 403,
      teacherSelectedInvalid.json
    );

    const studentCreate = await http(tokens.studenta, "/api/competitions", {
      form: competitionForm({ courseId: String(courseA.id) }),
    });
    check("هنرجو نمی‌تواند مسابقه ایجاد کند", studentCreate.status === 403);

    check(
      "مسابقه سراسری مدرس در پنل ادمین قابل مشاهده است",
      (await http(tokens.admin, "/admin/competitions")).text.includes(`T8 Global comp ${STAMP}`)
    );

    // ---------- ۲) دسترسی هنرجو (IDOR) ----------
    const allowedView = await http(tokens.studenta, `/dashboard/competitions/${teacherCompId}`);
    check("هنرجوی مجاز صفحه مسابقه را می‌بیند", allowedView.status === 200, allowedView.status);

    const deniedView = await http(tokens.studentb, `/dashboard/competitions/${teacherCompId}`);
    check("هنرجوی غیرمجاز به مسابقه دوره‌ای دسترسی ندارد", deniedView.status === 404, deniedView.status);

    const globalViewB = await http(tokens.studentb, `/dashboard/competitions/${globalCompId}`);
    check("مسابقه سراسری برای همه هنرجویان قابل مشاهده است", globalViewB.status === 200, globalViewB.status);

    const selectedDenied = await http(tokens.studentb, `/dashboard/competitions/${selectedCompId}`);
    check("مسابقه انتخابی برای هنرجوی انتخاب‌نشده پنهان است", selectedDenied.status === 404, selectedDenied.status);

    const outsiderSubmit = await http(tokens.studentb, `/api/competitions/${teacherCompId}/submissions`, {
      form: (() => {
        const form = new FormData();
        form.append("files", fileOf("answer.zip", makeZip([{ name: "main.py", data: TEXT_SOURCE }])));
        return form;
      })(),
    });
    check("هنرجوی غیرمجاز نمی‌تواند در مسابقه پاسخ ثبت کند", outsiderSubmit.status === 404, outsiderSubmit.status);

    // ---------- ۳) زمان‌بندی و قفل خودکار ----------
    const futureComp = await http(tokens.admin, "/api/competitions", {
      form: competitionForm({
        courseId: String(courseA.id),
        startsAt: new Date(Date.now() + 3600_000).toISOString(),
        endsAt: new Date(Date.now() + 7200_000).toISOString(),
        title: `T8 Future comp ${STAMP}`,
      }),
    });
    const futureCompId = (futureComp.json as { id?: number } | null)?.id ?? 0;
    if (futureCompId) createdCompetitionIds.push(futureCompId);

    const beforeStart = await http(tokens.studenta, `/api/competitions/${futureCompId}/submissions`, {
      form: (() => {
        const form = new FormData();
        form.append("files", fileOf("answer.zip", makeZip([{ name: "a.txt", data: TEXT_SOURCE }])));
        return form;
      })(),
    });
    check("قبل از شروع، ارسال مسدود است", beforeStart.status === 403, beforeStart.json);

    const endedComp = await http(tokens.admin, "/api/competitions", {
      form: competitionForm({
        courseId: String(courseA.id),
        startsAt: new Date(Date.now() - 7200_000).toISOString(),
        endsAt: new Date(Date.now() - 3600_000).toISOString(),
        title: `T8 Ended comp ${STAMP}`,
      }),
    });
    const endedCompId = (endedComp.json as { id?: number } | null)?.id ?? 0;
    if (endedCompId) createdCompetitionIds.push(endedCompId);

    const afterEnd = await http(tokens.studenta, `/api/competitions/${endedCompId}/submissions`, {
      form: (() => {
        const form = new FormData();
        form.append("files", fileOf("answer.zip", makeZip([{ name: "a.txt", data: TEXT_SOURCE }])));
        return form;
      })(),
    });
    check("بعد از پایان، ارسال مسدود است", afterEnd.status === 403, afterEnd.json);

    // تغییر زمان مستقیم در دیتابیس (شبیه‌سازی Restart/گذشت زمان) — موتور نباید کش کند
    await db.competition.update({
      where: { id: futureCompId },
      data: {
        startsAt: new Date(Date.now() - 60_000),
        endsAt: new Date(Date.now() + 3600_000),
      },
    });
    const afterDbTimeChange = await http(tokens.studenta, `/api/competitions/${futureCompId}/submissions`, {
      form: (() => {
        const form = new FormData();
        form.append("files", fileOf("answer.zip", makeZip([{ name: "a.txt", data: TEXT_SOURCE }])));
        return form;
      })(),
    });
    check(
      "وضعیت زمانی بدون Timer و با ساعت سرور به‌درستی محاسبه می‌شود",
      afterDbTimeChange.status === 201,
      afterDbTimeChange.json
    );

    // ---------- ۴) فایل‌ها ----------
    const submit = (competitionId: number, files: File[], note = "") => {
      const form = new FormData();
      form.append("note", note);
      for (const file of files) form.append("files", file);
      return http(tokens.studenta, `/api/competitions/${competitionId}/submissions`, { form });
    };

    const badExt = await submit(teacherCompId, [fileOf("virus.exe", Buffer.from("MZ binary"))]);
    check("پسوند غیرمجاز رد می‌شود", badExt.status === 400, badExt.json);

    const fakeMime = await submit(teacherCompId, [
      fileOf("report.pdf", Buffer.from("this is definitely not a pdf file at all")),
    ]);
    check("فایل با MIME/محتوای جعلی رد می‌شود", fakeMime.status === 400, fakeMime.json);

    const binarySource = await submit(teacherCompId, [
      fileOf("evil.ts", Buffer.concat([Buffer.from([0x00, 0x01, 0x02]), Buffer.alloc(64, 0)])),
    ]);
    check("فایل سورس با محتوای باینری رد می‌شود", binarySource.status === 400, binarySource.json);

    const traversalZip = await submit(teacherCompId, [
      fileOf("evil.zip", makeZip([{ name: "../escape.txt", data: TEXT_SOURCE }])),
    ]);
    check("آرشیو با مسیر ناامن (Path Traversal) رد می‌شود", traversalZip.status === 400, traversalZip.json);

    const bombZip = await submit(teacherCompId, [
      fileOf("bomb.zip", makeZip([{ name: "zeros.txt", data: Buffer.alloc(8 * 1024 * 1024, 0x30) }])),
    ]);
    check("آرشیو بیش از حد فشرده (ZIP Bomb) رد می‌شود", bombZip.status === 400, bombZip.json);

    const bigPdf = Buffer.concat([PDF_BYTES, Buffer.alloc(1_400_000, 0x20)]);
    const smallLimitComp = await http(tokens.admin, "/api/competitions", {
      form: competitionForm({
        courseId: String(courseA.id),
        maxFileSizeMb: "1",
        title: `T8 Small limit ${STAMP}`,
      }),
    });
    const smallLimitId = (smallLimitComp.json as { id?: number } | null)?.id ?? 0;
    if (smallLimitId) createdCompetitionIds.push(smallLimitId);
    const oversize = await submit(smallLimitId, [fileOf("big.pdf", bigPdf)]);
    check("فایل بیش از سقف حجم رد می‌شود", oversize.status === 400, oversize.json);

    // ارسال معتبر با سه فرمت
    const validZip = makeZip([
      { name: "main.ts", data: TEXT_SOURCE },
      { name: "README.md", data: Buffer.from("# answer\n") },
    ]);
    const firstSubmit = await submit(teacherCompId, [
      fileOf("project.zip", validZip),
      fileOf("design.png", PNG_BYTES),
      fileOf("report.pdf", PDF_BYTES),
    ], "نسخه اول");
    check("ارسال معتبر ZIP/PNG/PDF پذیرفته می‌شود", firstSubmit.status === 201, firstSubmit.json);
    const firstVersion = (firstSubmit.json as { versionNo?: number } | null)?.versionNo ?? 0;

    // ---------- ۵) جایگزینی پاسخ و حفظ نسخه‌ها ----------
    const replaceSubmit = await submit(teacherCompId, [
      fileOf("project-v2.zip", makeZip([{ name: "main.ts", data: Buffer.from("export const v = 2;\n") }])),
    ], "نسخه دوم");
    check(
      "جایگزینی پاسخ نسخه جدید می‌سازد",
      replaceSubmit.status === 201 && (replaceSubmit.json as { versionNo?: number } | null)?.versionNo === 2,
      replaceSubmit.json
    );

    const submissionRow = await db.competitionSubmission.findFirst({
      where: { competitionId: teacherCompId, studentId: studentA.id },
      include: { versions: { orderBy: { versionNo: "asc" }, include: { files: true } } },
    });
    check("نسخه‌های قبلی حفظ می‌شوند", submissionRow?.versions.length === 2, submissionRow?.versions.length);
    check("نسخه اول فایل‌های خودش را نگه می‌دارد", submissionRow?.versions[0]?.files.length === 3);
    check("فقط آخرین نسخه به‌عنوان پاسخ نهایی علامت خورده است",
      submissionRow?.versions[1]?.isFinal === true && submissionRow?.versions[0]?.isFinal === false);
    check("نسخه اول و دوم شماره درست دارند",
      firstVersion === 1 && submissionRow?.versions[1]?.versionNo === 2);

    const fileId = submissionRow?.versions[0]?.files[0]?.id ?? 0;
    const foreignFile = await http(tokens.studentb, `/api/competition-submission-files/${fileId}`);
    check("هنرجوی دیگر به فایل پاسخ دسترسی ندارد", foreignFile.status === 403, foreignFile.status);
    const ownerFile = await http(tokens.studenta, `/api/competition-submission-files/${fileId}`);
    check("صاحب پاسخ فایل خودش را دانلود می‌کند", ownerFile.status === 200, ownerFile.status);
    const teacherFile = await http(tokens.teachera, `/api/competition-submission-files/${fileId}`);
    check("برگزارکننده به فایل پاسخ دسترسی دارد", teacherFile.status === 200, teacherFile.status);
    const otherTeacherFile = await http(tokens.teacherb, `/api/competition-submission-files/${fileId}`);
    check("مدرس دیگر به فایل پاسخ دسترسی ندارد", otherTeacherFile.status === 403, otherTeacherFile.status);

    const coverFile = await http(tokens.admin, `/api/competition-files/999999`);
    check("فایل ناموجود مسابقه 404 می‌دهد", coverFile.status === 404);

    // ---------- ۶) داوری ----------
    const judge = (token: string, competitionId: number, submissionId: number, score: number, extra: Record<string, string> = {}) => {
      const form = new FormData();
      form.append("submissionId", String(submissionId));
      form.append("score", String(score));
      form.append("feedback", extra.feedback ?? "بازخورد تست");
      form.append("reason", extra.reason ?? "");
      return http(token, `/api/competitions/${competitionId}/judgments`, { form });
    };

    const subId = submissionRow?.id ?? 0;
    const studentJudge = await judge(tokens.studenta, teacherCompId, subId, 50);
    check("هنرجو نمی‌تواند داوری کند", studentJudge.status === 403, studentJudge.status);

    const foreignJudge = await judge(tokens.teacherb, teacherCompId, subId, 50);
    check("مدرس غیرمجاز نمی‌تواند داوری کند", foreignJudge.status === 403, foreignJudge.status);

    const overMax = await judge(tokens.teachera, teacherCompId, subId, 150);
    check("امتیاز بیشتر از سقف رد می‌شود", overMax.status === 400, overMax.json);

    const negativeScore = await judge(tokens.teachera, teacherCompId, subId, -5);
    check("امتیاز منفی رد می‌شود", negativeScore.status === 400, negativeScore.json);

    const validJudge = await judge(tokens.teachera, teacherCompId, subId, 85);
    check("داوری معتبر ثبت می‌شود", validJudge.status === 200, validJudge.json);

    const duplicateJudge = await judge(tokens.teachera, teacherCompId, subId, 85);
    check("داوری تکراری با همان امتیاز رد می‌شود", duplicateJudge.status === 409, duplicateJudge.json);

    const correctedJudge = await judge(tokens.teachera, teacherCompId, subId, 92, {
      reason: "بازبینی فایل ارسالی",
    });
    check("اصلاح داوری پذیرفته می‌شود", correctedJudge.status === 200, correctedJudge.json);

    const judgments = await db.competitionJudgment.findMany({
      where: { submissionId: subId },
      orderBy: { judgedAt: "asc" },
    });
    check("تاریخچه داوری حفظ می‌شود (۲ رکورد)", judgments.length === 2, judgments.length);
    check("فقط آخرین داوری جاری است", judgments.filter((j) => j.isCurrent).length === 1);

    const scoreRows = await db.competitionScore.findMany({ where: { competitionId: teacherCompId } });
    check("امتیاز گیمیفیکیشن فقط یک رکورد دارد", scoreRows.length === 1, scoreRows.length);
    check("امتیاز گیمیفیکیشن با آخرین داوری هم‌خوان است", scoreRows[0]?.score === 92, scoreRows[0]?.score);

    const judgedNotification = await db.notification.count({
      where: { userId: studentA.id, type: "COMPETITION_JUDGED" },
    });
    check("هنرجو اعلان نتیجه داوری دریافت می‌کند", judgedNotification >= 1, judgedNotification);

    const publishedNotification = await db.notification.count({
      where: { userId: studentA.id, type: "COMPETITION_PUBLISHED" },
    });
    check("اعلان انتشار مسابقه ثبت شده است", publishedNotification >= 1, publishedNotification);

    // نتیجه در صفحه هنرجو نمایش داده می‌شود
    const resultPage = await http(tokens.studenta, `/dashboard/competitions/${teacherCompId}`);
    check("نتیجه داوری در صفحه مسابقه هنرجو دیده می‌شود", resultPage.text.includes("نتیجه داوری شما"));

    // ---------- ۷) مسابقه بدون گیمیفیکیشن ----------
    const noGamification = await http(tokens.admin, "/api/competitions", {
      form: competitionForm({
        courseId: String(courseA.id),
        title: `T8 No gamification ${STAMP}`,
        maxScore: "50",
      }),
    });
    const noGamificationId = (noGamification.json as { id?: number } | null)?.id ?? 0;
    if (noGamificationId) createdCompetitionIds.push(noGamificationId);

    const noGamSubmit = await submit(noGamificationId, [fileOf("answer.pdf", PDF_BYTES)]);
    check("ارسال در مسابقه بدون گیمیفیکیشن انجام می‌شود", noGamSubmit.status === 201, noGamSubmit.json);
    const noGamSubmission = await db.competitionSubmission.findFirst({
      where: { competitionId: noGamificationId, studentId: studentA.id },
    });
    const noGamJudge = await judge(tokens.admin, noGamificationId, noGamSubmission?.id ?? 0, 40);
    check("داوری مسابقه بدون گیمیفیکیشن ثبت می‌شود", noGamJudge.status === 200, noGamJudge.json);
    // قرارداد جدید: ردیف امتیاز همیشه ثبت می‌شود ولی با اتصال خاموش isActive=false است
    // (نه حذف رکورد؛ تا اصلاح/لغو داوری و گزارش‌ها قابل ردیابی باشد)
    const noGamScores = await db.competitionScore.findMany({
      where: { competitionId: noGamificationId },
    });
    check(
      "مسابقه بدون اتصال، امتیاز گیمیفیکیشن فعال ایجاد نمی‌کند",
      noGamScores.length === 1 && noGamScores[0].isActive === false,
      noGamScores.map((row) => ({ score: row.score, isActive: row.isActive }))
    );

    // ---------- ۸) مجوزهای صفحات مدیریتی ----------
    const studentStaffPage = await http(tokens.studenta, "/teacher/competitions");
    check(
      "هنرجو به پنل مدیریتی مسابقات دسترسی ندارد",
      studentStaffPage.status === 307 || studentStaffPage.status === 302,
      studentStaffPage.status
    );

    const teacherOtherCompPage = await http(tokens.teacherb, `/teacher/competitions/${teacherCompId}`);
    check("مدرس به مسابقه مدرس دیگر دسترسی ندارد", teacherOtherCompPage.status === 404, teacherOtherCompPage.status);

    const teacherOtherCompApi = await http(tokens.teacherb, `/api/competitions/${teacherCompId}`, {
      json: { action: "archive" },
      method: "PATCH",
    });
    check("مدرس نمی‌تواند مسابقه مدرس دیگر را تغییر دهد", teacherOtherCompApi.status === 403);

    const teacherEditAfterStart = await http(tokens.teachera, `/api/competitions/${teacherCompId}`, {
      form: competitionForm({
        courseId: String(courseA.id),
        title: `T8 TeacherA course comp ${STAMP}`,
        startsAt: new Date(Date.now() - 5400_000).toISOString(),
        endsAt: new Date(Date.now() + 3600_000).toISOString(),
      }),
      method: "PUT",
    });
    check(
      "مدرس پس از شروع نمی‌تواند زمان مسابقه را تغییر دهد",
      teacherEditAfterStart.status === 403,
      teacherEditAfterStart.json
    );

    const adminEditAfterStart = await http(tokens.admin, `/api/competitions/${teacherCompId}`, {
      form: competitionForm({
        courseId: String(courseA.id),
        title: `T8 TeacherA course comp ${STAMP}`,
        startsAt: new Date(Date.now() - 5400_000).toISOString(),
        endsAt: new Date(Date.now() + 5400_000).toISOString(),
      }),
      method: "PUT",
    });
    check("ادمین پس از شروع می‌تواند زمان را تغییر دهد", adminEditAfterStart.status === 200, adminEditAfterStart.json);

    const auditCount = await db.competitionAuditLog.count({ where: { competitionId: teacherCompId } });
    check("تغییر زمان مسابقه در تاریخچه ثبت شده است", auditCount >= 1, auditCount);

    // ---------- ۹) لغو و آرشیو ----------
    const cancel = await http(tokens.admin, `/api/competitions/${globalCompId}`, {
      json: { action: "cancel", reason: "تست لغو" },
      method: "PATCH",
    });
    check("لغو مسابقه انجام می‌شود", cancel.status === 200, cancel.json);
    const cancelledRow = await db.competition.findUnique({ where: { id: globalCompId } });
    check("وضعیت لغو در دیتابیس ثبت شده است", cancelledRow?.status === "CANCELLED");

    const archive = await http(tokens.admin, `/api/competitions/${globalCompId}`, {
      json: { action: "archive", reason: "تست آرشیو" },
      method: "PATCH",
    });
    check("آرشیو مسابقه انجام می‌شود", archive.status === 200, archive.json);
    const archivedRow = await db.competition.findUnique({ where: { id: globalCompId } });
    check("آرشیو داده‌ها را حذف نمی‌کند", archivedRow?.isArchived === true);
    check(
      "مسابقه آرشیوشده برای هنرجو نمایش داده نمی‌شود",
      (await http(tokens.studenta, `/dashboard/competitions/${globalCompId}`)).status === 404
    );

    // ---------- ۱۰) بخش «پیام و پشتیبانی» صفحه اطلاعات شخصی ----------
    const ticket = await db.ticket.create({
      data: {
        studentId: studentA.id,
        teacherId: teacherA.id,
        courseId: courseA.id,
        subject: `T8 Support ${STAMP}`,
        status: "OPEN",
      },
    });
    await db.ticketMessage.create({
      data: {
        ticketId: ticket.id,
        senderId: studentA.id,
        senderName: studentA.fullName,
        senderRole: "STUDENT",
        messageBody: `پیام پشتیبانی تست ${STAMP}`,
      },
    });

    const accountPage = await http(tokens.studenta, "/account");
    check("بخش پیام و پشتیبانی در صفحه اطلاعات شخصی وجود دارد", accountPage.text.includes("پیام و پشتیبانی"));
    check("مکالمه قبلی در همان بخش دیده می‌شود", accountPage.text.includes(`T8 Support ${STAMP}`));
    check("متن پیام قبلی نمایش داده می‌شود", accountPage.text.includes(`پیام پشتیبانی تست ${STAMP}`));
    check("فرم ارسال پیام/پیوست در بخش پشتیبانی هست", accountPage.text.includes("پیام جدید"));

    const teacherAccountPage = await http(tokens.teachera, "/account");
    check("مدرس مکالمه مرتبط خود را در صفحه اطلاعات می‌بیند", teacherAccountPage.text.includes(`T8 Support ${STAMP}`));

    // هنرجوی دیگر نباید مکالمه را ببیند
    const otherAccountPage = await http(tokens.studentb, "/account");
    check(
      "هنرجوی دیگر مکالمه پشتیبانی را نمی‌بیند",
      !otherAccountPage.text.includes(`T8 Support ${STAMP}`)
    );

    // ---------- ۱۱) اعلان‌های زمان‌محور (بدون Timer) ----------
    const soonComp = await http(tokens.admin, "/api/competitions", {
      form: competitionForm({
        courseId: String(courseA.id),
        startsAt: new Date(Date.now() + 3600_000).toISOString(),
        endsAt: new Date(Date.now() + 10 * 3600_000).toISOString(),
        title: `T8 Soon comp ${STAMP}`,
      }),
    });
    const soonId = (soonComp.json as { id?: number } | null)?.id ?? 0;
    if (soonId) createdCompetitionIds.push(soonId);
    await http(tokens.studenta, "/dashboard/competitions");
    const soonNotification = await db.notification.count({
      where: { userId: studentA.id, type: "COMPETITION_STARTING_SOON" },
    });
    check("اعلان «نزدیک شدن شروع» با بازدید صفحه تولید می‌شود", soonNotification >= 1, soonNotification);

    const duplicateSoon = await db.notification.count({
      where: { userId: studentA.id, type: "COMPETITION_STARTING_SOON" },
    });
    await http(tokens.studenta, "/dashboard/competitions");
    const duplicateSoonAfter = await db.notification.count({
      where: { userId: studentA.id, type: "COMPETITION_STARTING_SOON" },
    });
    check("اعلان زمان‌محور تکراری ساخته نمی‌شود", duplicateSoon === duplicateSoonAfter);

    // ---------- ۱۲) شمارش داده قبل/بعد ----------
    console.log("\n--- شمارش داده (قبل از پاک‌سازی تست) ---");
    console.log("پایه:", baseCounts);
  } finally {
    // ---------- پاک‌سازی کامل داده‌های تست ----------
    try {
      // ماه‌های امتیاز مسابقات (پیش از حذف آبشاری) برای پاک‌سازی snapshot
      const affectedMonths =
        createdCompetitionIds.length > 0
          ? (
              await db.competitionScore.findMany({
                where: { competitionId: { in: createdCompetitionIds } },
                select: { monthKey: true },
              })
            ).map((row) => row.monthKey)
          : [];

      if (createdCompetitionIds.length > 0) {
        await db.competition.deleteMany({ where: { id: { in: createdCompetitionIds } } });
      }
      await db.ticket.deleteMany({ where: { studentId: { in: createdUserIds } } });
      await db.ticketMessage.deleteMany({ where: { senderId: { in: createdUserIds } } });
      await db.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      // اعلان‌های زمان‌محور مسابقات تست برای مخاطبان واقعی هم پاک می‌شوند
      if (createdCompetitionIds.length > 0) {
        await db.notification.deleteMany({
          where: {
            OR: createdCompetitionIds.map((id) => ({
              AND: [
                { dedupeKey: { startsWith: "notif:comp-" } },
                { dedupeKey: { contains: `:${id}:` } },
              ],
            })),
          },
        });
      }
      // اعلان‌های جانبی ناشی از بازسازی رتبه‌بندی در جریان تست (برای کاربران واقعی)
      await db.notification.deleteMany({
        where: {
          id: { gt: baseNotificationMaxId },
          userId: { notIn: createdUserIds },
        },
      });
      // Badgeهای جانبی ناشی از بازسازی رتبه‌بندی در جریان تست
      await db.studentBadge.deleteMany({
        where: {
          awardedAt: { gte: testStart },
          studentId: { notIn: createdUserIds },
        },
      });
      await db.monthlyLeaderboard.deleteMany({
        where: { studentId: { in: createdUserIds } },
      });
      for (const monthKey of Array.from(new Set(affectedMonths))) {
        await db.monthlyLeaderboard.deleteMany({ where: { monthKey } });
      }
      await db.auditLog.deleteMany({ where: { actorId: { in: createdUserIds } } });
      await db.competitionAuditLog.deleteMany({ where: { actorId: { in: createdUserIds } } });
      if (createdCourseIds.length > 0) {
        await db.course.deleteMany({ where: { id: { in: createdCourseIds } } });
      }
      await db.authSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });

      const storageRoot = process.env.STORAGE_DIR ?? "./storage";
      for (const competitionId of createdCompetitionIds) {
        await fs.rm(path.resolve(storageRoot, "uploads", "competitions", String(competitionId)), {
          recursive: true,
          force: true,
        });
      }
    } catch (error) {
      console.error("CLEANUP FAILED:", error);
    }

    const afterCounts = {
      users: await db.user.count(),
      courses: await db.course.count(),
      competitions: await db.competition.count(),
      submissions: await db.competitionSubmission.count(),
      notifications: await db.notification.count(),
      tickets: await db.ticket.count(),
    };
    const unchanged =
      afterCounts.users === baseCounts.users &&
      afterCounts.courses === baseCounts.courses &&
      afterCounts.competitions === baseCounts.competitions &&
      afterCounts.submissions === baseCounts.submissions &&
      afterCounts.notifications === baseCounts.notifications &&
      afterCounts.tickets === baseCounts.tickets;

    check("داده‌های واقعی پس از تست دست‌نخورده‌اند", unchanged, { baseCounts, afterCounts });

    await db.$disconnect();

    console.log(`\n${pass} PASS / ${fail} FAIL`);
    if (fail > 0) {
      console.log("FAILED:", failures.join(" | "));
      process.exit(1);
    }
  }
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
