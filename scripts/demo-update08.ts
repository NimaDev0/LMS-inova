/**
 * داده نمایشی موقت برای بازبینی بصری سیستم مسابقات (آپدیت ۰۸)
 *
 *   npx tsx scripts/demo-update08.ts            # ساخت داده نمایشی
 *   npx tsx scripts/demo-update08.ts --clean    # پاک‌سازی کامل داده نمایشی
 *
 * شناسه‌ها در storage/.tmp-update08-demo.json ذخیره می‌شوند تا پاک‌سازی دقیق باشد.
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import { PrismaClient } from "@prisma/client";

const MARKER = "DEMO08";
const PASSWORD = "Demo!1404";
const STATE_FILE = path.resolve("storage/.tmp-update08-demo.json");

const toUrl = (file: string) => `file:${path.resolve(file).split("\\").join("/")}`;
const db = new PrismaClient({ datasourceUrl: toUrl("prisma/dev.db") });

function pdfBytes(): Buffer {
  return Buffer.concat([
    Buffer.from("%PDF-1.4\n"),
    Buffer.from("1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"),
  ]);
}

async function clean() {
  const raw = await fs.readFile(STATE_FILE, "utf8").catch(() => null);
  if (!raw) {
    console.log("داده نمایشی ثبت نشده است.");
    return;
  }
  const state = JSON.parse(raw) as {
    userIds: number[];
    courseIds: number[];
    competitionIds: number[];
    ticketIds: number[];
  };

  await db.competition.deleteMany({ where: { id: { in: state.competitionIds } } });
  await db.ticket.deleteMany({ where: { id: { in: state.ticketIds } } });
  await db.notification.deleteMany({ where: { userId: { in: state.userIds } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: state.userIds } } });
  await db.competitionAuditLog.deleteMany({ where: { actorId: { in: state.userIds } } });
  await db.course.deleteMany({ where: { id: { in: state.courseIds } } });
  await db.authSession.deleteMany({ where: { userId: { in: state.userIds } } });
  await db.user.deleteMany({ where: { id: { in: state.userIds } } });

  for (const competitionId of state.competitionIds) {
    await fs.rm(path.resolve("storage", "uploads", "competitions", String(competitionId)), {
      recursive: true,
      force: true,
    });
  }
  await fs.rm(STATE_FILE, { force: true });
  console.log("داده نمایشی پاک شد.");
}

async function seed() {
  const { hashPassword } = await import("@/lib/password");
  const passwordHash = await hashPassword(PASSWORD);
  const suffix = Date.now().toString().slice(-6);

  const admin = await db.user.create({
    data: {
      fullName: "مدیر نمایشی اینوا",
      username: `demo08_admin_${suffix}`,
      passwordHash,
      role: "ADMIN",
    },
  });
  const teacher = await db.user.create({
    data: {
      fullName: "استاد سارا محمدی",
      username: `demo08_teacher_${suffix}`,
      passwordHash,
      role: "TEACHER",
    },
  });
  const student = await db.user.create({
    data: {
      fullName: "آرمین رضایی",
      username: `demo08_student_${suffix}`,
      passwordHash,
      role: "STUDENT",
    },
  });

  const userIds = [admin.id, teacher.id, student.id];

  const course = await db.course.create({
    data: {
      title: `کارگاه ساخت بات هوشمند (${MARKER})`,
      description: "دوره نمایشی برای بازبینی مسابقات",
    },
  });
  await db.teacherCourse.create({ data: { teacherId: teacher.id, courseId: course.id } });
  await db.courseEnrollment.create({ data: { studentId: student.id, courseId: course.id } });

  const now = Date.now();
  const base = {
    organizerId: teacher.id,
    organizerName: teacher.fullName,
    organizerRole: "TEACHER",
    createdById: teacher.id,
    courseId: course.id,
    audienceType: "COURSE",
    status: "SCHEDULED",
    isActive: true,
    maxFileSizeMb: 25,
    allowedExtensions: "zip,pdf,png,jpg,ts,py",
    gamificationEnabled: true,
    publishedAt: new Date(now - 3 * 3600_000),
  };

  const active = await db.competition.create({
    data: {
      ...base,
      title: "مسابقه ساخت چت‌بات هوشمند اینوا",
      description:
        "یک چت‌بات هوشمند فارسی طراحی کنید که به سوالات هنرجویان دوره پاسخ دهد. خلاقیت در طراحی گفت‌وگو، دقت پاسخ‌ها و کیفیت کد از معیارهای داوری است.",
      rules:
        "۱) ارسال به‌صورت فایل ZIP شامل سورس‌کد و فایل README الزامی است.\n۲) استفاده از کتابخانه‌های متن‌باز آزاد است.\n۳) تا پایان زمان مسابقه می‌توانید نسخه جدید ارسال کنید.\n۴) پاسخ نهایی، آخرین نسخه ثبت‌شده است.",
      startsAt: new Date(now - 2 * 3600_000),
      endsAt: new Date(now + 22 * 3600_000),
      maxScore: 100,
    },
  });

  const scheduled = await db.competition.create({
    data: {
      ...base,
      title: "چالش بینایی ماشین: تشخیص اشیا",
      description:
        "مدلی آموزش دهید که اشیای روزمره را در تصاویر تشخیص دهد. دقت مدل و مستندسازی مراحل مهم است.",
      rules: "ارسال فایل ZIP شامل نوت‌بوک و مدل آموزش‌دیده.",
      startsAt: new Date(now + 2 * 24 * 3600_000),
      endsAt: new Date(now + 4 * 24 * 3600_000),
      maxScore: 50,
      gamificationEnabled: false,
    },
  });

  const completed = await db.competition.create({
    data: {
      ...base,
      title: "هکاتون تحلیل داده فروش",
      description:
        "با تحلیل داده‌های فروش، بینش‌های کاربردی استخراج کنید و داشبورد پیشنهادی خود را ارائه دهید.",
      rules: "ارسال PDF گزارش تحلیلی و فایل ZIP سورس‌کد.",
      startsAt: new Date(now - 6 * 24 * 3600_000),
      endsAt: new Date(now - 24 * 3600_000),
      maxScore: 100,
      resultsAt: null,
    },
  });

  // پاسخ داوری‌شده برای صفحه نتیجه
  const submission = await db.competitionSubmission.create({
    data: {
      competitionId: completed.id,
      studentId: student.id,
      status: "GRADED",
      firstSubmittedAt: new Date(now - 3 * 24 * 3600_000),
      lastSubmittedAt: new Date(now - 2 * 24 * 3600_000),
    },
  });
  const version = await db.competitionSubmissionVersion.create({
    data: {
      submissionId: submission.id,
      versionNo: 1,
      note: "گزارش نهایی همراه با سورس‌کد تحلیل.",
      submittedAt: new Date(now - 2 * 24 * 3600_000),
      isFinal: true,
    },
  });
  const key = `uploads/competitions/${completed.id}/submissions/${student.id}/v1-demo.pdf`;
  await fs.mkdir(path.dirname(path.resolve("storage", key)), { recursive: true });
  await fs.writeFile(path.resolve("storage", key), pdfBytes());
  await db.competitionSubmissionFile.create({
    data: {
      versionId: version.id,
      originalName: "data-analysis-report.pdf",
      storedName: "v1-demo.pdf",
      filePath: key,
      mimeType: "application/pdf",
      fileSize: pdfBytes().length,
    },
  });
  const judgment = await db.competitionJudgment.create({
    data: {
      competitionId: completed.id,
      submissionId: submission.id,
      versionId: version.id,
      studentId: student.id,
      score: 88,
      maxScore: 100,
      feedback:
        "تحلیل عمیق و خوانا بود؛ نمودارها دقیق و پیشنهادها کاربردی. برای امتیاز کامل، بخش پیش‌بینی روند را کامل‌تر کنید.",
      judgeId: teacher.id,
      judgeName: teacher.fullName,
      isCurrent: true,
    },
  });
  await db.competitionScore.create({
    data: {
      competitionId: completed.id,
      studentId: student.id,
      judgmentId: judgment.id,
      courseId: course.id,
      score: 88,
      maxScore: 100,
      monthKey: new Date(now).toISOString().slice(0, 7),
      submittedAt: new Date(now - 2 * 24 * 3600_000),
      judgedAt: new Date(now - 20 * 3600_000),
    },
  });

  await db.competitionAuditLog.create({
    data: {
      competitionId: completed.id,
      actorId: teacher.id,
      actorName: teacher.fullName,
      actorRole: "TEACHER",
      action: "JUDGMENT_RECORDED",
      details: "هنرجو آرمین رضایی — امتیاز ۸۸",
    },
  });

  // تیکت پشتیبانی برای بخش «پیام و پشتیبانی»
  const ticket = await db.ticket.create({
    data: {
      studentId: student.id,
      teacherId: teacher.id,
      courseId: course.id,
      subject: "سؤال درباره معیارهای داوری مسابقه",
      status: "ANSWERED",
    },
  });
  await db.ticketMessage.createMany({
    data: [
      {
        ticketId: ticket.id,
        senderId: student.id,
        senderName: student.fullName,
        senderRole: "STUDENT",
        messageBody:
          "سلام، برای مسابقه چت‌بات، استفاده از API آماده مجاز است یا باید مدل را خودمان پیاده‌سازی کنیم؟",
      },
      {
        ticketId: ticket.id,
        senderId: teacher.id,
        senderName: teacher.fullName,
        senderRole: "TEACHER",
        messageBody:
          "سلام آرمین جان؛ استفاده از API آماده آزاد است، اما کیفیت طراحی گفت‌وگو و منطق پاسخ‌دهی امتیاز اصلی را دارد.",
      },
    ],
  });

  await fs.writeFile(
    STATE_FILE,
    JSON.stringify(
      {
        userIds,
        courseIds: [course.id],
        competitionIds: [active.id, scheduled.id, completed.id],
        ticketIds: [ticket.id],
      },
      null,
      2
    )
  );

  console.log(
    JSON.stringify(
      {
        student: student.username,
        teacher: teacher.username,
        admin: admin.username,
        password: PASSWORD,
        activeCompetitionId: active.id,
        completedCompetitionId: completed.id,
      },
      null,
      2
    )
  );
}

const isClean = process.argv.includes("--clean");
(isClean ? clean() : seed())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
