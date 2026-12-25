/**
 * تست‌های اعلان‌های پنل هنرجو (/dashboard/notifications)
 *
 *   npx tsx scripts/test-student-notifications.ts
 *   npm run test:student-notifications
 *
 * همه تست‌ها روی یک کپی موقت از prisma/dev.db اجرا می‌شوند تا داده واقعی
 * دست‌نخورده بماند. کپی در پایان حذف می‌شود.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, rmSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

if (process.env.STUDENT_NOTIF_TEST_DB !== "1") {
  const root = process.cwd();
  const source = path.join(root, "prisma", "dev.db");
  const target = path.join(root, "prisma", "test-student-notif.db");
  copyFileSync(source, target);
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", path.join("scripts", "test-student-notifications.ts")],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        DATABASE_URL: "file:./test-student-notif.db",
        STUDENT_NOTIF_TEST_DB: "1",
      },
    }
  );
  rmSync(target, { force: true });
  process.exit(result.status ?? 1);
}

import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import {
  STUDENT_NOTIFICATION_PAGE_SIZE,
  listStudentNotifications,
} from "../src/lib/student-notifications";
import { parseServerPage } from "../src/lib/pagination";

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
  let seq = 0;

  async function makeUser(label: string, role: "ADMIN" | "TEACHER" | "STUDENT") {
    return db.user.create({
      data: {
        fullName: `تست اعلان هنرجو ${label} ${stamp}`,
        username: `snotif-${label}-${stamp}`,
        passwordHash: "test-only-not-a-real-hash",
        role,
        isActive: true,
      },
    });
  }

  async function seedNotifications(studentId: number, count: number, label: string) {
    const rows = [];
    for (let i = 1; i <= count; i += 1) {
      seq += 1;
      rows.push(
        await db.notification.create({
          data: {
            userId: studentId,
            type: "TEST_STUDENT_PAGE",
            title: `snotif-${label}-${stamp}-${i}`,
            body: `body-${stamp}-${i}`,
            href: `/dashboard/test/${stamp}/${i}`,
            isRead: i % 3 === 0,
            readAt: i % 3 === 0 ? new Date() : null,
            dedupeKey: `test-student-notif:${stamp}:${label}:${seq}`,
            createdAt: new Date(base + i * 1000),
          },
        })
      );
    }
    return rows;
  }

  const sEmpty = await makeUser("empty", "STUDENT");
  const sOne = await makeUser("one", "STUDENT");
  const sSix = await makeUser("six", "STUDENT");
  const sSeven = await makeUser("seven", "STUDENT");
  const sMany = await makeUser("many", "STUDENT");
  const sOther = await makeUser("other", "STUDENT");
  const teacher = await makeUser("teacher", "TEACHER");

  // ---------- ۱) داده‌سازی ----------
  await seedNotifications(sOne.id, 1, "one");
  await seedNotifications(sSix.id, 6, "six");
  const sevenRows = await seedNotifications(sSeven.id, 7, "seven");
  const manyRows = await seedNotifications(sMany.id, 19, "many");
  await seedNotifications(sOther.id, 3, "other");
  // اعلان‌های یک مدرس — نباید در صندوق هیچ هنرجویی دیده شوند
  await db.notification.create({
    data: {
      userId: teacher.id,
      type: "TEST_STUDENT_PAGE",
      title: `teacher-private-${stamp}`,
      dedupeKey: `test-student-notif:${stamp}:teacher`,
      createdAt: new Date(base + 90_000),
    },
  });

  // گروه و دوره برای برچسب «دوره - گروه»
  const course = await db.course.create({
    data: { title: `دوره تست اعلان هنرجو ${stamp}`, isActive: true },
  });
  const groupA = await db.courseGroup.create({
    data: { courseId: course.id, letter: "A", term: 1, code: "A1", isActive: true },
  });
  const groupB = await db.courseGroup.create({
    data: { courseId: course.id, letter: "B", term: 1, code: "B1", isActive: true },
  });
  // جدیدترین اعلان هنرجوی ۷ در صفحه ۱ (گروه A)، قدیمی‌ترین در صفحه ۲ (گروه B)
  await db.notification.update({
    where: { id: sevenRows[6].id },
    data: { groupId: groupA.id, type: "GROUP_ANNOUNCEMENT" },
  });
  await db.notification.update({
    where: { id: sevenRows[0].id },
    data: { groupId: groupB.id, type: "GROUP_ANNOUNCEMENT" },
  });

  check("اندازه هر صفحه ۶ اعلان است", STUDENT_NOTIFICATION_PAGE_SIZE === 6);

  // ---------- ۲) حالت‌های ۰، ۱، ۶، ۷ ----------
  const rEmpty = await listStudentNotifications({ studentId: sEmpty.id, page: 1 });
  check(
    "۰ اعلان: حالت خالی بدون خطا",
    rEmpty.total === 0 &&
      rEmpty.items.length === 0 &&
      rEmpty.totalPages === 1 &&
      rEmpty.page === 1 &&
      rEmpty.unread === 0,
    { ...rEmpty, items: undefined }
  );

  const rOne = await listStudentNotifications({ studentId: sOne.id, page: 1 });
  check(
    "۱ اعلان: یک صفحه با ۱ مورد",
    rOne.total === 1 &&
      rOne.items.length === 1 &&
      rOne.totalPages === 1 &&
      rOne.page === 1 &&
      rOne.unread === 1,
    { ...rOne, items: undefined }
  );

  const rSix = await listStudentNotifications({ studentId: sSix.id, page: 1 });
  check(
    "۶ اعلان: یک صفحه با ۶ مورد",
    rSix.total === 6 &&
      rSix.items.length === 6 &&
      rSix.totalPages === 1 &&
      rSix.page === 1,
    { ...rSix, items: undefined }
  );

  const rSevenPage1 = await listStudentNotifications({ studentId: sSeven.id, page: 1 });
  const rSevenPage2 = await listStudentNotifications({ studentId: sSeven.id, page: 2 });
  check(
    "۷ اعلان: صفحه‌بندی فعال می‌شود (۲ صفحه)",
    rSevenPage1.total === 7 &&
      rSevenPage1.totalPages === 2 &&
      rSevenPage1.page === 1 &&
      rSevenPage1.items.length === 6 &&
      rSevenPage2.items.length === 1 &&
      rSevenPage2.page === 2,
    {
      p1: rSevenPage1.items.length,
      p2: rSevenPage2.items.length,
      totalPages: rSevenPage1.totalPages,
    }
  );
  check(
    "۷ اعلان: ترتیب نزولی و بدون هم‌پوشانی بین دو صفحه",
    rSevenPage1.items[0]?.title === `snotif-seven-${stamp}-7` &&
      rSevenPage2.items[0]?.title === `snotif-seven-${stamp}-1` &&
      rSevenPage2.items.every(
        (item) => !rSevenPage1.items.some((first) => first.id === item.id)
      ),
    {
      p1First: rSevenPage1.items[0]?.title,
      p2First: rSevenPage2.items[0]?.title,
    }
  );

  // ---------- ۳) تعداد زیاد: صفحه اول، میانی، آخر ----------
  const manyPage1 = await listStudentNotifications({ studentId: sMany.id, page: 1 });
  const manyPage2 = await listStudentNotifications({ studentId: sMany.id, page: 2 });
  const manyPage3 = await listStudentNotifications({ studentId: sMany.id, page: 3 });
  const manyPage4 = await listStudentNotifications({ studentId: sMany.id, page: 4 });

  check(
    "۱۹ اعلان: تعداد کل، تعداد صفحات و شمار خوانده‌نشده‌ها درست است",
    manyPage1.total === 19 &&
      manyPage1.totalPages === 4 &&
      manyPage1.page === 1 &&
      manyPage1.unread === 19 - Math.floor(19 / 3),
    { total: manyPage1.total, totalPages: manyPage1.totalPages, unread: manyPage1.unread }
  );
  check(
    "۱۹ اعلان: هر صفحه حداکثر ۶ مورد برمی‌گرداند (دریافت تکه‌ای)",
    [manyPage1, manyPage2, manyPage3, manyPage4].every(
      (result) => result.items.length <= 6
    ) && manyPage1.items.length === 6 && manyPage2.items.length === 6 && manyPage3.items.length === 6,
    [manyPage1, manyPage2, manyPage3, manyPage4].map((r) => r.items.length)
  );
  check(
    "صفحه اول: جدیدترین ۶ اعلان",
    manyPage1.items[0]?.title === `snotif-many-${stamp}-19` &&
      manyPage1.items[5]?.title === `snotif-many-${stamp}-14`,
    manyPage1.items.map((item) => item.title)
  );
  check(
    "صفحه میانی (۲): ۶ اعلان بعدی",
    manyPage2.page === 2 &&
      manyPage2.items[0]?.title === `snotif-many-${stamp}-13` &&
      manyPage2.items[5]?.title === `snotif-many-${stamp}-8`,
    manyPage2.items.map((item) => item.title)
  );
  check(
    "صفحه میانی (۳): ۶ اعلان بعدی",
    manyPage3.page === 3 &&
      manyPage3.items[0]?.title === `snotif-many-${stamp}-7` &&
      manyPage3.items[5]?.title === `snotif-many-${stamp}-2`,
    manyPage3.items.map((item) => item.title)
  );
  check(
    "صفحه آخر: فقط ۱ مورد باقی‌مانده",
    manyPage4.page === 4 &&
      manyPage4.items.length === 1 &&
      manyPage4.items[0]?.title === `snotif-many-${stamp}-1`,
    { count: manyPage4.items.length, page: manyPage4.page }
  );
  const allManyIds = new Set(
    [...manyPage1.items, ...manyPage2.items, ...manyPage3.items, ...manyPage4.items].map(
      (item) => item.id
    )
  );
  check("چهار صفحه با هم ۱۹ اعلان یکتا و بدون تکرار می‌دهند", allManyIds.size === 19);

  // وضعیت خوانده‌شدن، لینک مقصد و برچسب گروه حفظ شده است
  const readItem = manyPage1.items.find((item) => item.title === `snotif-many-${stamp}-18`);
  const unreadItem = manyPage1.items.find((item) => item.title === `snotif-many-${stamp}-17`);
  check(
    "وضعیت خوانده‌شدن، لینک مقصد و زمان ایجاد حفظ شده است",
    readItem?.isRead === true &&
      readItem?.href === `/dashboard/test/${stamp}/18` &&
      readItem?.createdAt.getTime() === base + 18 * 1000 &&
      unreadItem?.isRead === false &&
      unreadItem?.href === `/dashboard/test/${stamp}/17`,
    { readItem, unreadItem }
  );
  check(
    "برچسب «دوره - گروه» فقط برای اعلان گروهی و درست است",
    rSevenPage1.items[0]?.contextLabel === `دوره تست اعلان هنرجو ${stamp} - A1` &&
      rSevenPage1.items[1]?.contextLabel === null &&
      rSevenPage2.items[0]?.contextLabel === `دوره تست اعلان هنرجو ${stamp} - B1` &&
      manyPage1.items.every((item) => item.contextLabel === null),
    {
      p1First: rSevenPage1.items[0]?.contextLabel,
      p2First: rSevenPage2.items[0]?.contextLabel,
    }
  );

  // ---------- ۴) صفحه نامعتبر و پارامتر URL ----------
  const clampedHigh = await listStudentNotifications({ studentId: sMany.id, page: 9999 });
  const clampedZero = await listStudentNotifications({ studentId: sMany.id, page: 0 });
  const clampedNegative = await listStudentNotifications({ studentId: sMany.id, page: -3 });
  check(
    "صفحه بزرگ‌تر از آخرین صفحه به آخرین صفحه محدود می‌شود",
    clampedHigh.page === 4 && clampedHigh.items.length === 1 && clampedHigh.total === 19,
    { page: clampedHigh.page, count: clampedHigh.items.length }
  );
  check(
    "صفحه صفر یا منفی برابر صفحه اول است",
    clampedZero.page === 1 && clampedNegative.page === 1 && clampedZero.items.length === 6
  );
  check(
    "پارامتر URL نامعتبر به صفحه ۱ تبدیل می‌شود",
    parseServerPage(undefined) === 1 &&
      parseServerPage("abc") === 1 &&
      parseServerPage("1.5") === 1 &&
      parseServerPage("-2") === 1 &&
      parseServerPage("3") === 3,
    {
      undef: parseServerPage(undefined),
      abc: parseServerPage("abc"),
      "1.5": parseServerPage("1.5"),
      "-2": parseServerPage("-2"),
      3: parseServerPage("3"),
    }
  );

  // ---------- ۵) جداسازی اعلان‌های هنرجویان ----------
  const otherResult = await listStudentNotifications({ studentId: sOther.id, page: 1 });
  check(
    "جداسازی: هنرجوی دیگر فقط اعلان‌های خودش را می‌بیند",
    otherResult.total === 3 &&
      otherResult.items.length === 3 &&
      otherResult.items.every((item) => item.title.startsWith(`snotif-other-${stamp}-`)) &&
      otherResult.items.every((item) => !allManyIds.has(item.id)),
    otherResult.items.map((item) => item.title)
  );
  check(
    "جداسازی: اعلان‌های هنرجوی دیگر و مدرس در صندوق این هنرجو نیست",
    manyPage1.total === 19 &&
      [...manyPage1.items, ...manyPage4.items].every(
        (item) =>
          item.title.startsWith(`snotif-many-${stamp}-`) &&
          !item.title.startsWith("teacher-private")
      )
  );
  const teacherResult = await listStudentNotifications({ studentId: teacher.id, page: 1 });
  check(
    "جداسازی: هر کاربر فقط اعلان‌های userId خودش را می‌بیند",
    teacherResult.total === 1 && teacherResult.items[0]?.title === `teacher-private-${stamp}`
  );

  // ---------- ۶) به‌روزرسانی خوانده‌شدن و صفحه ----------
  const beforeRead = await listStudentNotifications({ studentId: sMany.id, page: 1 });
  const targetUnread = manyPage1.items.find((item) => !item.isRead)!;
  await db.notification.update({
    where: { id: targetUnread.id },
    data: { isRead: true, readAt: new Date() },
  });
  const afterRead = await listStudentNotifications({ studentId: sMany.id, page: 1 });
  check(
    "با خوانده‌شدن یک اعلان، شمارنده خوانده‌نشده‌ها یک واحد کم می‌شود",
    afterRead.unread === beforeRead.unread - 1 &&
      afterRead.total === beforeRead.total &&
      afterRead.items.find((item) => item.id === targetUnread.id)?.isRead === true,
    { before: beforeRead.unread, after: afterRead.unread }
  );

  // حذف ۷ اعلان (شبیه‌سازی حذف از صندوق) → صفحه ۳ نامعتبر می‌شود
  const toDelete = manyRows.slice(0, 7).map((row) => row.id);
  await db.notification.deleteMany({ where: { id: { in: toDelete }, userId: sMany.id } });
  const afterDeletePage3 = await listStudentNotifications({ studentId: sMany.id, page: 3 });
  const afterDeletePage2 = await listStudentNotifications({ studentId: sMany.id, page: 2 });
  check(
    "پس از حذف اعلان‌ها، تعداد صفحات و صفحه نامعتبر درست به‌روز می‌شود",
    afterDeletePage3.total === 12 &&
      afterDeletePage3.totalPages === 2 &&
      afterDeletePage3.page === 2 &&
      afterDeletePage3.items.length === 6 &&
      afterDeletePage2.page === 2 &&
      afterDeletePage2.items.length === 6,
    {
      total: afterDeletePage3.total,
      totalPages: afterDeletePage3.totalPages,
      page: afterDeletePage3.page,
      count: afterDeletePage3.items.length,
    }
  );
  check(
    "پس از حذف، اعلان‌های هنرجوی دیگر دست‌نخورده است",
    (await listStudentNotifications({ studentId: sOther.id, page: 1 })).total === 3
  );

  // ---------- ۷) نمایش صفحه‌بندی (ServerPagination) ----------
  const { ServerPagination } = await import("../src/components/shared/server-pagination");

  const sevenHtml = renderToStaticMarkup(
    createElement(ServerPagination, {
      basePath: "/dashboard/notifications",
      params: {},
      page: 1,
      totalPages: 2,
      total: 7,
      pageSize: STUDENT_NOTIFICATION_PAGE_SIZE,
      itemLabel: "اعلان",
      ariaLabel: "صفحه‌بندی اعلان‌های من",
    })
  );
  check(
    "نمایش ۷ اعلان: شماره صفحه، تعداد کل و دکمه صفحه بعد",
    sevenHtml.includes("نمایش ۱ تا ۶ از ۷ اعلان — صفحه ۱ از ۲") &&
      sevenHtml.includes('aria-label="صفحه بعد"') &&
      sevenHtml.includes('href="/dashboard/notifications?page=2"') &&
      sevenHtml.includes('aria-disabled="true"') &&
      sevenHtml.includes('aria-current="page"'),
    sevenHtml.slice(0, 700)
  );

  const middleHtml = renderToStaticMarkup(
    createElement(ServerPagination, {
      basePath: "/dashboard/notifications",
      params: {},
      page: 2,
      totalPages: 4,
      total: 19,
      pageSize: STUDENT_NOTIFICATION_PAGE_SIZE,
      itemLabel: "اعلان",
      ariaLabel: "صفحه‌بندی اعلان‌های من",
    })
  );
  check(
    "نمایش صفحه میانی: دکمه‌های قبل و بعد و شماره صفحات",
    middleHtml.includes("صفحه ۲ از ۴") &&
      middleHtml.includes("از ۱۹ اعلان") &&
      middleHtml.includes('aria-label="صفحه قبل"') &&
      middleHtml.includes('aria-label="صفحه بعد"') &&
      middleHtml.includes('href="/dashboard/notifications?page=3"') &&
      middleHtml.includes('href="/dashboard/notifications"') && // صفحه ۱ بدون پارامتر
      middleHtml.includes('aria-label="صفحه ۴"') &&
      middleHtml.includes('aria-label="صفحه ۳"'),
    middleHtml.slice(0, 900)
  );

  const lastHtml = renderToStaticMarkup(
    createElement(ServerPagination, {
      basePath: "/dashboard/notifications",
      params: {},
      page: 4,
      totalPages: 4,
      total: 19,
      pageSize: STUDENT_NOTIFICATION_PAGE_SIZE,
      itemLabel: "اعلان",
    })
  );
  check(
    "نمایش صفحه آخر: دکمه بعد غیرفعال و لینک صفحه قبل فعال است",
    lastHtml.includes("صفحه ۴ از ۴") &&
      lastHtml.includes('href="/dashboard/notifications?page=3"') &&
      lastHtml.includes('aria-label="صفحه قبل"') &&
      !lastHtml.includes('aria-label="صفحه بعد"') &&
      lastHtml.includes('aria-disabled="true"'),
    lastHtml.slice(0, 700)
  );

  const singleHtml = renderToStaticMarkup(
    createElement(ServerPagination, {
      basePath: "/dashboard/notifications",
      params: {},
      page: 1,
      totalPages: 1,
      total: 6,
      pageSize: STUDENT_NOTIFICATION_PAGE_SIZE,
      itemLabel: "اعلان",
    })
  );
  check("نمایش صفحه‌بندی: با ۶ اعلان (تک‌صفحه) مخفی می‌شود", singleHtml === "");
  const zeroHtml = renderToStaticMarkup(
    createElement(ServerPagination, {
      basePath: "/dashboard/notifications",
      params: {},
      page: 1,
      totalPages: 1,
      total: 0,
      pageSize: STUDENT_NOTIFICATION_PAGE_SIZE,
      itemLabel: "اعلان",
    })
  );
  check("نمایش صفحه‌بندی: در حالت بدون اعلان مخفی می‌شود", zeroHtml === "");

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
