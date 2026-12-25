/**
 * تست‌های اعلان‌های پنل مدرس
 *
 *   npx tsx scripts/test-teacher-notifications.ts
 *
 * همه تست‌ها روی یک کپی موقت از prisma/dev.db اجرا می‌شوند تا داده واقعی
 * دست‌نخورده بماند. کپی در پایان حذف می‌شود.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, rmSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

if (process.env.TEACHER_NOTIF_TEST_DB !== "1") {
  const root = process.cwd();
  const source = path.join(root, "prisma", "dev.db");
  const target = path.join(root, "prisma", "test-teacher-notif.db");
  copyFileSync(source, target);
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", path.join("scripts", "test-teacher-notifications.ts")],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        DATABASE_URL: "file:./test-teacher-notif.db",
        TEACHER_NOTIF_TEST_DB: "1",
      },
    }
  );
  rmSync(target, { force: true });
  process.exit(result.status ?? 1);
}

import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { teacherGroupBroadcastDeleteSchema } from "../src/lib/validation";
import {
  TEACHER_BROADCAST_PAGE_SIZE,
  deleteGroupBroadcastsForTeacher,
  listGroupBroadcasts,
} from "../src/lib/group-notifications";
import {
  TEACHER_NOTIFICATION_PAGE_SIZE,
  listTeacherNotifications,
} from "../src/lib/teacher-notifications";

// tsx برای JSX در کامپوننت‌های بدون import از React از حالت کلاسیک استفاده می‌کند
(globalThis as unknown as { React?: typeof React }).React = React;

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
  const base = Date.now() - 5_000_000;

  async function makeUser(label: string, role: "ADMIN" | "TEACHER" | "STUDENT", isActive = true) {
    return db.user.create({
      data: {
        fullName: `تست اعلان ${label} ${stamp}`,
        username: `tnotif-${label}-${stamp}`,
        passwordHash: "test-only-not-a-real-hash",
        role,
        isActive,
      },
    });
  }

  const teacherA = await makeUser("teacher-a", "TEACHER");
  const teacherB = await makeUser("teacher-b", "TEACHER");
  const teacherEmpty = await makeUser("teacher-empty", "TEACHER");
  const teacherInactive = await makeUser("teacher-inactive", "TEACHER", false);
  const admin = await makeUser("admin", "ADMIN");
  const student = await makeUser("student", "STUDENT");

  // ---------- ۱) اعلان‌های شخصی: داده‌سازی ----------
  const personalTotal = 23;
  for (let i = 1; i <= personalTotal; i += 1) {
    await db.notification.create({
      data: {
        userId: teacherA.id,
        type: "TEST_TEACHER_PAGE",
        title: `notif-${stamp}-${i}`,
        body: `body-${stamp}-${i}`,
        href: `/teacher/test/${stamp}/${i}`,
        isRead: i % 3 === 0,
        readAt: i % 3 === 0 ? new Date() : null,
        dedupeKey: `test-teacher-notif:${stamp}:a:${i}`,
        createdAt: new Date(base + i * 1000),
      },
    });
  }
  for (let i = 1; i <= 2; i += 1) {
    await db.notification.create({
      data: {
        userId: teacherB.id,
        type: "TEST_TEACHER_PAGE",
        title: `notif-${stamp}-b-${i}`,
        body: "",
        isRead: false,
        dedupeKey: `test-teacher-notif:${stamp}:b:${i}`,
        createdAt: new Date(base + i * 1000),
      },
    });
  }
  // اعلان صندوق هنرجو — نباید تحت تأثیر حذف اعلان گروهی مدرس قرار گیرد
  const studentNotification = await db.notification.create({
    data: {
      userId: student.id,
      type: "GROUP_ANNOUNCEMENT",
      title: `student-keep-${stamp}`,
      body: "باید حفظ شود",
      isRead: false,
      dedupeKey: `test-teacher-notif:${stamp}:student`,
    },
  });

  // ---------- ۲) صفحه‌بندی اعلان‌های من ----------
  const inboxPage1 = await listTeacherNotifications({ teacherId: teacherA.id, page: 1 });
  check("اعلان‌های من: اندازه هر صفحه ۱۰ است", TEACHER_NOTIFICATION_PAGE_SIZE === 10);
  check(
    "اعلان‌های من: صفحه اول فقط ۱۰ اعلان برمی‌گرداند",
    inboxPage1.items.length === 10 && inboxPage1.totalPages === 3 && inboxPage1.page === 1,
    { count: inboxPage1.items.length, ...inboxPage1, items: undefined }
  );
  check("اعلان‌های من: شمار کل اعلان‌ها درست است", inboxPage1.total === personalTotal, inboxPage1.total);
  check(
    "اعلان‌های من: ترتیب نزولی و جدیدترین اعلان اول است",
    inboxPage1.items[0]?.title === `notif-${stamp}-${personalTotal}`
  );
  check(
    "اعلان‌های من: لینک و وضعیت خوانده‌شدن حفظ شده است",
    inboxPage1.items.some(
      (item) =>
        item.title === `notif-${stamp}-20` &&
        item.href === `/teacher/test/${stamp}/20` &&
        item.isRead === false
    ) &&
      inboxPage1.items.some(
        (item) =>
          item.title === `notif-${stamp}-18` &&
          item.isRead === true &&
          item.createdAt.getTime() === base + 18 * 1000
      )
  );
  check(
    "اعلان‌های من: شمار خوانده‌نشده‌ها درست است",
    inboxPage1.unread === personalTotal - Math.floor(personalTotal / 3),
    { unread: inboxPage1.unread }
  );

  const inboxPage2 = await listTeacherNotifications({ teacherId: teacherA.id, page: 2 });
  const inboxPage3 = await listTeacherNotifications({ teacherId: teacherA.id, page: 3 });
  check(
    "اعلان‌های من: صفحه دوم ۱۰ مورد و بدون هم‌پوشانی با صفحه اول",
    inboxPage2.items.length === 10 &&
      inboxPage2.items.every(
        (item) => !inboxPage1.items.some((first) => first.id === item.id)
      ) &&
      inboxPage2.items[0]?.title === `notif-${stamp}-13`,
    { count: inboxPage2.items.length, first: inboxPage2.items[0]?.title }
  );
  check(
    "اعلان‌های من: صفحه آخر ۳ مورد دارد",
    inboxPage3.items.length === 3 &&
      inboxPage3.items[0]?.title === `notif-${stamp}-3` &&
      inboxPage3.items[2]?.title === `notif-${stamp}-1`,
    { count: inboxPage3.items.length }
  );

  const inboxClamped = await listTeacherNotifications({ teacherId: teacherA.id, page: 99 });
  check(
    "اعلان‌های من: صفحه نامعتبر به آخرین صفحه معتبر محدود می‌شود",
    inboxClamped.page === 3 && inboxClamped.items.length === 3,
    { page: inboxClamped.page, count: inboxClamped.items.length }
  );
  const inboxZero = await listTeacherNotifications({ teacherId: teacherA.id, page: 0 });
  check("اعلان‌های من: صفحه صفر برابر صفحه اول است", inboxZero.page === 1);

  const inboxOtherTeacher = await listTeacherNotifications({ teacherId: teacherB.id, page: 1 });
  check(
    "اعلان‌های من: فقط اعلان‌های خود مدرس شمرده می‌شود",
    inboxOtherTeacher.total === 2 && inboxOtherTeacher.items.length === 2
  );

  const inboxEmpty = await listTeacherNotifications({ teacherId: teacherEmpty.id, page: 1 });
  check(
    "اعلان‌های من: حالت خالی بدون خطا",
    inboxEmpty.total === 0 &&
      inboxEmpty.items.length === 0 &&
      inboxEmpty.totalPages === 1 &&
      inboxEmpty.page === 1 &&
      inboxEmpty.unread === 0,
    { ...inboxEmpty, items: undefined }
  );

  // ---------- ۳) اعلان‌های گروهی ارسال‌شده: داده‌سازی ----------
  let broadcastSeq = 0;
  async function makeBroadcast(
    actor: { id: number; fullName: string },
    title: string,
    createdAt: Date
  ) {
    broadcastSeq += 1;
    const requestId = `test-broadcast-${stamp}-${broadcastSeq}`;
    return db.auditLog.create({
      data: {
        actorId: actor.id,
        actorName: actor.fullName,
        action: "GROUP_NOTIFICATION_SENT",
        entityType: "NotificationBroadcast",
        entityId: null,
        details: JSON.stringify({
          title,
          body: `متن ${title}`,
          courseId: null,
          groupIds: [],
          groupCodes: [],
          recipients: broadcastSeq,
          requestId,
        }),
        createdAt,
      },
    });
  }

  const ownBroadcasts = [];
  for (let i = 1; i <= 14; i += 1) {
    ownBroadcasts.push(
      await makeBroadcast(teacherA, `اعلان A ${i}`, new Date(base + i * 1000))
    );
  }
  const otherBroadcasts = [];
  for (let i = 1; i <= 2; i += 1) {
    otherBroadcasts.push(
      await makeBroadcast(teacherB, `اعلان B ${i}`, new Date(base + i * 1000))
    );
  }
  const inactiveBroadcast = await makeBroadcast(
    teacherInactive,
    "اعلان مدرس غیرفعال",
    new Date(base + 30_000)
  );

  // ---------- ۴) صفحه‌بندی اعلان‌های گروهی ارسال‌شده ----------
  const bPage1 = await listGroupBroadcasts({
    actorId: teacherA.id,
    page: 1,
    pageSize: TEACHER_BROADCAST_PAGE_SIZE,
  });
  check("اعلان‌های گروهی: اندازه هر صفحه ۶ است", TEACHER_BROADCAST_PAGE_SIZE === 6);
  check(
    "اعلان‌های گروهی: صفحه اول حداکثر ۶ مورد و شمار کل ۱۴",
    bPage1.rows.length === 6 && bPage1.total === 14 && bPage1.totalPages === 3 && bPage1.page === 1,
    { count: bPage1.rows.length, total: bPage1.total, totalPages: bPage1.totalPages }
  );
  check(
    "اعلان‌های گروهی: جدیدترین اعلان اول است",
    bPage1.rows[0]?.title === "اعلان A 14" && bPage1.rows[5]?.title === "اعلان A 9",
    bPage1.rows.map((row) => row.title)
  );
  check(
    "اعلان‌های گروهی: فقط اعلان‌های مدرس خودش برگردانده می‌شود",
    bPage1.rows.every((row) => !row.title.startsWith("اعلان B")),
    bPage1.rows.map((row) => row.title)
  );

  const bPage2 = await listGroupBroadcasts({
    actorId: teacherA.id,
    page: 2,
    pageSize: TEACHER_BROADCAST_PAGE_SIZE,
  });
  const bPage3 = await listGroupBroadcasts({
    actorId: teacherA.id,
    page: 3,
    pageSize: TEACHER_BROADCAST_PAGE_SIZE,
  });
  check(
    "اعلان‌های گروهی: صفحه دوم ۶ مورد بدون هم‌پوشانی",
    bPage2.rows.length === 6 &&
      bPage2.rows[0]?.title === "اعلان A 8" &&
      bPage2.rows[5]?.title === "اعلان A 3" &&
      bPage2.rows.every(
        (row) => !bPage1.rows.some((first) => first.id === row.id)
      ),
    { count: bPage2.rows.length, titles: bPage2.rows.map((row) => row.title) }
  );
  check(
    "اعلان‌های گروهی: صفحه آخر ۲ مورد دارد",
    bPage3.rows.length === 2 &&
      bPage3.rows[0]?.title === "اعلان A 2" &&
      bPage3.rows[1]?.title === "اعلان A 1",
    bPage3.rows.map((row) => row.title)
  );

  const bClamped = await listGroupBroadcasts({
    actorId: teacherA.id,
    page: 99,
    pageSize: TEACHER_BROADCAST_PAGE_SIZE,
  });
  check(
    "اعلان‌های گروهی: صفحه نامعتبر به آخرین صفحه معتبر محدود می‌شود",
    bClamped.page === 3 && bClamped.rows.length === 2,
    { page: bClamped.page, count: bClamped.rows.length }
  );

  const bEmpty = await listGroupBroadcasts({
    actorId: teacherEmpty.id,
    page: 1,
    pageSize: TEACHER_BROADCAST_PAGE_SIZE,
  });
  check(
    "اعلان‌های گروهی: حالت خالی",
    bEmpty.total === 0 &&
      bEmpty.rows.length === 0 &&
      bEmpty.totalPages === 1 &&
      bEmpty.page === 1,
    { ...bEmpty, rows: undefined }
  );

  // ---------- ۵) اعتبارسنجی ورودی حذف ----------
  check(
    "اعتبارسنجی: انتخاب خالی رد می‌شود",
    !teacherGroupBroadcastDeleteSchema.safeParse({ ids: [] }).success
  );
  check(
    "اعتبارسنجی: شناسه نامعتبر رد می‌شود",
    !teacherGroupBroadcastDeleteSchema.safeParse({ ids: [-1, 0, 2.5, "3"] }).success
  );
  check(
    "اعتبارسنجی: بیش از ۱۰۰ شناسه رد می‌شود",
    !teacherGroupBroadcastDeleteSchema.safeParse({
      ids: Array.from({ length: 101 }, (_, index) => index + 1),
    }).success
  );
  check(
    "اعتبارسنجی: ورودی درست پذیرفته می‌شود",
    teacherGroupBroadcastDeleteSchema.safeParse({ ids: [1, 2] }).success
  );

  // ---------- ۶) حذف تکی ----------
  const singleTarget = ownBroadcasts[13];
  const singleResult = await deleteGroupBroadcastsForTeacher(teacherA.id, [
    singleTarget.id,
  ]);
  check(
    "حذف تکی: مدرس اعلان گروهی خودش را حذف می‌کند",
    singleResult.ok && singleResult.count === 1 && singleResult.total === 13 && singleResult.totalPages === 3,
    singleResult
  );
  check(
    "حذف تکی: رکورد از فهرست ارسال‌ها حذف شد",
    (await db.auditLog.count({ where: { id: singleTarget.id } })) === 0
  );
  check(
    "حذف تکی: Audit حذف ثبت شد",
    (await db.auditLog.count({
      where: { action: "GROUP_NOTIFICATION_DELETED", actorId: teacherA.id },
    })) === 1
  );
  check(
    "حذف تکی: اعلان صندوق هنرجو دست‌نخورده ماند",
    (await db.notification.count({ where: { id: studentNotification.id } })) === 1
  );

  // ---------- ۷) جلوگیری از حذف اعلان مدرس دیگر ----------
  const otherTarget = otherBroadcasts[1];
  const crossResult = await deleteGroupBroadcastsForTeacher(teacherA.id, [
    otherTarget.id,
  ]);
  check(
    "امنیت: مدرس نمی‌تواند با دستکاری ID اعلان مدرس دیگر را حذف کند",
    !crossResult.ok && Boolean(crossResult.error),
    crossResult
  );
  check(
    "امنیت: اعلان مدرس دیگر پس از تلاش غیرمجاز سالم است",
    (await db.auditLog.count({ where: { id: otherTarget.id } })) === 1
  );

  const studentAttempt = await deleteGroupBroadcastsForTeacher(student.id, [
    ownBroadcasts[0].id,
  ]);
  const adminAttempt = await deleteGroupBroadcastsForTeacher(admin.id, [
    ownBroadcasts[0].id,
  ]);
  const inactiveAttempt = await deleteGroupBroadcastsForTeacher(teacherInactive.id, [
    inactiveBroadcast.id,
  ]);
  check("امنیت: هنرجو اجازه حذف ندارد", !studentAttempt.ok);
  check("امنیت: ادمین از این مسیر اجازه حذف ندارد", !adminAttempt.ok);
  check("امنیت: مدرس غیرفعال اجازه حذف ندارد", !inactiveAttempt.ok);
  check(
    "امنیت: اعلان پس از تلاش‌های غیرمجاز سالم است",
    (await db.auditLog.count({
      where: { id: { in: [ownBroadcasts[0].id, inactiveBroadcast.id] } },
    })) === 2
  );

  const bogusIds = await deleteGroupBroadcastsForTeacher(teacherA.id, [-1, 0, 2.5]);
  const tooManyIds = await deleteGroupBroadcastsForTeacher(
    teacherA.id,
    Array.from({ length: 101 }, (_, index) => index + 1)
  );
  check("اعتبارسنجی لایه داده: شناسه‌های نامعتبر رد می‌شوند", !bogusIds.ok);
  check("اعتبارسنجی لایه داده: بیش از ۱۰۰ شناسه رد می‌شود", !tooManyIds.ok);

  // ---------- ۸) حذف دسته‌جمعی ----------
  const bulkOwn = ownBroadcasts.slice(0, 3); // سه اعلان متعلق به خود مدرس
  const bulkResult = await deleteGroupBroadcastsForTeacher(teacherA.id, [
    ...bulkOwn.map((row) => row.id),
    otherTarget.id, // تلاش برای حذف اعلان مدرس دیگر در همان درخواست
  ]);
  check(
    "حذف گروهی: فقط اعلان‌های متعلق به همان مدرس حذف می‌شوند",
    bulkResult.ok && bulkResult.count === 3 && bulkResult.total === 10 && bulkResult.totalPages === 2,
    bulkResult
  );
  check(
    "حذف گروهی: ID مدرس دیگر در همان درخواست نادیده گرفته شد",
    (await db.auditLog.count({ where: { id: otherTarget.id } })) === 1 &&
      (await db.auditLog.count({
        where: { id: { in: bulkOwn.map((row) => row.id) } },
      })) === 0
  );

  const afterBulkPage2 = await listGroupBroadcasts({
    actorId: teacherA.id,
    page: 2,
    pageSize: TEACHER_BROADCAST_PAGE_SIZE,
  });
  const afterBulkPage99 = await listGroupBroadcasts({
    actorId: teacherA.id,
    page: 99,
    pageSize: TEACHER_BROADCAST_PAGE_SIZE,
  });
  check(
    "حذف گروهی: صفحه دوم پس از حذف ۴ مورد دارد و شمار صفحات به‌روز است",
    afterBulkPage2.rows.length === 4 &&
      afterBulkPage2.total === 10 &&
      afterBulkPage2.totalPages === 2 &&
      afterBulkPage2.page === 2,
    {
      count: afterBulkPage2.rows.length,
      total: afterBulkPage2.total,
      totalPages: afterBulkPage2.totalPages,
      page: afterBulkPage2.page,
    }
  );
  check(
    "حذف گروهی: صفحه ۹۹ پس از حذف به صفحه ۲ محدود می‌شود",
    afterBulkPage99.page === 2 && afterBulkPage99.rows.length === 4
  );

  // ---------- ۹) حذف همه و نامعتبر شدن صفحه ----------
  const remainingRows = await db.auditLog.findMany({
    where: { action: "GROUP_NOTIFICATION_SENT", actorId: teacherA.id },
    select: { id: true },
  });
  const deleteRest = await deleteGroupBroadcastsForTeacher(
    teacherA.id,
    remainingRows.map((row) => row.id)
  );
  check(
    "حذف گروهی: حذف همه اعلان‌های مدرس، شمار صفحات را به ۱ می‌رساند",
    deleteRest.ok && deleteRest.count === 10 && deleteRest.total === 0 && deleteRest.totalPages === 1,
    deleteRest
  );
  const afterAll = await listGroupBroadcasts({
    actorId: teacherA.id,
    page: 2,
    pageSize: TEACHER_BROADCAST_PAGE_SIZE,
  });
  check(
    "حذف گروهی: پس از حذف همه، صفحه نامعتبر به صفحه ۱ با فهرست خالی برمی‌گردد",
    afterAll.page === 1 && afterAll.total === 0 && afterAll.totalPages === 1 && afterAll.rows.length === 0,
    { ...afterAll, rows: undefined }
  );
  const repeatDelete = await deleteGroupBroadcastsForTeacher(teacherA.id, [
    singleTarget.id,
  ]);
  check("حذف تکی: حذف دوباره همان اعلان خطای مناسب می‌دهد", !repeatDelete.ok);
  check(
    "حذف: اعلان مدرس دیگر همچنان سالم است",
    (await db.auditLog.count({
      where: { id: otherTarget.id, actorId: teacherB.id },
    })) === 1
  );

  // ---------- ۱۰) نمایش صفحه‌بندی (ServerPagination) ----------
  const { ServerPagination } = await import("../src/components/shared/server-pagination");
  const inboxPaginationHtml = renderToStaticMarkup(
    createElement(ServerPagination, {
      basePath: "/teacher/notifications",
      params: { broadcastPage: "2" },
      page: 2,
      totalPages: 3,
      total: personalTotal,
      pageSize: TEACHER_NOTIFICATION_PAGE_SIZE,
      itemLabel: "اعلان",
      ariaLabel: "صفحه‌بندی اعلان‌های من",
    })
  );
  check(
    "نمایش صفحه‌بندی اعلان‌های من: شماره صفحه و تعداد کل",
    inboxPaginationHtml.includes("صفحه ۲ از ۳") &&
      inboxPaginationHtml.includes("از ۲۳ اعلان"),
    inboxPaginationHtml.slice(0, 300)
  );
  check(
    "نمایش صفحه‌بندی اعلان‌های من: لینک صفحه قبل و بعد با حفظ پارامتر دیگر",
    inboxPaginationHtml.includes('aria-label="صفحه بعد"') &&
      inboxPaginationHtml.includes('aria-label="صفحه قبل"') &&
      inboxPaginationHtml.includes("/teacher/notifications?broadcastPage=2&amp;page=3") &&
      inboxPaginationHtml.includes("/teacher/notifications?broadcastPage=2"),
    inboxPaginationHtml.slice(0, 600)
  );

  const broadcastPaginationHtml = renderToStaticMarkup(
    createElement(ServerPagination, {
      basePath: "/teacher/notifications",
      params: { page: "2" },
      page: 1,
      totalPages: 3,
      total: 14,
      pageSize: TEACHER_BROADCAST_PAGE_SIZE,
      pageParam: "broadcastPage",
      itemLabel: "ارسال",
      ariaLabel: "صفحه‌بندی اعلان‌های گروهی ارسال‌شده",
    })
  );
  check(
    "نمایش صفحه‌بندی اعلان‌های گروهی: شماره صفحه، تعداد کل و لینک صفحه بعد",
    broadcastPaginationHtml.includes("صفحه ۱ از ۳") &&
      broadcastPaginationHtml.includes("از ۱۴ ارسال") &&
      broadcastPaginationHtml.includes("/teacher/notifications?page=2&amp;broadcastPage=2") &&
      broadcastPaginationHtml.includes('aria-disabled="true"'),
    broadcastPaginationHtml.slice(0, 600)
  );

  const singlePageHtml = renderToStaticMarkup(
    createElement(ServerPagination, {
      basePath: "/teacher/notifications",
      params: {},
      page: 1,
      totalPages: 1,
      total: 6,
      pageSize: TEACHER_BROADCAST_PAGE_SIZE,
      pageParam: "broadcastPage",
      itemLabel: "ارسال",
    })
  );
  check(
    "نمایش صفحه‌بندی: با ۶ اعلان گروهی (یک صفحه) نمایش داده نمی‌شود",
    singlePageHtml === ""
  );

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
