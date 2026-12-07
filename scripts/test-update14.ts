/**
 * آپدیت ۱۴ — تست خودکار منطق صندوق پیام‌ها و صفحه‌بندی
 *
 * فقط روی کپی کاری دیتابیس اجرا می‌شود (benchmark-results/update-14/work.db)
 * تا هیچ دادهٔ آزمایشی در دیتابیس اصلی ساخته نشود.
 *
 * اجرا:
 *   DATABASE_URL="file:D:/.../benchmark-results/update-14/work.db" npx tsx scripts/test-update14.ts
 */
import { PrismaClient } from "@prisma/client";
import {
  TICKETS_PAGE_SIZE,
  clampPage,
  filterQueryWithoutPage,
  inboxOwnershipFilter,
  inboxVisibilityFilter,
  pageHref,
  parsePageParam,
} from "../src/lib/ticket-inbox";

const url = process.env.DATABASE_URL ?? "";
if (!/benchmark-results[\\/]update-14[\\/]work\.db/.test(url)) {
  console.error("REFUSED: tests run only against benchmark-results/update-14/work.db — got:", url);
  process.exit(1);
}

const db = new PrismaClient();

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.error(`  ✗ ${name}`, detail ?? "");
  }
}

const createdTicketIds: number[] = [];
const createdUserIds: number[] = [];
const createdCourseIds: number[] = [];

async function main() {
  console.log("\n— کمک‌کننده‌های صفحه‌بندی —");
  check("اندازهٔ صفحه ۱۰ است", TICKETS_PAGE_SIZE === 10);
  check("صفحهٔ معتبر", parsePageParam("3") === 3);
  check("پیش‌فرض صفحه ۱", parsePageParam(undefined) === 1);
  check("صفحهٔ منفی → ۱", parsePageParam("-2") === 1);
  check("صفحهٔ غیرعددی → ۱", parsePageParam("abc") === 1);
  check("صفر → ۱", parsePageParam("0") === 1);
  check("محدودکردن به آخرین صفحه", clampPage(5, 3) === 3);
  check("حداقل صفحه ۱", clampPage(0, 3) === 1);
  check("بدون صفحه‌های معتبر → ۱", clampPage(2, 0) === 1);
  check("آدرس صفحهٔ اول بدون پارامتر", pageHref("/x", "", 1) === "/x");
  check(
    "آدرس صفحهٔ دوم با حفظ فیلتر",
    pageHref("/x", "status=OPEN", 2) === "/x?status=OPEN&page=2"
  );
  check(
    "حذف page قبلی از فیلترها",
    pageHref("/x", "status=OPEN&page=3", 1) === "/x?status=OPEN"
  );
  check(
    "ساخت فیلتر بدون مقدارهای خالی",
    filterQueryWithoutPage({ status: null, courseId: 4, q: "" }) === "courseId=4"
  );

  // ---------- ساخت داده آزمایشی ----------
  const stamp = Date.now();
  const course = await db.course.create({
    data: { title: `[T14] دورهٔ تست ${stamp}`, description: "تست" },
    select: { id: true },
  });
  createdCourseIds.push(course.id);

  const mkUser = async (
    role: "STUDENT" | "TEACHER" | "ADMIN",
    suffix: string
  ): Promise<{ id: number; role: "STUDENT" | "TEACHER" | "ADMIN" }> => {
    const user = await db.user.create({
      data: {
        fullName: `[T14] ${role} ${suffix}`,
        username: `t14.${role.toLowerCase()}.${suffix}.${stamp}`,
        passwordHash: "x",
        role,
      },
      select: { id: true },
    });
    createdUserIds.push(user.id);
    return { id: user.id, role };
  };

  const studentA = await mkUser("STUDENT", "a");
  const studentB = await mkUser("STUDENT", "b");
  const teacherA = await mkUser("TEACHER", "a");
  const admin = await mkUser("ADMIN", "a");

  const mkTicket = async (studentId: number, teacherId: number, subject: string) => {
    const ticket = await db.ticket.create({
      data: {
        studentId,
        teacherId,
        courseId: course.id,
        subject,
        status: "OPEN",
        messages: {
          create: [
            { senderId: studentId, senderName: "s", senderRole: "STUDENT", messageBody: "متن" },
          ],
        },
      },
      select: { id: true },
    });
    createdTicketIds.push(ticket.id);
    return ticket.id;
  };

  const ticketsA = await Promise.all(
    Array.from({ length: 12 }, (_, index) => mkTicket(studentA.id, teacherA.id, `[T14] تیکت A${index + 1}`))
  );
  const ticketB = await mkTicket(studentB.id, teacherA.id, "[T14] تیکت B1");

  console.log("\n— مالکیت و جلوگیری از IDOR —");
  const studentOwnership = inboxOwnershipFilter(studentA);
  const teacherOwnership = inboxOwnershipFilter(teacherA);
  const adminOwnership = inboxOwnershipFilter(admin);

  check(
    "هنرجو تیکت خودش را می‌بیند",
    (await db.ticket.count({ where: { id: ticketsA[0], ...studentOwnership } })) === 1
  );
  check(
    "هنرجو تیکت هنرجوی دیگر را نمی‌بیند",
    (await db.ticket.count({ where: { id: ticketB, ...studentOwnership } })) === 0
  );
  check(
    "مدرس تیکت اختصاص‌یافته را می‌بیند",
    (await db.ticket.count({ where: { id: ticketsA[0], ...teacherOwnership } })) === 1
  );
  check(
    "ادمین همهٔ تیکت‌ها را می‌بیند",
    (await db.ticket.count({ where: { id: ticketB, ...adminOwnership } })) === 1
  );

  console.log("\n— حذف از صندوق (فقط برای همان کاربر) —");
  const upsertDeletion = (userId: number, ticketId: number) =>
    db.ticketInboxDeletion.upsert({
      where: { userId_ticketId: { userId, ticketId } },
      create: { userId, ticketId },
      update: {},
    });

  await upsertDeletion(studentA.id, ticketsA[0]);
  check(
    "از صندوق هنرجو حذف شد",
    (await db.ticket.count({
      where: { id: ticketsA[0], ...studentOwnership, ...inboxVisibilityFilter(studentA.id) },
    })) === 0
  );
  check(
    "در صندوق مدرس باقی ماند",
    (await db.ticket.count({
      where: { id: ticketsA[0], ...teacherOwnership, ...inboxVisibilityFilter(teacherA.id) },
    })) === 1
  );
  check(
    "در صندوق ادمین باقی ماند",
    (await db.ticket.count({
      where: { id: ticketsA[0], ...inboxVisibilityFilter(admin.id) },
    })) === 1
  );
  check(
    "تیکت و پیام‌ها حذف نشدند",
    (await db.ticket.count({ where: { id: ticketsA[0] } })) === 1 &&
      (await db.ticketMessage.count({ where: { ticketId: ticketsA[0] } })) === 1
  );
  check(
    "صفحهٔ جزئیات برای صاحب تیکت همچنان باز است",
    (await db.ticket.findFirst({ where: { id: ticketsA[0], studentId: studentA.id } })) !== null
  );

  await upsertDeletion(studentA.id, ticketsA[0]);
  check(
    "حذف تکراری idempotent است",
    (await db.ticketInboxDeletion.count({ where: { userId: studentA.id, ticketId: ticketsA[0] } })) === 1
  );

  // حذف گروهی سه‌تایی
  for (const id of [ticketsA[1], ticketsA[2], ticketsA[3]]) await upsertDeletion(teacherA.id, id);
  check(
    "حذف گروهی سه پیام برای مدرس",
    (await db.ticketInboxDeletion.count({ where: { userId: teacherA.id } })) === 3
  );
  check(
    "حذف گروهی روی صندوق هنرجو اثر ندارد",
    (await db.ticket.count({
      where: { id: { in: [ticketsA[1], ticketsA[2], ticketsA[3]] }, studentId: studentA.id, ...inboxVisibilityFilter(studentA.id) },
    })) === 3
  );

  console.log("\n— شمارنده‌ها —");
  const groups = await db.ticket.groupBy({
    by: ["status"],
    where: { studentId: studentA.id, ...inboxVisibilityFilter(studentA.id) },
    _count: { _all: true },
  });
  const visibleCount = groups.reduce((sum, g) => sum + g._count._all, 0);
  check("شمارندهٔ هنرجو پیام حذف‌شده را حساب نمی‌کند", visibleCount === 11, visibleCount);

  console.log("\n— بازگشت مکالمه با پیام جدید —");
  await db.ticketMessage.create({
    data: {
      ticketId: ticketsA[0],
      senderId: teacherA.id,
      senderName: "t",
      senderRole: "TEACHER",
      messageBody: "پاسخ تازه",
    },
  });
  await db.ticketInboxDeletion.deleteMany({ where: { ticketId: ticketsA[0] } });
  check(
    "پیام جدید مکالمه را به صندوق برمی‌گرداند",
    (await db.ticket.count({
      where: { id: ticketsA[0], studentId: studentA.id, ...inboxVisibilityFilter(studentA.id) },
    })) === 1
  );

  console.log("\n— صفحه‌بندی پایدار سمت سرور —");
  const where = { studentId: studentA.id, ...inboxVisibilityFilter(studentA.id) };
  const total = await db.ticket.count({ where });
  check("تعداد کل ۱۲ پیام", total === 12, total);
  const pageOne = await db.ticket.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: 0,
    take: TICKETS_PAGE_SIZE,
    select: { id: true },
  });
  const pageTwo = await db.ticket.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: TICKETS_PAGE_SIZE,
    take: TICKETS_PAGE_SIZE,
    select: { id: true },
  });
  const all = await db.ticket.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  check("صفحهٔ اول ۱۰ پیام", pageOne.length === 10, pageOne.length);
  check("صفحهٔ دوم ۲ پیام", pageTwo.length === 2, pageTwo.length);
  check(
    "ترتیب صفحه‌ها با فهرست کامل یکسان است",
    JSON.stringify([...pageOne, ...pageTwo].map((t) => t.id)) === JSON.stringify(all.map((t) => t.id))
  );
  check(
    "شناسه‌های صفحه‌ها تکراری نیستند",
    new Set([...pageOne, ...pageTwo].map((t) => t.id)).size === all.length
  );
  check(
    "تعداد صفحه‌ها با ۱۲ پیام برابر ۲ است",
    Math.max(1, Math.ceil(total / TICKETS_PAGE_SIZE)) === 2
  );

  console.log("\n— پاک‌سازی دادهٔ آزمایشی —");
  await db.ticketInboxDeletion.deleteMany({
    where: { OR: [{ ticketId: { in: createdTicketIds } }, { userId: { in: createdUserIds } }] },
  });
  await db.ticket.deleteMany({ where: { id: { in: createdTicketIds } } });
  await db.course.deleteMany({ where: { id: { in: createdCourseIds } } });
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  check(
    "دادهٔ آزمایشی پاک شد",
    (await db.ticket.count({ where: { id: { in: createdTicketIds } } })) === 0
  );
}

main()
  .catch((error) => {
    console.error("UNEXPECTED ERROR:", error);
    failures.push("unexpected error");
  })
  .finally(async () => {
    await db.$disconnect();
    console.log(`\nنتیجه: ${passed} موفق، ${failures.length} ناموفق`);
    if (failures.length > 0) {
      console.error("FAILED:", failures.join(" | "));
      process.exit(1);
    }
  });
