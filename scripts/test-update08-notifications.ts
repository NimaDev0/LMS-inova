/**
 * تست‌های واقعی مدیریت سراسری اعلان‌ها (آپدیت ۰۸)
 *
 * اجرا:  npm run test:notifications-global
 * این اسکریپت روی یک «کپی» از دیتابیس اجرا می‌شود (test-u08.db) تا داده واقعی
 * دست‌نخورده بماند. اپراتور اسکریپت را با DATABASE_URL="file:./test-u08.db" اجرا می‌کند.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, rmSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import {
  buildGlobalNotificationWhere,
  deleteGlobalNotifications,
  markGlobalNotificationsRead,
} from "../src/lib/notification-inbox";

/**
 * مرحله صفر: اجرای تست روی یک کپی از دیتابیس تا داده واقعی دست‌نخورده بماند.
 * این فایل خودش را در یک پروسه فرزند با DATABASE_URL کپی اجرا می‌کند.
 */
if (process.env.U08_TEST_DB !== "1") {
  const root = process.cwd();
  const source = path.join(root, "prisma", "dev.db");
  const target = path.join(root, "prisma", "test-u08.db");
  copyFileSync(source, target);
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", path.join("scripts", "test-update08-notifications.ts")],
    {
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: "file:./test-u08.db", U08_TEST_DB: "1" },
    }
  );
  rmSync(target, { force: true });
  process.exit(result.status ?? 1);
}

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

async function main() {
  const stamp = Date.now();
  const prefix = `test08:${stamp}`;

  const admin = await db.user.findFirst({ where: { role: "ADMIN", isActive: true } });
  const teacher = await db.user.findFirst({ where: { role: "TEACHER", isActive: true } });
  const student = await db.user.findFirst({ where: { role: "STUDENT", isActive: true } });
  if (!admin || !teacher || !student) throw new Error("کاربران پایه پیدا نشدند.");

  // ---------- شمارش داده‌های اصلی قبل از تست ----------
  const before = {
    tickets: await db.ticket.count(),
    ticketMessages: await db.ticketMessage.count(),
    sessions: await db.session.count(),
    attendance: await db.attendanceRecord.count(),
    assignments: await db.assignment.count(),
    schedule: await db.scheduleSlot.count(),
  };

  async function makeNote(
    userId: number,
    key: string,
    isRead: boolean,
    type = "TEST_GLOBAL"
  ) {
    return db.notification.create({
      data: {
        userId,
        type,
        title: `notice-${prefix}:${key}`,
        body: `body-${prefix}:${key}`,
        isRead,
        readAt: isRead ? new Date() : null,
        dedupeKey: `${prefix}:${key}`,
      },
    });
  }

  // ---------- ۱) حذف یک اعلان هنرجو / مدرس / ادمین ----------
  const s1 = await makeNote(student.id, "s1", false);
  const s2 = await makeNote(student.id, "s2", true);
  const t1 = await makeNote(teacher.id, "t1", false);
  const t2 = await makeNote(teacher.id, "t2", true);
  const a1 = await makeNote(admin.id, "a1", false);
  const a2 = await makeNote(admin.id, "a2", true);

  const delStudent = await deleteGlobalNotifications(admin.id, {
    scope: "selected",
    ids: [s1.id],
  });
  check("حذف یک اعلان هنرجو", delStudent.count === 1 && !delStudent.error, delStudent);
  check("اعلان هنرجو حذف شد", (await db.notification.count({ where: { dedupeKey: `${prefix}:s1` } })) === 0);

  const delTeacher = await deleteGlobalNotifications(admin.id, {
    scope: "selected",
    ids: [t1.id],
  });
  check("حذف یک اعلان مدرس", delTeacher.count === 1 && !delTeacher.error, delTeacher);

  const delAdmin = await deleteGlobalNotifications(admin.id, {
    scope: "selected",
    ids: [a1.id],
  });
  check("حذف یک اعلان ادمین", delAdmin.count === 1 && !delAdmin.error, delAdmin);

  check(
    "اعلان سایر نقش‌ها با حذف تکی دست‌نخورده ماند",
    (await db.notification.count({ where: { dedupeKey: { startsWith: `${prefix}:` } } })) === 3
  );

  // ---------- ۲) حذف چند اعلان از نقش‌های مختلف ----------
  const s3 = await makeNote(student.id, "s3", false);
  const t3 = await makeNote(teacher.id, "t3", false);
  const mixed = await deleteGlobalNotifications(admin.id, {
    scope: "selected",
    ids: [s3.id, t3.id],
  });
  check("حذف چند اعلان از نقش‌های مختلف", mixed.count === 2, mixed);

  // ---------- ۳) مستقل بودن وضعیت خوانده‌شدن کاربران ----------
  const s4 = await makeNote(student.id, "s4", false);
  const t4 = await makeNote(teacher.id, "t4", false);
  const marked = await markGlobalNotificationsRead(admin.id, [t4.id]);
  const [s4Row, t4Row] = await Promise.all([
    db.notification.findUnique({ where: { id: s4.id } }),
    db.notification.findUnique({ where: { id: t4.id } }),
  ]);
  check("علامت‌گذاری خوانده‌شده برای اعلان یک کاربر", marked.count === 1, marked);
  check("وضعیت خوانده‌شدن هر کاربر مستقل است", Boolean(t4Row?.isRead) && !s4Row?.isRead);
  check("زمان خوانده‌شدن ثبت می‌شود", Boolean(t4Row?.readAt));

  const markAgain = await markGlobalNotificationsRead(admin.id, [t4.id]);
  check("علامت‌گذاری تکراری، رکورد جدید تغییر نمی‌دهد", markAgain.count === 0 && Boolean(markAgain.error));

  // ---------- ۴) حذف تمام اعلان‌های خوانده‌نشده ----------
  const unreadBefore = await db.notification.count({ where: { isRead: false } });
  const readBefore = await db.notification.count({ where: { isRead: true } });
  const delUnread = await deleteGlobalNotifications(admin.id, { scope: "unread" });
  const unreadAfter = await db.notification.count({ where: { isRead: false } });
  const readAfter = await db.notification.count({ where: { isRead: true } });
  check(
    "حذف تمام اعلان‌های خوانده‌نشده",
    delUnread.count === unreadBefore && unreadAfter === 0 && !delUnread.error,
    { delUnread, unreadBefore, unreadAfter }
  );
  check("اعلان‌های خوانده‌شده باقی ماندند", readAfter === readBefore, { readBefore, readAfter });

  // ---------- ۵) حذف تمام اعلان‌های خوانده‌شده ----------
  const readRowsForPrefix = await db.notification.count({
    where: { dedupeKey: { startsWith: `${prefix}:read:` } },
  });
  const keep1 = await makeNote(student.id, "read:keep1", true);
  const keep2 = await makeNote(teacher.id, "read:keep2", true);
  const u1 = await makeNote(student.id, "u:keep", false);
  const delRead = await deleteGlobalNotifications(admin.id, { scope: "read" });
  check("حذف تمام اعلان‌های خوانده‌شده", delRead.count === readAfter + 2, {
    delRead,
    expected: readAfter + 2,
    readRowsForPrefix,
  });
  check(
    "اعلان‌های خوانده‌نشده پس از حذف خوانده‌شده‌ها سالم ماندند",
    (await db.notification.count({ where: { id: u1.id } })) === 1
  );
  check(
    "اعلان‌های حذف‌شده واقعاً از بین رفتند",
    (await db.notification.count({ where: { id: { in: [keep1.id, keep2.id] } } })) === 0
  );

  // ---------- ۶) نقش‌های غیرادمین ----------
  const denyTeacher = await deleteGlobalNotifications(teacher.id, { scope: "all" });
  const denyStudent = await deleteGlobalNotifications(student.id, { scope: "unread" });
  const denyMark = await markGlobalNotificationsRead(teacher.id, [u1.id]);
  check("مدرس اجازه حذف سراسری ندارد", Boolean(denyTeacher.error) && denyTeacher.count === 0);
  check("هنرجو اجازه حذف سراسری ندارد", Boolean(denyStudent.error) && denyStudent.count === 0);
  check("مدرس اجازه علامت‌گذاری سراسری ندارد", Boolean(denyMark.error) && denyMark.count === 0);
  check(
    "اعلان هنرجو پس از تلاش غیرمجاز سالم است",
    (await db.notification.count({ where: { id: u1.id } })) === 1
  );

  // ---------- ۷) اعتبارسنجی ورودی ----------
  const empty = await deleteGlobalNotifications(admin.id, { scope: "selected", ids: [] });
  const bogus = await deleteGlobalNotifications(admin.id, {
    scope: "selected",
    ids: [-5, 0, 3.5],
  });
  const badScope = await deleteGlobalNotifications(admin.id, { scope: "nope" as never });
  check("انتخاب خالی رد می‌شود", Boolean(empty.error));
  check("شناسه‌های نامعتبر رد می‌شوند", Boolean(bogus.error));
  check("نوع عملیات نامعتبر رد می‌شود", Boolean(badScope.error));

  // ---------- ۸) Audit Log ----------
  const audits = await db.auditLog.findMany({
    where: { action: "GLOBAL_NOTIFICATIONS_DELETED" },
    orderBy: { id: "desc" },
    take: 5,
  });
  check("Audit Log برای حذف سراسری ثبت شد", audits.length >= 3, audits.length);
  check(
    "ادمین اجراکننده در Audit ثبت شد",
    audits.every((row) => row.actorId === admin.id && row.actorName === admin.fullName)
  );
  check(
    "تعداد و دامنه حذف در Audit ثبت شد",
    audits.every((row) => row.details.includes("deleted") && row.details.includes("scope"))
  );
  check(
    "متن اعلان‌ها در Audit کپی نشده است",
    audits.every((row) => !row.details.includes("notice-") && !row.details.includes("body-"))
  );
  check(
    "Audit خوانده‌شدن گروهی ثبت شد",
    (await db.auditLog.count({ where: { action: "GLOBAL_NOTIFICATIONS_MARKED_READ" } })) >= 1
  );

  // ---------- ۹) سازنده شرط فیلتر ----------
  const whereRole = buildGlobalNotificationWhere({ role: "TEACHER" });
  const teacherOnly = await db.notification.findMany({ where: whereRole, include: { user: true } });
  check("فیلتر نقش فقط همان نقش را برمی‌گرداند", teacherOnly.every((n) => n.user.role === "TEACHER"));

  const whereText = buildGlobalNotificationWhere({ q: `notice-${prefix}:u` });
  const textMatches = await db.notification.findMany({ where: whereText, select: { id: true, title: true } });
  check("جست‌وجوی متن روی عنوان و متن کار می‌کند", textMatches.length === 1, textMatches);

  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const whereDate = buildGlobalNotificationWhere({ from: yesterday });
  check(
    "فیلتر تاریخ آینده نتیجه خالی می‌دهد",
    (await db.notification.count({
      where: buildGlobalNotificationWhere({ from: new Date(Date.now() + 24 * 60 * 60 * 1000) }),
    })) === 0
  );
  check(
    "فیلتر تاریخ گذشته شامل رکوردهای امروز است",
    (await db.notification.count({ where: whereDate })) >= 1
  );

  // ---------- ۱۰) حذف تمام اعلان‌ها ----------
  const allBefore = await db.notification.count();
  const delAll = await deleteGlobalNotifications(admin.id, { scope: "all" });
  check("حذف تمام اعلان‌ها با تأیید صریح", delAll.count === allBefore && !delAll.error, {
    delAll,
    allBefore,
  });
  check("جدول اعلان خالی شد", (await db.notification.count()) === 0);

  // ---------- ۱۱) داده‌های اصلی سامانه ----------
  const after = {
    tickets: await db.ticket.count(),
    ticketMessages: await db.ticketMessage.count(),
    sessions: await db.session.count(),
    attendance: await db.attendanceRecord.count(),
    assignments: await db.assignment.count(),
    schedule: await db.scheduleSlot.count(),
  };
  check("داده‌های اصلی سامانه حذف نشده‌اند", JSON.stringify(before) === JSON.stringify(after), {
    before,
    after,
  });

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.log("موارد ناموفق:", failures.join(" | "));
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error("خطای تست:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
