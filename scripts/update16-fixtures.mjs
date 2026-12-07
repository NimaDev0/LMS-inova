/**
 * Update 16 — داده‌های آزمایشی کارنامه (فقط روی کپی کاری دیتابیس)
 *
 * اجرا:
 *   DATABASE_URL="file:../../storage/bench/update16/work.db" npx tsx scripts/update16-fixtures.mjs
 *
 * هرگز روی prisma/dev.db اجرا نمی‌شود: مسیر DATABASE_URL باید داخل
 * storage/bench/update16 باشد، وگرنه اسکریپت متوقف می‌شود.
 *
 * سناریوی QA (qa.student):
 *  a1  سقف ۲۰ — ارزیابی‌شده با نمره ۱۷
 *  a2  سقف ۱۰۰ — دو نسخه/دو ارزیابی؛ فقط ارزیابی نهایی معتبر با نمره ۶۰
 *  a3  سقف ۱۰ — ارسال‌شده ولی ارزیابی‌نشده (نباید صفر شود و باید از مخرج حذف شود)
 *  a4  سقف ۵ — ارسال‌نشده
 *  a5  سقف ۴۰ — تکلیف بایگانی‌شده با امتیاز خارج‌شده از محاسبات
 *  a6  سقف ۱۲ — فقط برای هنرجوی دیگر (نباید در کارنامه این هنرجو دیده شود)
 *
 *  حضور: یک جلسه COMPLETED (PRESENT/ABSENT/LATE/EXCUSED/UNRECORDED)،
 *        یک جلسه SCHEDULED و یک جلسه ACTIVE که نباید «برگزارشده» شمرده شوند.
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";

const url = process.env.DATABASE_URL ?? "";
if (!/storage[\\/]bench[\\/]update16[\\/]/.test(url)) {
  console.error(
    "REFUSED: DATABASE_URL must point inside storage/bench/update16 — got:",
    url
  );
  process.exit(1);
}

const db = new PrismaClient();
const PASSWORD = "Demo#1404";
const ARGON2 = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const TAG = "[QA-U16]";

async function upsertUser(username, fullName, role) {
  const passwordHash = await hash(PASSWORD, ARGON2);
  const existing = await db.user.findUnique({ where: { username } });
  if (existing) {
    return db.user.update({
      where: { id: existing.id },
      data: { fullName, role, isActive: true, passwordHash },
    });
  }
  return db.user.create({
    data: { username, fullName, role, isActive: true, passwordHash },
  });
}

const admin = await upsertUser("qa.u16.admin", `${TAG} مدیر`, "ADMIN");
const teacher = await upsertUser("qa.u16.teacher", `${TAG} مدرس`, "TEACHER");
const studentA = await upsertUser("qa.u16.student", `${TAG} هنرجوی الف`, "STUDENT");
const studentB = await upsertUser("qa.u16.student2", `${TAG} هنرجوی ب`, "STUDENT");

let course = await db.course.findFirst({ where: { title: { startsWith: TAG } } });
if (!course) {
  course = await db.course.create({
    data: {
      title: `${TAG} دوره سنجش کارنامه`,
      description: "دوره آزمایشی برای سنجش محاسبات و دسترسی کارنامه",
      isActive: true,
    },
  });
}

await db.teacherCourse.upsert({
  where: { teacherId_courseId: { teacherId: teacher.id, courseId: course.id } },
  update: {},
  create: { teacherId: teacher.id, courseId: course.id },
});

for (const student of [studentA, studentB]) {
  await db.courseEnrollment.upsert({
    where: { studentId_courseId: { studentId: student.id, courseId: course.id } },
    update: {},
    create: { studentId: student.id, courseId: course.id },
  });
}

// پاک‌سازی داده‌های قبلی همین دوره (فقط در کپی آزمایشی)
await db.assignment.deleteMany({ where: { courseId: course.id } });
await db.session.deleteMany({ where: { courseId: course.id } });

async function createAssignment({ title, maxScore, archived = false, excluded = false }) {
  return db.assignment.create({
    data: {
      courseId: course.id,
      title,
      maxScore,
      dueAt: new Date(Date.now() + 7 * 86_400_000),
      publishedAt: new Date(Date.now() - 3 * 86_400_000),
      isActive: !archived,
      isArchived: archived,
      archivedAt: archived ? new Date() : null,
      scoresExcluded: excluded,
      audienceAll: true,
      createdById: teacher.id,
    },
  });
}

const a1 = await createAssignment({ title: `${TAG} تکلیف پایه (سقف ۲۰)`, maxScore: 20 });
const a2 = await createAssignment({ title: `${TAG} پروژه (سقف ۱۰۰)`, maxScore: 100 });
const a3 = await createAssignment({ title: `${TAG} تمرین ارسال‌شده بدون ارزیابی`, maxScore: 10 });
const a4 = await createAssignment({ title: `${TAG} تکلیف ارسال‌نشده`, maxScore: 5 });
const a5 = await createAssignment({
  title: `${TAG} تکلیف بایگانی‌شده (امتیاز خارج‌شده)`,
  maxScore: 40,
  archived: true,
  excluded: true,
});
const a6 = await db.assignment.create({
  data: {
    courseId: course.id,
    title: `${TAG} تکلیف مخصوص هنرجوی دیگر`,
    maxScore: 12,
    dueAt: new Date(Date.now() + 7 * 86_400_000),
    publishedAt: new Date(Date.now() - 86_400_000),
    audienceAll: false,
    recipients: { create: [{ studentId: studentB.id }] },
    createdById: teacher.id,
  },
});

async function submitAndEvaluate({ assignment, student, score, feedback, versions = 1 }) {
  const submission = await db.submission.create({
    data: {
      assignmentId: assignment.id,
      studentId: student.id,
      status: "EVALUATED",
      firstSubmittedAt: new Date(Date.now() - 2 * 86_400_000),
      lastSubmittedAt: new Date(Date.now() - 2 * 86_400_000),
    },
  });
  let version = null;
  for (let index = 1; index <= versions; index += 1) {
    version = await db.submissionVersion.create({
      data: {
        submissionId: submission.id,
        versionNo: index,
        note: `نسخه ${index}`,
        submittedAt: new Date(Date.now() - (3 - index) * 86_400_000),
        submittedById: student.id,
      },
    });
    if (index < versions) {
      await db.submissionEvaluation.create({
        data: {
          submissionId: submission.id,
          versionId: version.id,
          score: 0,
          maxScore: assignment.maxScore,
          feedback: "نیازمند اصلاح",
          decision: "RETURNED",
          evaluatorId: teacher.id,
          evaluatorName: teacher.fullName,
          evaluatedAt: new Date(Date.now() - (4 - index) * 86_400_000),
        },
      });
    }
  }
  const evaluation = await db.submissionEvaluation.create({
    data: {
      submissionId: submission.id,
      versionId: version.id,
      score,
      maxScore: assignment.maxScore,
      feedback,
      decision: "APPROVED",
      evaluatorId: teacher.id,
      evaluatorName: teacher.fullName,
      evaluatedAt: new Date(Date.now() - 86_400_000),
    },
  });
  return { submission, evaluation, version };
}

// a1: ارزیابی‌شده
const r1 = await submitAndEvaluate({
  assignment: a1,
  student: studentA,
  score: 17,
  feedback: "پاسخ کامل و دقیق بود.",
});
await db.studentScore.create({
  data: {
    studentId: studentA.id,
    courseId: course.id,
    assignmentId: a1.id,
    submissionId: r1.submission.id,
    evaluationId: r1.evaluation.id,
    score: 17,
    maxScore: 20,
    monthKey: "2026-12",
    submittedAt: r1.version.submittedAt,
    evaluatedAt: r1.evaluation.evaluatedAt,
    isActive: true,
  },
});

// a2: دو نسخه، دو ارزیابی — فقط نمره ۶۰ معتبر است
const r2 = await submitAndEvaluate({
  assignment: a2,
  student: studentA,
  score: 60,
  feedback: "نسخه اصلاح‌شده پذیرفته شد.",
  versions: 2,
});
await db.studentScore.create({
  data: {
    studentId: studentA.id,
    courseId: course.id,
    assignmentId: a2.id,
    submissionId: r2.submission.id,
    evaluationId: r2.evaluation.id,
    score: 60,
    maxScore: 100,
    monthKey: "2026-12",
    submittedAt: r2.version.submittedAt,
    evaluatedAt: r2.evaluation.evaluatedAt,
    isActive: true,
  },
});

// a3: ارسال‌شده، بدون ارزیابی
await db.submission.create({
  data: {
    assignmentId: a3.id,
    studentId: studentA.id,
    status: "SUBMITTED",
    firstSubmittedAt: new Date(Date.now() - 86_400_000),
    lastSubmittedAt: new Date(Date.now() - 86_400_000),
    versions: {
      create: [
        {
          versionNo: 1,
          submittedAt: new Date(Date.now() - 86_400_000),
          submittedById: studentA.id,
        },
      ],
    },
  },
});

// a5: بایگانی‌شده با امتیاز خارج‌شده از محاسبات
const r5 = await submitAndEvaluate({
  assignment: a5,
  student: studentA,
  score: 30,
  feedback: "سابقه بایگانی",
});
await db.studentScore.create({
  data: {
    studentId: studentA.id,
    courseId: course.id,
    assignmentId: a5.id,
    submissionId: r5.submission.id,
    evaluationId: r5.evaluation.id,
    score: 30,
    maxScore: 40,
    monthKey: "2026-12",
    submittedAt: r5.version.submittedAt,
    evaluatedAt: r5.evaluation.evaluatedAt,
    isActive: false,
  },
});

// a6: هنرجوی دیگر
const r6 = await submitAndEvaluate({
  assignment: a6,
  student: studentB,
  score: 11,
  feedback: "ارزیابی هنرجوی دیگر",
});
await db.studentScore.create({
  data: {
    studentId: studentB.id,
    courseId: course.id,
    assignmentId: a6.id,
    submissionId: r6.submission.id,
    evaluationId: r6.evaluation.id,
    score: 11,
    maxScore: 12,
    monthKey: "2026-12",
    submittedAt: r6.version.submittedAt,
    evaluatedAt: r6.evaluation.evaluatedAt,
    isActive: true,
  },
});

// ---------- حضور و غیاب ----------
const session1 = await db.session.create({
  data: { courseId: course.id, title: `${TAG} جلسه برگزارشده`, sortOrder: 0 },
});
const session2 = await db.session.create({
  data: { courseId: course.id, title: `${TAG} جلسه برنامه‌ریزی‌شده`, sortOrder: 1 },
});
const session3 = await db.session.create({
  data: { courseId: course.id, title: `${TAG} جلسه در حال برگزاری`, sortOrder: 2 },
});

const att1 = await db.attendanceSession.create({
  data: {
    sessionId: session1.id,
    courseId: course.id,
    status: "COMPLETED",
    startedAt: new Date(Date.now() - 6 * 86_400_000),
    endedAt: new Date(Date.now() - 6 * 86_400_000 + 3_600_000),
    endMode: "MANUAL",
    startedById: teacher.id,
    endedById: teacher.id,
  },
});
const att2 = await db.attendanceSession.create({
  data: { sessionId: session2.id, courseId: course.id, status: "SCHEDULED" },
});
const att3 = await db.attendanceSession.create({
  data: {
    sessionId: session3.id,
    courseId: course.id,
    status: "ACTIVE",
    startedAt: new Date(),
    expiresAt: new Date(Date.now() + 3_600_000),
    startedById: teacher.id,
  },
});

await db.attendanceRecord.createMany({
  data: [
    {
      attendanceSessionId: att1.id,
      studentId: studentA.id,
      courseId: course.id,
      status: "PRESENT",
      source: "MANUAL",
      recordedAt: new Date(Date.now() - 6 * 86_400_000),
      recordedById: teacher.id,
    },
    {
      attendanceSessionId: att2.id,
      studentId: studentA.id,
      courseId: course.id,
      status: "UNRECORDED",
    },
    {
      attendanceSessionId: att3.id,
      studentId: studentA.id,
      courseId: course.id,
      status: "LATE",
      source: "QR",
      recordedAt: new Date(),
    },
    {
      attendanceSessionId: att1.id,
      studentId: studentB.id,
      courseId: course.id,
      status: "ABSENT",
      source: "MANUAL",
      recordedById: teacher.id,
    },
  ],
});

// دستاورد
const badge = await db.gamificationBadge.findFirst({ where: { isActive: true } });
if (badge) {
  await db.studentBadge.upsert({
    where: { dedupeKey: `qa-u16:${studentA.id}:${badge.id}` },
    update: {},
    create: {
      studentId: studentA.id,
      badgeId: badge.id,
      dedupeKey: `qa-u16:${studentA.id}:${badge.id}`,
      awardedAt: new Date(),
    },
  });
}

console.log(
  JSON.stringify(
    {
      ok: true,
      admin: admin.id,
      teacher: teacher.id,
      studentA: studentA.id,
      studentB: studentB.id,
      course: course.id,
      assignments: [a1.id, a2.id, a3.id, a4.id, a5.id, a6.id],
    },
    null,
    2
  )
);
await db.$disconnect();
