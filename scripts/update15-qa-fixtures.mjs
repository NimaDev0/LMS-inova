/**
 * Update 15 — QA fixtures (فقط روی کپی کاری دیتابیس)
 *
 * این اسکریپت هرگز روی prisma/dev.db اجرا نمی‌شود؛ مسیر DATABASE_URL باید
 * داخل benchmark-results/update-15 باشد وگرنه متوقف می‌شود.
 *
 * می‌سازد (idempotent):
 *  - qa.admin / qa.teacher / qa.student / qa.student2  با رمز Demo#1404
 *  - یک دوره با عنوان و توضیح بسیار بلند (سنجش چیدمان موبایل هنرجو)
 *  - ۳ جلسه و ۲ تکلیف (یکی باز با عنوان بلند، یکی «نیازمند اصلاح»)
 *  - ۶ اعلان با عنوان‌های بلند برای هنرجو
 *  - ۲۶ رکورد AuditLog (سنجش صفحه‌بندی ۱۰/۱۱/۲۰/بیش از ۲۰)، شامل دو رکورد
 *    با createdAt یکسان برای بررسی ترتیب ثانویه بر اساس شناسه
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";

const url = process.env.DATABASE_URL ?? "";
if (!/benchmark-results[\\/]update-15[\\/]work\.db/.test(url)) {
  console.error("REFUSED: DATABASE_URL must point to benchmark-results/update-15/work.db — got:", url);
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
const student = await upsertUser("qa.student", "هنرجوی کنترل کیفیت", "STUDENT");

const longTitle =
  "[QA] کارگاه جامع هوش مصنوعی و یادگیری ماشین — از مبانی پایتون تا پروژه پایانی بینایی ماشین";
const longDescription =
  "این دوره برای سنجش چیدمان موبایل ساخته شده است: عنوان‌های بلند، توضیحات چندخطی و آمار جلسه و هنرجو باید بدون هم‌پوشانی و بدون سرریز افقی در عرض‌های ۳۶۰ تا ۴۳۰ پیکسل خوانا بمانند. متن دوم برای طولانی‌تر شدن توضیح اضافه شده است تا شکستن خطوط واقعی‌تر بررسی شود و ارتفاع کارت متناسب با محتوا رشد کند، نه بیشتر.";

let course = await db.course.findFirst({ where: { title: { startsWith: "[QA]" } } });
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

await db.teacherCourse.upsert({
  where: { teacherId_courseId: { teacherId: teacher.id, courseId: course.id } },
  update: {},
  create: { teacherId: teacher.id, courseId: course.id },
});
await db.courseEnrollment.upsert({
  where: { studentId_courseId: { studentId: student.id, courseId: course.id } },
  update: {},
  create: { studentId: student.id, courseId: course.id },
});

if ((await db.session.count({ where: { courseId: course.id } })) === 0) {
  await db.session.createMany({
    data: [
      { courseId: course.id, title: "جلسه اول — مقدمه و نصب ابزارها", sortOrder: 1 },
      { courseId: course.id, title: "جلسه دوم — داده‌ها و پیش‌پردازش", sortOrder: 2 },
      { courseId: course.id, title: "جلسه سوم — مدل‌های یادگیری نظارت‌شده", sortOrder: 3 },
    ],
  });
}

// ---------- تکالیف ----------
let openAssignment = await db.assignment.findFirst({
  where: { courseId: course.id, title: { startsWith: "[QA] تکلیف باز" } },
});
if (!openAssignment) {
  openAssignment = await db.assignment.create({
    data: {
      courseId: course.id,
      title:
        "[QA] تکلیف باز با عنوان بسیار طولانی برای بررسی شکستن خط در کارت تکالیف نزدیک داشبورد هنرجو در موبایل",
      description: "تمرین کوتاه برای سنجش چیدمان.",
      maxScore: 20,
      publishedAt: new Date(Date.now() - 86_400_000),
      dueAt: new Date(Date.now() + 3 * 86_400_000),
      audienceAll: true,
      isActive: true,
      createdById: teacher.id,
    },
  });
}

let revisionAssignment = await db.assignment.findFirst({
  where: { courseId: course.id, title: { startsWith: "[QA] تکلیف نیازمند اصلاح" } },
});
if (!revisionAssignment) {
  revisionAssignment = await db.assignment.create({
    data: {
      courseId: course.id,
      title: "[QA] تکلیف نیازمند اصلاح — تحلیل داده‌های فروش با پایتون و گزارش نهایی",
      description: "پاسخ ارسال شده و مدرس درخواست اصلاح داده است.",
      maxScore: 25,
      publishedAt: new Date(Date.now() - 4 * 86_400_000),
      dueAt: new Date(Date.now() + 5 * 86_400_000),
      audienceAll: true,
      isActive: true,
      createdById: teacher.id,
    },
  });
}

const existingSubmission = await db.submission.findUnique({
  where: { assignmentId_studentId: { assignmentId: revisionAssignment.id, studentId: student.id } },
});
if (!existingSubmission) {
  const submission = await db.submission.create({
    data: {
      assignmentId: revisionAssignment.id,
      studentId: student.id,
      status: "NEEDS_REVISION",
      firstSubmittedAt: new Date(Date.now() - 2 * 86_400_000),
      lastSubmittedAt: new Date(Date.now() - 2 * 86_400_000),
    },
  });
  await db.submissionVersion.create({
    data: {
      submissionId: submission.id,
      versionNo: 1,
      note: "نسخه اول پاسخ",
      submittedAt: new Date(Date.now() - 2 * 86_400_000),
    },
  });
}

// ---------- اعلان‌ها با عنوان‌های بلند ----------
const notifications = [
  "تکلیف جدید «کارگاه جامع هوش مصنوعی و یادگیری ماشین» منتشر شد و مهلت آن سه روز آینده است",
  "درخواست اصلاح برای تکلیف تحلیل داده‌های فروش با پایتون و گزارش نهایی — لطفاً بازبینی کنید",
  "جلسه جدید دوره با عنوان بسیار طولانی «مدل‌های یادگیری نظارت‌شده و ارزیابی عملکرد» آغاز شد",
  "پاسخ مدرس به پیام پشتیبانی شما درباره تمرین‌های فصل سوم و ابزارهای پیش‌پردازش داده ثبت شد",
  "یادآوری: ثبت حضور با اسکن QR در ابتدای جلسه بعدی الزامی است و پس از شروع قابل ثبت نیست",
  "نشان تازه‌ای دریافت کردید — کلکسیون نشان‌های شما به‌روزرسانی شد و در کارنامه نمایش داده می‌شود",
];
for (const [index, title] of notifications.entries()) {
  const dedupeKey = `qa-update15-notification-${index + 1}`;
  await db.notification.upsert({
    where: { dedupeKey },
    update: { title, body: "متن نمونه برای سنجش چیدمان موبایل.", href: "/dashboard/assignments" },
    create: {
      userId: student.id,
      type: "INFO",
      title,
      body: "متن نمونه برای سنجش چیدمان موبایل.",
      href: "/dashboard/assignments",
      isRead: index % 2 === 0,
      dedupeKey,
    },
  });
}

// ---------- Audit Log ----------
const AUDIT_SEED = 26;
const prefix = "[QA] تغییر آزمایشی شماره ";
const existingAudit = await db.auditLog.count({ where: { details: { startsWith: "[QA-AUDIT]" } } });
if (existingAudit < AUDIT_SEED) {
  for (let i = existingAudit + 1; i <= AUDIT_SEED; i++) {
    // دو رکورد آخر (۲۵ و ۲۶) زمان یکسان دارند تا ترتیب ثانویه شناسه بررسی شود
    const sameTime = i >= 25;
    await db.auditLog.create({
      data: {
        actorId: admin.id,
        actorName: admin.fullName,
        action: "GAMIFICATION_SETTINGS_UPDATED",
        entityType: "AppSetting",
        entityId: null,
        details: `[QA-AUDIT] ${prefix}${i}`,
        createdAt: sameTime
          ? new Date(Date.UTC(2026, 11, 1, 10, 0, 0))
          : new Date(Date.UTC(2026, 11, 1, 9, i, 0)),
      },
    });
  }
}

console.log("QA users:", { admin: admin.id, teacher: teacher.id, student: student.id });
console.log("course:", course.id);
console.log("audit logs:", await db.auditLog.count());
await db.$disconnect();
