/**
 * Update 14 — QA fixtures (فقط روی کپی کاری دیتابیس)
 *
 * این اسکریپت هیچ‌گاه روی prisma/dev.db اجرا نمی‌شود؛ مسیر DATABASE_URL باید
 * داخل benchmark-results/update-14 باشد وگرنه متوقف می‌شود.
 *
 * می‌سازد (به‌صورت idempotent):
 *  - qa.admin   (ADMIN)   رمز: Demo#1404
 *  - qa.teacher (TEACHER) رمز: Demo#1404  — به یک دوره اختصاص می‌یابد
 *  - qa.student (STUDENT) رمز: Demo#1404  — در همان دوره ثبت‌نام می‌شود
 *  - ۲۶ تیکت برای qa.student با ۱ تا ۳ پیام (برای تست صفحه‌بندی ۱۰/۱۱/۲۰/۲۶)
 *  - ۱۴ تیکت اضافی برای qa.teacher (مدرس دیگر) جهت تست صندوق مدرس/ادمین
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";

const url = process.env.DATABASE_URL ?? "";
if (!/benchmark-results[\\/]update-14[\\/]work\.db/.test(url)) {
  console.error("REFUSED: DATABASE_URL must point to benchmark-results/update-14/work.db — got:", url);
  process.exit(1);
}

const db = new PrismaClient();
const PASSWORD = "Demo#1404";
const ARGON2 = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 };

async function upsertUser(username, fullName, role) {
  const passwordHash = await hash(PASSWORD, ARGON2);
  const existing = await db.user.findUnique({ where: { username } });
  if (existing) {
    return db.user.update({
      where: { id: existing.id },
      data: { fullName, role, isActive: true, passwordHash },
    });
  }
  return db.user.create({ data: { username, fullName, role, isActive: true, passwordHash } });
}

const admin = await upsertUser("qa.admin", "مدیر کنترل کیفیت", "ADMIN");
const teacher = await upsertUser("qa.teacher", "مدرس کنترل کیفیت", "TEACHER");
const otherTeacher = await upsertUser("qa.teacher2", "مدرس دوم کنترل کیفیت", "TEACHER");
const student = await upsertUser("qa.student", "هنرجوی کنترل کیفیت", "STUDENT");
const otherStudent = await upsertUser("qa.student2", "هنرجوی دوم کنترل کیفیت", "STUDENT");

// یک دوره با عنوان طولانی برای تست چیدمان موبایل «دوره‌های من» مدرس
let course = await db.course.findFirst({ where: { title: { startsWith: "[QA]" } } });
const longTitle =
  "[QA] کارگاه جامع هوش مصنوعی و یادگیری ماشین — از مبانی پایتون تا پروژه پایانی بینایی ماشین";
const longDescription =
  "این دوره برای سنجش چیدمان موبایل ساخته شده است: عنوان‌های بلند، توضیحات چندخطی و آمار جلسه و هنرجو باید بدون هم‌پوشانی و بدون سرریز افقی در عرض‌های ۳۶۰ تا ۴۳۰ پیکسل خوانا بمانند. متن دوم برای طولانی‌تر شدن توضیح اضافه شده است تا شکستن خطوط واقعی‌تر بررسی شود و ارتفاع کارت متناسب با محتوا رشد کند، نه بیشتر.";
if (!course) {
  course = await db.course.create({
    data: { title: longTitle, description: longDescription, isActive: true },
  });
} else {
  course = await db.course.update({
    where: { id: course.id },
    data: { title: longTitle, description: longDescription, isActive: true },
  });
}

for (const [teacherId, studentId] of [
  [teacher.id, student.id],
  [otherTeacher.id, otherStudent.id],
]) {
  await db.teacherCourse.upsert({
    where: { teacherId_courseId: { teacherId, courseId: course.id } },
    update: {},
    create: { teacherId, courseId: course.id },
  });
  await db.courseEnrollment.upsert({
    where: { studentId_courseId: { studentId, courseId: course.id } },
    update: {},
    create: { studentId, courseId: course.id },
  });
}

// جلسه و تکلیف برای داشبورد هنرجو (تا کارت‌ها و جدول‌ها داده داشته باشند)
if ((await db.session.count({ where: { courseId: course.id } })) === 0) {
  await db.session.createMany({
    data: [
      { courseId: course.id, title: "جلسه اول — مقدمه و نصب ابزارها", sortOrder: 1 },
      { courseId: course.id, title: "جلسه دوم — داده‌ها و پیش‌پردازش", sortOrder: 2 },
      { courseId: course.id, title: "جلسه سوم — مدل‌های یادگیری نظارت‌شده", sortOrder: 3 },
    ],
  });
}

async function ensureTickets({ ownerId, teacherId, count, prefix }) {
  const existing = await db.ticket.count({ where: { studentId: ownerId, subject: { startsWith: prefix } } });
  if (existing >= count) return;
  for (let i = existing + 1; i <= count; i++) {
    const status = i % 3 === 0 ? "CLOSED" : i % 2 === 0 ? "ANSWERED" : "OPEN";
    const ticket = await db.ticket.create({
      data: {
        studentId: ownerId,
        teacherId,
        courseId: course.id,
        subject: `${prefix} شماره ${i} — پرسش درباره تمرین و رفع اشکال`,
        status,
        messages: {
          create: [
            {
              senderId: ownerId,
              senderName: ownerId === student.id ? student.fullName : otherStudent.fullName,
              senderRole: "STUDENT",
              messageBody: `متن پیام آزمایشی شماره ${i} برای بررسی صفحه‌بندی و حذف پیام‌ها.`,
            },
            ...(status !== "OPEN"
              ? [
                  {
                    senderId: teacherId,
                    senderName: teacher.fullName,
                    senderRole: "TEACHER",
                    messageBody: "پاسخ مدرس به پیام آزمایشی.",
                  },
                ]
              : []),
          ],
        },
      },
    });
    // updatedAt متفاوت تا ترتیب پایدار و قابل بررسی باشد
    await db.ticket.update({
      where: { id: ticket.id },
      data: { updatedAt: new Date(Date.now() - (count - i) * 60_000) },
    });
  }
}

await ensureTickets({ ownerId: student.id, teacherId: teacher.id, count: 26, prefix: "[QA] تیکت هنرجو" });
await ensureTickets({ ownerId: otherStudent.id, teacherId: otherTeacher.id, count: 14, prefix: "[QA] تیکت هنرجوی دوم" });

console.log("QA users:", { admin: admin.id, teacher: teacher.id, teacher2: otherTeacher.id, student: student.id, student2: otherStudent.id });
console.log("course:", course.id, course.title);
console.log("tickets for qa.student:", await db.ticket.count({ where: { studentId: student.id } }));
console.log("tickets for qa.teacher:", await db.ticket.count({ where: { teacherId: teacher.id } }));
console.log("ticket messages:", await db.ticketMessage.count());
await db.$disconnect();
