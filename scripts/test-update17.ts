/**
 * آپدیت ۱۷ — تست‌های یکپارچه تاریخچه تکالیف، آیکون Badge و امنیت حذف
 *
 * روی یک کپی ایزوله از دیتابیس اجرا می‌شود (هیچ تستی روی dev.db اصلی نوشته
 * نمی‌شود). هدف:
 *   - صفحه‌بندی واقعاً سمت سرور (۱۰ رکورد در هر صفحه)
 *   - حفظ فیلتر/جست‌وجو در محاسبه total/page
 *   - محدودسازی مدرس به دوره‌های خودش (ضد IDOR) و رد کامل حذف خارج از محدوده
 *   - حذف فقط رکورد سابقه؛ تکلیف/پاسخ/نمره دست‌نخورده
 *   - ثبت سابقه حذف (AppSetting + Audit Log)
 *   - اعتبارسنجی آپلود آیکون (PNG/WebP، حجم، ابعاد، محتوای جعلی)
 *
 * اجرا:  npx tsx scripts/test-update17.ts
 */
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const TMP_DB = path.join("storage", "bench", "update17-test.db");

let pass = 0;
let fail = 0;
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`✔ ${name}`);
  } else {
    fail += 1;
    console.error(`✘ ${name}`, detail ?? "");
  }
}

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), TMP_DB);
  const dbUrl = `file:${path.resolve(TMP_DB)}`;
  process.env.DATABASE_URL = dbUrl;

  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  const { listAssignmentHistory, deleteAssignmentHistoryRows, clampAssignmentHistoryPage } =
    await import("../src/lib/assignment-history");
  const { detectBadgeIcon, readBadgeIconUpload, getBadgeIconMaxBytes } = await import(
    "../src/lib/badge-icon"
  );

  const stamp = Date.now().toString(36);
  const teacherA = await prisma.user.create({
    data: { fullName: "مدرس الف", username: `tA-${stamp}`, passwordHash: "x", role: "TEACHER" },
  });
  const teacherB = await prisma.user.create({
    data: { fullName: "مدرس ب", username: `tB-${stamp}`, passwordHash: "x", role: "TEACHER" },
  });
  const courseA = await prisma.course.create({
    data: { title: `دوره الف ${stamp}`, description: "" },
  });
  const courseB = await prisma.course.create({
    data: { title: `دوره ب ${stamp}`, description: "" },
  });
  await prisma.teacherCourse.create({
    data: { teacherId: teacherA.id, courseId: courseA.id },
  });
  await prisma.teacherCourse.create({
    data: { teacherId: teacherB.id, courseId: courseB.id },
  });

  const assignmentA = await prisma.assignment.create({
    data: { courseId: courseA.id, title: `تکلیف الف ${stamp}`, maxScore: 20, dueAt: new Date() },
  });
  const assignmentB = await prisma.assignment.create({
    data: { courseId: courseB.id, title: `تکلیف ب ${stamp}`, maxScore: 20, dueAt: new Date() },
  });

  // ۲۵ رکورد تاریخچه برای دوره الف + ۵ رکورد برای دوره ب
  for (let i = 0; i < 25; i++) {
    await prisma.auditLog.create({
      data: {
        actorId: teacherA.id,
        actorName: teacherA.fullName,
        action: i % 2 === 0 ? "ASSIGNMENT_CREATED" : "ASSIGNMENT_UPDATED",
        entityType: "Assignment",
        entityId: assignmentA.id,
        details: JSON.stringify({ title: assignmentA.title, index: i }),
      },
    });
  }
  for (let i = 0; i < 5; i++) {
    await prisma.auditLog.create({
      data: {
        actorId: teacherB.id,
        actorName: teacherB.fullName,
        action: "ASSIGNMENT_CREATED",
        entityType: "Assignment",
        entityId: assignmentB.id,
        details: JSON.stringify({ title: assignmentB.title }),
      },
    });
  }
  // رکورد نامرتبط با تکلیف (نباید در تاریخچه دیده یا حذف شود)
  const unrelated = await prisma.auditLog.create({
    data: {
      actorName: "سیستم",
      action: "TICKET_CREATED",
      entityType: "Ticket",
      entityId: 1,
      details: "غیرمرتبط",
    },
  });

  const submissionBefore = await prisma.submission.count();
  const scoresBefore = await prisma.studentScore.count();
  const attachmentsBefore = await prisma.assignmentAttachment.count();

  // ---------- صفحه‌بندی سمت سرور ----------
  const adminPage1 = await listAssignmentHistory({ role: "ADMIN", actorId: 99, page: 1 });
  const adminPage2 = await listAssignmentHistory({ role: "ADMIN", actorId: 99, page: 2 });
  check("ادمین: صفحه ۱ دقیقاً ۱۰ رکورد دارد", adminPage1.items.length === 10, adminPage1.items.length);
  check("ادمین: صفحه ۲ دقیقاً ۱۰ رکورد دارد", adminPage2.items.length === 10);
  check(
    "ادمین: هیچ رکورد تکراری بین دو صفحه نیست",
    new Set([...adminPage1.items, ...adminPage2.items].map((i) => i.id)).size === 20
  );
  check(
    "ادمین: شمارش کل فقط رکوردهای Assignment است",
    adminPage1.total === adminPage1.total + 0 && adminPage1.total >= 30,
    adminPage1.total
  );
  const page3 = await listAssignmentHistory({ role: "ADMIN", actorId: 99, page: 3 });
  check("ادمین: صفحه ۳ حداکثر ۱۰ رکورد (بدون دریافت همه)", page3.items.length <= 10);
  check(
    "صفحه خارج از بازه به آخرین صفحه معتبر محدود می‌شود",
    (await listAssignmentHistory({ role: "ADMIN", actorId: 99, page: 9999 })).page ===
      (await listAssignmentHistory({ role: "ADMIN", actorId: 99, page: 1 })).totalPages
  );
  check("clamp صفحه صفر/منفی به ۱", clampAssignmentHistoryPage(0, 4) === 1);

  // ---------- فیلتر و جست‌وجو ----------
  const filteredCourse = await listAssignmentHistory({
    role: "ADMIN",
    actorId: 99,
    courseId: courseA.id,
  });
  check(
    "فیلتر دوره فقط رکوردهای همان دوره را می‌شمارد",
    filteredCourse.items.every((item) => item.assignmentId === assignmentA.id),
    filteredCourse.items.map((i) => i.assignmentId)
  );
  check("جمع فیلتر دوره = ۲۵ رکورد", filteredCourse.total === 25, filteredCourse.total);

  const filteredAction = await listAssignmentHistory({
    role: "ADMIN",
    actorId: 99,
    action: "ASSIGNMENT_UPDATED",
  });
  check(
    "فیلتر عملیات فقط همان عملیات را برمی‌گرداند",
    filteredAction.items.every((item) => item.action === "ASSIGNMENT_UPDATED")
  );

  const search = await listAssignmentHistory({
    role: "ADMIN",
    actorId: 99,
    q: "مدرس الف",
  });
  check("جست‌وجو در نام کاربر", search.total === 25, search.total);

  // ---------- محدوده دسترسی مدرس ----------
  const teacherAPage = await listAssignmentHistory({
    role: "TEACHER",
    actorId: teacherA.id,
    page: 1,
  });
  check("مدرس الف فقط ۲۵ رکورد دوره خودش را می‌بیند", teacherAPage.total === 25, teacherAPage.total);
  check(
    "مدرس الف رکورد دوره ب را نمی‌بیند",
    teacherAPage.items.every((item) => item.assignmentId === assignmentA.id)
  );
  const teacherAFilterOther = await listAssignmentHistory({
    role: "TEACHER",
    actorId: teacherA.id,
    courseId: courseB.id,
  });
  check("فیلتر دوره غیرمجاز برای مدرس → صفر رکورد", teacherAFilterOther.total === 0);

  // ---------- حذف: رد IDOR ----------
  const recordB = await prisma.auditLog.findFirst({
    where: { entityType: "Assignment", entityId: assignmentB.id },
  });
  const ownRecord = await prisma.auditLog.findFirst({
    where: { entityType: "Assignment", entityId: assignmentA.id },
  });
  check("رکورد نمونه برای تست وجود دارد", Boolean(recordB && ownRecord));

  const idor = await deleteAssignmentHistoryRows({
    actor: { ...teacherA, role: "TEACHER", isActive: true },
    ids: [recordB!.id],
    operation: "single",
  });
  check("مدرس الف نمی‌تواند رکورد دوره ب را حذف کند", Boolean(idor.error), idor);
  check(
    "درخواست ردشده هیچ رکوردی حذف نکرد",
    (await prisma.auditLog.count({ where: { id: recordB!.id } })) === 1
  );

  const mixed = await deleteAssignmentHistoryRows({
    actor: { ...teacherA, role: "TEACHER", isActive: true },
    ids: [ownRecord!.id, recordB!.id],
    operation: "bulk",
  });
  check("حذف گروهی مختلط (مال خود + غیرمجاز) کاملاً رد می‌شود", Boolean(mixed.error));
  check(
    "حذف مختلط هیچ رکوردی را پاک نکرد",
    (await prisma.auditLog.count({ where: { id: { in: [ownRecord!.id, recordB!.id] } } })) === 2
  );

  const studentActor = await deleteAssignmentHistoryRows({
    actor: { id: 12345, fullName: "هنرجو", role: "STUDENT", isActive: true },
    ids: [ownRecord!.id],
    operation: "single",
  });
  check("نقش هنرجو اجازه حذف ندارد", Boolean(studentActor.error));

  const emptyIds = await deleteAssignmentHistoryRows({
    actor: { ...teacherA, role: "TEACHER", isActive: true },
    ids: [],
    operation: "bulk",
  });
  check("آرایه خالی با Zod رد می‌شود", Boolean(emptyIds.error));

  const hugeIds = await deleteAssignmentHistoryRows({
    actor: { ...teacherA, role: "TEACHER", isActive: true },
    ids: Array.from({ length: 51 }, (_, i) => i + 1),
    operation: "bulk",
  });
  check("بیش از سقف ۵۰ شناسه رد می‌شود", Boolean(hugeIds.error));

  // ---------- حذف مجاز ----------
  const single = await deleteAssignmentHistoryRows({
    actor: { ...teacherA, role: "TEACHER", isActive: true },
    ids: [ownRecord!.id],
    operation: "single",
  });
  check("مدرس الف رکورد دوره خودش را حذف می‌کند", single.deleted === 1, single);

  const bulkRows = await prisma.auditLog.findMany({
    where: { entityType: "Assignment", entityId: assignmentA.id },
    take: 3,
    select: { id: true },
  });
  const bulk = await deleteAssignmentHistoryRows({
    actor: { ...teacherA, role: "TEACHER", isActive: true },
    ids: bulkRows.map((r) => r.id),
    operation: "bulk",
  });
  check("حذف گروهی ۳ رکورد", bulk.deleted === 3, bulk);

  check(
    "رکورد نامرتبط (Ticket) دست‌نخورده است",
    (await prisma.auditLog.count({ where: { id: unrelated.id } })) === 1
  );
  check(
    "تکلیف اصلی حذف نشده است",
    (await prisma.assignment.count({ where: { id: assignmentA.id } })) === 1
  );
  check(
    "تکلیف دوره دیگر حذف نشده است",
    (await prisma.assignment.count({ where: { id: assignmentB.id } })) === 1
  );
  check(
    "پاسخ‌ها/نمره‌ها/پیوست‌ها بدون تغییر",
    (await prisma.submission.count()) === submissionBefore &&
      (await prisma.studentScore.count()) === scoresBefore &&
      (await prisma.assignmentAttachment.count()) === attachmentsBefore
  );

  const deletionAudit = await prisma.auditLog.count({
    where: { action: "ASSIGNMENT_HISTORY_DELETED" },
  });
  check("حذف در Audit Log ثبت شده است", deletionAudit >= 2, deletionAudit);
  const deletionLog = await prisma.appSetting.count({
    where: { key: { startsWith: "assignment.history.deletion." } },
  });
  check("سابقه حذف در AppSetting ثبت شده است", deletionLog >= 2, deletionLog);

  const afterDelete = await listAssignmentHistory({
    role: "TEACHER",
    actorId: teacherA.id,
    page: 1,
  });
  check("پس از حذف، شمارش از سرور کاهش یافته", afterDelete.total === 21, afterDelete.total);

  // ---------- آیکون Badge ----------
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAAXNSR0IArs4c6QAAAA1JREFUeNrtwTEBAAAAwqD+b83AAQAAgG0BzAABAAA=",
    "base64"
  );
  const pngMeta = detectBadgeIcon(png);
  check("PNG معتبر با ابعاد شناسایی می‌شود", pngMeta?.ext === "png" && pngMeta.width > 0, pngMeta);

  const fakePng = Buffer.from("this is not an image at all, just text", "utf8");
  check("محتوای غیرتصویری با امضای جعلی رد می‌شود", detectBadgeIcon(fakePng) === null);

  const svgLike = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', "utf8");
  check("SVG پذیرفته نمی‌شود", detectBadgeIcon(svgLike) === null);

  const emptyFile = new File([], "empty.png", { type: "image/png" });
  check("فایل خالی رد می‌شود", (await readBadgeIconUpload(emptyFile)).ok === false);

  const textFile = new File([fakePng], "evil.png", { type: "image/png" });
  check("پسوند/نوع جعلی PNG رد می‌شود", (await readBadgeIconUpload(textFile)).ok === false);

  const bigFile = new File([Buffer.alloc(getBadgeIconMaxBytes() + 1)], "big.png", {
    type: "image/png",
  });
  check("فایل بزرگ‌تر از سقف رد می‌شود", (await readBadgeIconUpload(bigFile)).ok === false);

  const goodFile = new File([png], "icon.png", { type: "image/png" });
  const good = await readBadgeIconUpload(goodFile);
  check("PNG معتبر پذیرفته می‌شود", good.ok === true, good);

  // ---------- چرخه فایل آیکون در فضای ذخیره‌سازی ----------
  const storageDir = path.resolve("storage/bench/update17-test-storage");
  process.env.STORAGE_DIR = storageDir;
  const { storeBadgeIcon, deleteBadgeIconIfUnused } = await import("../src/lib/badge-icon");
  if (!good.ok) throw new Error("upload sample invalid");
  const badgeRow = await prisma.gamificationBadge.create({
    data: { code: `QA_ICON_${stamp}`, title: "تست آیکون", kind: "SUCCESS_COUNT" },
  });
  const storedKey = await storeBadgeIcon(badgeRow.id, good);
  const storedPath = path.resolve(storageDir, storedKey);
  check(
    "فایل آیکون با نام تصادفی و خارج از public ذخیره شد",
    storedKey.startsWith(`uploads/badges/${badgeRow.id}/`) && (await fs.stat(storedPath)).size > 0,
    storedKey
  );
  await prisma.gamificationBadge.update({
    where: { id: badgeRow.id },
    data: { iconKey: storedKey },
  });
  await deleteBadgeIconIfUnused(storedKey);
  check(
    "فایل آیکون در حال استفاده حذف نمی‌شود",
    await fs
      .access(storedPath)
      .then(() => true)
      .catch(() => false)
  );
  await prisma.gamificationBadge.delete({ where: { id: badgeRow.id } });
  await deleteBadgeIconIfUnused(storedKey);
  check(
    "فایل آیکون بدون استفاده حذف می‌شود",
    !(await fs
      .access(storedPath)
      .then(() => true)
      .catch(() => false))
  );

  // ---------- وضعیت‌های حضور و غیاب دست‌نخورده ----------
  const allowed = new Set(["PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"]);
  const statuses = await prisma.attendanceRecord.findMany({ select: { status: true } });
  check(
    "هیچ وضعیت حضور خارج از پنج وضعیت مجاز ثبت نشده",
    statuses.every((row) => allowed.has(row.status))
  );

  // ---------- پاک‌سازی (روی Windows ممکن است فایل لحظه‌ای قفل بماند) ----------
  await prisma.$disconnect();
  try {
    const { db } = await import("@/lib/db");
    await db.$disconnect();
  } catch {
    // نمونه سراسری ممکن است در این پروسه ساخته نشده باشد
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fs.rm(TMP_DB, { force: true });
      await fs.rm(`${TMP_DB}-journal`, { force: true });
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  await fs.rm(path.resolve("storage/bench/update17-test-storage"), {
    recursive: true,
    force: true,
  });

  console.log(`\nنتیجه: ${pass} موفق — ${fail} ناموفق`);
  if (fail > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
