/**
 * تست و سنجش زمان‌بندی مسابقات + پایان خودکار/دستی
 *
 *   npm run test:competitions-timing
 *
 * روی یک کپی ایزوله از `prisma/dev.db` اجرا می‌شود؛ دیتابیس اصلی دست نمی‌خورد.
 *
 * پوشش:
 *   ۱) تبدیل زمان با منطقه زمانی تهران، مستقل از منطقه زمانی سرور
 *   ۲) وضعیت قبل/در/پایان مسابقه و مرز زمان پایان (قفل ارسال)
 *   ۳) شمارش معکوس بر پایه ساعت سرور (جبران ساعت دستگاه)
 *   ۴) شروع خودکار و پایان خودکار (نهایی‌سازی پایدار و تکرارناپذیر)
 *   ۵) پایان دستی: ادمین، مدرس مجاز، مدرس غیرمجاز، پایان دوباره
 *   ۶) رقابت هم‌زمان پایان خودکار و دستی
 *   ۷) حفظ پاسخ‌ها، نسخه‌ها، امتیازها و سوابق داوری
 *   ۸) ثبت Audit Log با وضعیت قبلی/جدید و انجام‌دهنده
 *   ۹) پایداری وضعیت پس از بازخوانی (Refresh/ورود مجدد)
 *  ۱۰) سنجش قبل/بعد فیلتر «پایان‌یافته» و پیمایش نهایی‌سازی
 */
import { promises as fs } from "fs";
import path from "path";

const TMP_DB = path.join("storage", "bench", "competitions-timing-test.db");

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`✔ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.error(`✘ ${name}`, detail ?? "");
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

async function timeIt(fn: () => Promise<unknown>, runs = 7): Promise<number> {
  const samples: number[] = [];
  for (let index = 0; index < runs; index += 1) {
    const start = performance.now();
    await fn();
    samples.push(performance.now() - start);
  }
  return Math.round(median(samples) * 100) / 100;
}

const MINUTE = 60_000;

/** ساخت مسابقه آزمایشی با کمترین داده لازم */
async function makeCompetition(
  db: import("@prisma/client").PrismaClient,
  input: {
    marker: string;
    startsAt: Date;
    endsAt: Date;
    status?: string;
    isActive?: boolean;
    organizerId?: number | null;
    createdById?: number | null;
    audienceType?: string;
    endedAt?: Date | null;
  }
) {
  return db.competition.create({
    data: {
      title: `مسابقه ${input.marker}`,
      description: "تست زمان‌بندی",
      rules: "",
      organizerId: input.organizerId ?? null,
      organizerName: "برگزارکننده تست",
      organizerRole: "ADMIN",
      audienceType: input.audienceType ?? "GLOBAL",
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      status: input.status ?? "SCHEDULED",
      isActive: input.isActive ?? true,
      endedAt: input.endedAt ?? null,
      createdById: input.createdById ?? null,
    },
  });
}

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), TMP_DB);
  await fs.rm(`${TMP_DB}-journal`, { force: true }).catch(() => undefined);
  process.env.DATABASE_URL = `file:${path.resolve(TMP_DB)}`;

  const { db } = await import("../src/lib/db");
  const timing = await import("../src/lib/competition-time");
  const schedule = await import("../src/lib/competition-schedule");
  const competitionsLib = await import("../src/lib/competitions");

  const stamp = Date.now().toString(36);
  const createdIds: number[] = [];

  try {
    // ============================================================
    // ۱) تبدیل زمان — منطقه زمانی تهران مستقل از منطقه سرور
    // ============================================================
    const tehranWall = timing.parseCompetitionDateTime("2026-12-08T14:30");
    check(
      "ساعت دیواری تهران ۱۴:۳۰ → 11:00Z مستقل از منطقه زمانی سرور",
      tehranWall?.toISOString() === "2026-12-08T11:00:00.000Z",
      tehranWall?.toISOString()
    );
    check(
      "ورودی دارای منطقه (+03:30) همان لحظه را می‌دهد",
      timing.parseCompetitionDateTime("2026-12-08T14:30:00+03:30")?.toISOString() ===
        "2026-12-08T11:00:00.000Z"
    );
    check(
      "ورودی ISO با Z بدون تغییر تفسیر می‌شود",
      timing.parseCompetitionDateTime("2026-12-08T11:00:00.000Z")?.toISOString() ===
        "2026-12-08T11:00:00.000Z"
    );
    check(
      "تاریخ بدون ساعت = نیمه‌شب تهران",
      timing.parseCompetitionDateTime("2026-12-08")?.toISOString() ===
        "2026-12-07T20:30:00.000Z",
      timing.parseCompetitionDateTime("2026-12-08")?.toISOString()
    );
    check("رشته نامعتبر → null", timing.parseCompetitionDateTime("not-a-date") === null);

    // همان روز و روزهای متفاوت
    const sameDayStart = timing.parseCompetitionDateTime("2026-12-08T09:00");
    const sameDayEnd = timing.parseCompetitionDateTime("2026-12-08T18:00");
    const crossDayStart = timing.parseCompetitionDateTime("2026-12-08T22:00");
    const crossDayEnd = timing.parseCompetitionDateTime("2026-12-09T02:00");
    check(
      "شروع و پایان در یک روز ترتیب درست دارند",
      Boolean(sameDayStart && sameDayEnd && sameDayEnd.getTime() > sameDayStart.getTime())
    );
    check(
      "شروع و پایان در روزهای متفاوت درست محاسبه می‌شوند",
      Boolean(crossDayStart && crossDayEnd && crossDayEnd.getTime() > crossDayStart.getTime())
    );

    // ============================================================
    // ۲) وضعیت‌ها و مرز پایان
    // ============================================================
    const base = {
      status: "SCHEDULED",
      isActive: true,
      isArchived: false,
      startsAt: new Date("2026-12-08T10:00:00.000Z"),
      endsAt: new Date("2026-12-08T12:00:00.000Z"),
    };
    check(
      "قبل از شروع → SCHEDULED",
      timing.competitionPhase(base, new Date("2026-12-08T09:00:00.000Z")) === "SCHEDULED"
    );
    check(
      "شروع خودکار در زمان تعیین‌شده → ACTIVE",
      timing.competitionPhase(base, new Date("2026-12-08T10:00:00.000Z")) === "ACTIVE"
    );
    check(
      "داخل بازه → ACTIVE و ارسال باز",
      timing.competitionPhase(base, new Date("2026-12-08T11:00:00.000Z")) === "ACTIVE" &&
        timing.isSubmissionOpen(base, new Date("2026-12-08T11:00:00.000Z"))
    );
    check(
      "دقیقاً در مرز پایان → COMPLETED و ارسال قفل",
      timing.competitionPhase(base, new Date("2026-12-08T12:00:00.000Z")) === "COMPLETED" &&
        !timing.isSubmissionOpen(base, new Date("2026-12-08T12:00:00.000Z"))
    );
    check(
      "پس از پایان → COMPLETED",
      timing.competitionPhase(base, new Date("2026-12-08T12:00:01.000Z")) === "COMPLETED"
    );
    check(
      "پیش‌نویس و لغوشده وضعیت درست می‌گیرند",
      timing.competitionPhase({ ...base, isActive: false }, new Date()) === "DRAFT" &&
        timing.competitionPhase({ ...base, status: "CANCELLED" }, new Date()) === "CANCELLED"
    );
    check(
      "مسابقه‌ای که زمان پایانش گذشته ولی وضعیتش SCHEDULED مانده، فعال نمایش داده نمی‌شود",
      timing.competitionPhase(
        { ...base, status: "SCHEDULED" },
        new Date("2026-12-09T00:00:00.000Z")
      ) === "COMPLETED"
    );

    const manuallyEnded = {
      ...base,
      endedAt: new Date("2026-12-08T11:00:00.000Z"),
    };
    check(
      "پایان دستی پیش از زمان تعیین‌شده → COMPLETED",
      timing.competitionPhase(manuallyEnded, new Date("2026-12-08T11:30:00.000Z")) ===
        "COMPLETED" &&
        !timing.isSubmissionOpen(manuallyEnded, new Date("2026-12-08T11:30:00.000Z"))
    );
    check(
      "پیام قفل پایان دستی متمایز است",
      (timing.submissionLockReason(manuallyEnded, new Date("2026-12-08T11:30:00.000Z")) ?? "")
        .includes("برگزارکننده")
    );

    // ============================================================
    // ۳) شمارش معکوس بر پایه ساعت سرور
    // ============================================================
    const target = "2026-12-08T12:00:00.000Z";
    const serverNow = "2026-12-08T11:00:00.000Z";
    const deviceNow = new Date("2026-12-08T13:00:00.000Z").getTime(); // ساعت دستگاه ۲ ساعت جلو
    const offset = timing.serverClockOffsetMs(serverNow, deviceNow);
    check(
      "اختلاف ساعت دستگاه با سرور جبران می‌شود",
      timing.countdownRemainingMs(target, offset, deviceNow) === 60 * MINUTE
    );
    const deviceNow2 = new Date("2026-12-08T09:00:00.000Z").getTime(); // دستگاه عقب
    const offset2 = timing.serverClockOffsetMs(serverNow, deviceNow2);
    check(
      "ساعت عقب دستگاه هم شمارش را خراب نمی‌کند",
      timing.countdownRemainingMs(target, offset2, deviceNow2) === 60 * MINUTE
    );
    check(
      "پس از پایان، شمارش منفی می‌شود (سرور مرجع است)",
      timing.countdownRemainingMs(
        target,
        timing.serverClockOffsetMs(serverNow, new Date(serverNow).getTime()),
        new Date("2026-12-08T12:30:00.000Z").getTime()
      ) < 0
    );

    // ============================================================
    // ۴) کاربران و داده آزمایشی
    // ============================================================
    const admin = await db.user.create({
      data: {
        fullName: `مدیر ${stamp}`,
        username: `ucomp-admin-${stamp}`,
        passwordHash: "x",
        role: "ADMIN",
      },
    });
    const teacherOwner = await db.user.create({
      data: {
        fullName: `مدرس مجاز ${stamp}`,
        username: `ucomp-towner-${stamp}`,
        passwordHash: "x",
        role: "TEACHER",
      },
    });
    const teacherOther = await db.user.create({
      data: {
        fullName: `مدرس غیرمجاز ${stamp}`,
        username: `ucomp-tother-${stamp}`,
        passwordHash: "x",
        role: "TEACHER",
      },
    });
    const student = await db.user.create({
      data: {
        fullName: `هنرجو ${stamp}`,
        username: `ucomp-student-${stamp}`,
        passwordHash: "x",
        role: "STUDENT",
      },
    });

    const now = new Date();
    const asActor = (
      user: { id: number; fullName: string; username: string },
      role: "ADMIN" | "TEACHER" | "STUDENT"
    ) => ({
      id: user.id,
      fullName: user.fullName,
      username: user.username,
      role,
      isActive: true,
    });
    const activeStart = new Date(now.getTime() - 30 * MINUTE);
    const activeEnd = new Date(now.getTime() + 30 * MINUTE);

    // مسابقه فعال با پاسخ و داوری برای بررسی حفظ داده
    const activeCompetition = await makeCompetition(db, {
      marker: `فعال-${stamp}`,
      startsAt: activeStart,
      endsAt: activeEnd,
      organizerId: teacherOwner.id,
      createdById: teacherOwner.id,
      audienceType: "SELECTED",
    });
    createdIds.push(activeCompetition.id);
    await db.competitionParticipant.create({
      data: { competitionId: activeCompetition.id, studentId: student.id },
    });

    const submission = await db.competitionSubmission.create({
      data: {
        competitionId: activeCompetition.id,
        studentId: student.id,
        status: "GRADED",
        firstSubmittedAt: new Date(now.getTime() - 20 * MINUTE),
        lastSubmittedAt: new Date(now.getTime() - 20 * MINUTE),
      },
    });
    const version = await db.competitionSubmissionVersion.create({
      data: {
        submissionId: submission.id,
        versionNo: 1,
        note: "نسخه اول",
        submittedAt: new Date(now.getTime() - 20 * MINUTE),
        isFinal: true,
      },
    });
    await db.competitionJudgment.create({
      data: {
        competitionId: activeCompetition.id,
        submissionId: submission.id,
        versionId: version.id,
        studentId: student.id,
        score: 82,
        maxScore: 100,
        feedback: "خوب",
        judgeId: teacherOwner.id,
        judgeName: teacherOwner.fullName,
        isCurrent: true,
      },
    });
    await db.competitionScore.create({
      data: {
        competitionId: activeCompetition.id,
        studentId: student.id,
        courseId: null,
        score: 82,
        maxScore: 100,
        monthKey: "2026-12",
        submittedAt: new Date(now.getTime() - 20 * MINUTE),
      },
    });

    check(
      "شروع خودکار: مسابقه زمان‌بندی‌شده بدون هیچ Grid/Timer در بازه فعال است",
      timing.competitionPhase(activeCompetition, now) === "ACTIVE"
    );

    const snapshot = async () => ({
      submissions: await db.competitionSubmission.count({
        where: { competitionId: activeCompetition.id },
      }),
      versions: await db.competitionSubmissionVersion.count({
        where: { submissionId: submission.id },
      }),
      judgments: await db.competitionJudgment.count({
        where: { competitionId: activeCompetition.id },
      }),
      scores: await db.competitionScore.count({
        where: { competitionId: activeCompetition.id },
      }),
    });
    const before = await snapshot();

    // ============================================================
    // ۵) پایان دستی — کنترل دسترسی
    // ============================================================
    const denied = await schedule.endCompetitionManually({
      competitionId: activeCompetition.id,
      actor: asActor(teacherOther, "TEACHER"),
    });
    check(
      "مدرس غیرمجاز نمی‌تواند مسابقه را پایان دهد (سمت سرور)",
      !denied.ok && denied.status === 403,
      denied
    );
    const stillActive = await db.competition.findUniqueOrThrow({
      where: { id: activeCompetition.id },
    });
    check("تلاش غیرمجاز وضعیت مسابقه را تغییر نمی‌دهد", stillActive.endedAt === null);

    // ============================================================
    // ۶) پایان دستی توسط مدرس مجاز
    // ============================================================
    const teacherEnd = await schedule.endCompetitionManually({
      competitionId: activeCompetition.id,
      actor: asActor(teacherOwner, "TEACHER"),
      reason: "پایان زودتر از موعد",
    });
    check("مدرس مجاز (برگزارکننده) مسابقه را پایان می‌دهد", teacherEnd.ok, teacherEnd);

    const ended = await db.competition.findUniqueOrThrow({
      where: { id: activeCompetition.id },
    });
    check(
      "وضعیت و زمان واقعی پایان ثبت می‌شود",
      ended.status === "COMPLETED" &&
        ended.endedAt !== null &&
        ended.endSource === "MANUAL" &&
        ended.endedByName === teacherOwner.fullName &&
        ended.endReason === "پایان زودتر از موعد",
      { status: ended.status, endedAt: ended.endedAt, source: ended.endSource }
    );
    check(
      "ارسال پاسخ بلافاصله پس از پایان دستی قفل است",
      !timing.isSubmissionOpen(ended, new Date())
    );

    const manualAudit = await db.competitionAuditLog.findMany({
      where: { competitionId: activeCompetition.id, action: schedule.COMPETITION_MANUAL_END_ACTION },
    });
    check(
      "Audit Log کامل ثبت شد (کنشگر، نقش، وضعیت قبلی/جدید)",
      manualAudit.length === 1 &&
        manualAudit[0].actorId === teacherOwner.id &&
        manualAudit[0].actorRole === "TEACHER" &&
        manualAudit[0].details.includes("SCHEDULED") &&
        manualAudit[0].details.includes("COMPLETED"),
      manualAudit.map((row) => row.details)
    );

    const after = await snapshot();
    check(
      "پاسخ‌ها، نسخه‌ها، امتیازها و داوری پس از پایان دستی حفظ می‌شوند",
      JSON.stringify(before) === JSON.stringify(after),
      { before, after }
    );
    const scoreRow = await db.competitionScore.findFirstOrThrow({
      where: { competitionId: activeCompetition.id },
    });
    check("امتیاز و رتبه تغییری نمی‌کند", scoreRow.score === 82 && scoreRow.isActive);

    // ============================================================
    // ۷) جلوگیری از پایان دوباره
    // ============================================================
    const again = await schedule.endCompetitionManually({
      competitionId: activeCompetition.id,
      actor: asActor(admin, "ADMIN"),
    });
    check(
      "پایان دوباره مسابقه ممکن نیست و عملیات تکراری انجام نمی‌شود",
      !again.ok && again.status === 409 && again.alreadyEnded === true,
      again
    );
    const auditCountAfterAgain = await db.competitionAuditLog.count({
      where: { competitionId: activeCompetition.id, action: schedule.COMPETITION_MANUAL_END_ACTION },
    });
    check("تعداد سابقه پایان دستی تکراری نشد", auditCountAfterAgain === 1);

    // ============================================================
    // ۸) اعلان پایان برای مخاطبان
    // ============================================================
    const endedNotice = await db.notification.count({
      where: {
        userId: student.id,
        dedupeKey: `notif:comp-manual-end:${activeCompetition.id}:u${student.id}`,
      },
    });
    check("اعلان پایان مسابقه برای هنرجوی مجاز ثبت شد", endedNotice === 1, endedNotice);

    // ============================================================
    // ۹) پایان دستی توسط ادمین + مسابقه پیش‌نویس/لغوشده
    // ============================================================
    const adminCompetition = await makeCompetition(db, {
      marker: `ادمین-${stamp}`,
      startsAt: new Date(now.getTime() + 10 * MINUTE),
      endsAt: new Date(now.getTime() + 70 * MINUTE),
      organizerId: teacherOther.id,
      createdById: teacherOther.id,
    });
    createdIds.push(adminCompetition.id);
    const adminEnd = await schedule.endCompetitionManually({
      competitionId: adminCompetition.id,
      actor: asActor(admin, "ADMIN"),
    });
    check("ادمین مسابقه زمان‌بندی‌شده (شروع‌نشده) را پایان می‌دهد", adminEnd.ok, adminEnd);

    const draftCompetition = await makeCompetition(db, {
      marker: `پیش‌نویس-${stamp}`,
      startsAt: new Date(now.getTime() + 10 * MINUTE),
      endsAt: new Date(now.getTime() + 70 * MINUTE),
      status: "DRAFT",
      isActive: false,
    });
    createdIds.push(draftCompetition.id);
    const draftEnd = await schedule.endCompetitionManually({
      competitionId: draftCompetition.id,
      actor: asActor(admin, "ADMIN"),
    });
    check("مسابقه پیش‌نویس پایان دستی نمی‌گیرد", !draftEnd.ok && draftEnd.status === 409, draftEnd);

    const cancelledCompetition = await makeCompetition(db, {
      marker: `لغو-${stamp}`,
      startsAt: new Date(now.getTime() + 10 * MINUTE),
      endsAt: new Date(now.getTime() + 70 * MINUTE),
      status: "CANCELLED",
    });
    createdIds.push(cancelledCompetition.id);
    const cancelledEnd = await schedule.endCompetitionManually({
      competitionId: cancelledCompetition.id,
      actor: asActor(admin, "ADMIN"),
    });
    check(
      "مسابقه لغوشده پایان دستی نمی‌گیرد",
      !cancelledEnd.ok && cancelledEnd.status === 409,
      cancelledEnd
    );

    // ============================================================
    // ۱۰) پایان خودکار
    // ============================================================
    const autoEndsAt = new Date(now.getTime() - 5 * MINUTE);
    const autoCompetition = await makeCompetition(db, {
      marker: `خودکار-${stamp}`,
      startsAt: new Date(now.getTime() - 65 * MINUTE),
      endsAt: autoEndsAt,
    });
    createdIds.push(autoCompetition.id);
    check(
      "پیش از نهایی‌سازی، پایان خودکار از ساعت سرور تشخیص داده می‌شود",
      timing.competitionPhase(autoCompetition, now) === "COMPLETED"
    );
    const autoFinalized = await schedule.finalizeExpiredCompetitions(now);
    check("پایان خودکار دست‌کم یک مسابقه را نهایی کرد", autoFinalized >= 1, autoFinalized);

    const autoRow = await db.competition.findUniqueOrThrow({
      where: { id: autoCompetition.id },
    });
    check(
      "پایان خودکار: وضعیت COMPLETED و زمان واقعی پایان = endsAt",
      autoRow.status === "COMPLETED" &&
        autoRow.endedAt?.getTime() === autoEndsAt.getTime() &&
        autoRow.endSource === "AUTO",
      { status: autoRow.status, endedAt: autoRow.endedAt, source: autoRow.endSource }
    );
    const autoAudit = await db.competitionAuditLog.count({
      where: { competitionId: autoCompetition.id, action: schedule.COMPETITION_AUTO_END_ACTION },
    });
    check("سابقه پایان خودکار ثبت شد", autoAudit === 1, autoAudit);

    const autoFinalizedAgain = await schedule.finalizeExpiredCompetitions(now);
    const autoRowAgain = await db.competition.findUniqueOrThrow({
      where: { id: autoCompetition.id },
    });
    check(
      "اجرای دوباره پایان خودکار، مسابقه را دوباره نهایی نمی‌کند",
      autoFinalizedAgain === 0 && autoRowAgain.endedAt?.getTime() === autoEndsAt.getTime(),
      autoFinalizedAgain
    );

    // ============================================================
    // ۱۱) رقابت هم‌زمان پایان خودکار و دستی
    // ============================================================
    const raceEndsAt = now;
    const raceCompetition = await makeCompetition(db, {
      marker: `هم‌زمان-${stamp}`,
      startsAt: new Date(now.getTime() - 60 * MINUTE),
      endsAt: raceEndsAt,
    });
    createdIds.push(raceCompetition.id);
    const raceSnapshot = await db.competition.findUniqueOrThrow({
      where: { id: raceCompetition.id },
    });
    const [, manualRace] = await Promise.all([
      schedule.finalizeExpiredCompetitions(now),
      schedule.endCompetitionManually({
        competitionId: raceCompetition.id,
        actor: asActor(admin, "ADMIN"),
        now: new Date(raceEndsAt.getTime() - 1),
        knownCompetition: raceSnapshot,
      }),
    ]);
    const raceRow = await db.competition.findUniqueOrThrow({
      where: { id: raceCompetition.id },
    });
    const raceEndAudits = await db.competitionAuditLog.count({
      where: {
        competitionId: raceCompetition.id,
        action: {
          in: [schedule.COMPETITION_AUTO_END_ACTION, schedule.COMPETITION_MANUAL_END_ACTION],
        },
      },
    });
    check(
      "در رقابت هم‌زمان، مسابقه فقط یک بار نهایی می‌شود",
      raceRow.status === "COMPLETED" && raceEndAudits === 1,
      { manualRace, audits: raceEndAudits, status: raceRow.status }
    );

    // ============================================================
    // ۱۲) پایداری پس از Refresh / ورود مجدد
    // ============================================================
    const reread = await db.competition.findUniqueOrThrow({
      where: { id: activeCompetition.id },
    });
    check(
      "بازخوانی از دیتابیس (Refresh/ورود مجدد) همان وضعیت پایان‌یافته را می‌دهد",
      timing.competitionPhase(reread, new Date()) === "COMPLETED" &&
        !timing.isSubmissionOpen(reread, new Date())
    );

    // فیلتر «پایان‌یافته» نباید محدوده دسترسی مدرس را نقض کند
    const teacherCompletedList = await competitionsLib.listStaffCompetitions(
      asActor(teacherOther, "TEACHER"),
      { status: "COMPLETED", includeArchived: true }
    );
    check(
      "فیلتر پایان‌یافته، محدوده دسترسی مدرس را نقض نمی‌کند",
      teacherCompletedList.every(
        (row) => row.organizerId === teacherOther.id || row.createdById === teacherOther.id
      ),
      teacherCompletedList.map((row) => row.id)
    );

    const adminCompletedList = await competitionsLib.listStaffCompetitions(
      asActor(admin, "ADMIN"),
      { status: "COMPLETED", includeArchived: true }
    );
    check(
      "فیلتر پایان‌یافته، پایان خودکار و دستی را در فهرست ادمین نشان می‌دهد",
      adminCompletedList.some((row) => row.id === activeCompetition.id) &&
        adminCompletedList.some((row) => row.id === autoCompetition.id),
      adminCompletedList.map((row) => row.id)
    );

    const unaffected = await makeCompetition(db, {
      marker: `دست‌نخورده-${stamp}`,
      startsAt: new Date(now.getTime() - 5 * MINUTE),
      endsAt: new Date(now.getTime() + 55 * MINUTE),
    });
    createdIds.push(unaffected.id);
    const unaffectedRow = await db.competition.findUniqueOrThrow({
      where: { id: unaffected.id },
    });
    check(
      "پایان یک مسابقه، مسابقه فعال دیگر را تحت تأثیر قرار نمی‌دهد",
      unaffectedRow.status === "SCHEDULED" &&
        timing.competitionPhase(unaffectedRow, new Date()) === "ACTIVE"
    );

    // ============================================================
    // ۱۳) سنجش Performance (قبل/بعد)
    // ============================================================
    const bulk = [] as Array<{
      title: string;
      organizerName: string;
      startsAt: Date;
      endsAt: Date;
      status: string;
      isActive: boolean;
    }>;
    for (let index = 0; index < 300; index += 1) {
      const past = index % 2 === 0;
      bulk.push({
        title: `سنجش ${stamp}-${index}`,
        organizerName: "سنجش",
        startsAt: new Date(now.getTime() - (past ? 120 : 10) * MINUTE),
        endsAt: past ? new Date(now.getTime() - 60 * MINUTE) : new Date(now.getTime() + 60 * MINUTE),
        status: "SCHEDULED",
        isActive: true,
      });
    }
    await db.competition.createMany({ data: bulk });

    const oldCompletedWhere = {
      status: { in: ["SCHEDULED", "COMPLETED"] as string[] },
      endsAt: { lt: now },
    };
    const newCompletedWhere = {
      status: { in: ["SCHEDULED", "COMPLETED"] as string[] },
      OR: [{ endedAt: { not: null } }, { endsAt: { lt: now } }],
    };
    const oldCompletedMs = await timeIt(() =>
      db.competition.findMany({ where: oldCompletedWhere, select: { id: true }, take: 60 })
    );
    const newCompletedMs = await timeIt(() =>
      db.competition.findMany({ where: newCompletedWhere, select: { id: true }, take: 60 })
    );

    const dueBefore = await db.competition.count({
      where: { status: "SCHEDULED", isActive: true, endedAt: null, endsAt: { lte: now } },
    });
    const sweepStart = performance.now();
    const sweepFinalized = await schedule.finalizeExpiredCompetitions(now);
    const sweepMs = Math.round((performance.now() - sweepStart) * 100) / 100;
    const idleStart = performance.now();
    const idleFinalized = await schedule.finalizeExpiredCompetitions(now);
    const idleSweepMs = Math.round((performance.now() - idleStart) * 100) / 100;

    check(
      "پیمایش نهایی‌سازی مسابقات منقضی را می‌بندد و اجرای دوم کاری ندارد",
      sweepFinalized === Math.min(dueBefore, 200) && idleFinalized === 0,
      { dueBefore, sweepFinalized, idleFinalized }
    );

    // مقایسه خالص محاسبه وضعیت: نسخه قبل (بدون پایان دستی) و بعد
    const rows = bulk.map((row, index) => ({
      status: row.status,
      isActive: true,
      isArchived: false,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      endedAt: index % 5 === 0 ? new Date(row.endsAt.getTime() - MINUTE) : null,
    }));
    const oldPhase = (competition: (typeof rows)[number], reference: Date) => {
      if (!competition.isActive || competition.status === "DRAFT") return "DRAFT";
      if (reference.getTime() < competition.startsAt.getTime()) return "SCHEDULED";
      if (reference.getTime() > competition.endsAt.getTime()) return "COMPLETED";
      return "ACTIVE";
    };
    const iterations = 200_000;
    const t0 = performance.now();
    for (let index = 0; index < iterations; index += 1) {
      oldPhase(rows[index % rows.length], now);
    }
    const oldPhaseMs = performance.now() - t0;
    const t1 = performance.now();
    for (let index = 0; index < iterations; index += 1) {
      timing.competitionPhase(rows[index % rows.length], now);
    }
    const newPhaseMs = performance.now() - t1;

    console.log("");
    console.log("── مقایسه Performance ─────────────────────────────");
    console.log(
      `فیلتر «پایان‌یافته» (شامل پایان دستی): قبل ${oldCompletedMs}ms → بعد ${newCompletedMs}ms`
    );
    console.log(
      `پیمایش نهایی‌سازی: ${dueBefore} مسابقه منقضی → ${sweepMs}ms | اجرای بی‌کار ${idleSweepMs}ms`
    );
    console.log(
      `محاسبه وضعیت ${iterations.toLocaleString("en-US")} بار: قبل ${oldPhaseMs.toFixed(2)}ms → بعد ${newPhaseMs.toFixed(2)}ms`
    );
    console.log("───────────────────────────────────────────────────");
    console.log("");

    check(
      "فیلتر «پایان‌یافته» جدید نسبت به قبل کندتر از ۲ برابر نشده است",
      newCompletedMs <= Math.max(oldCompletedMs * 2, oldCompletedMs + 5),
      { oldCompletedMs, newCompletedMs }
    );
  } catch (error) {
    fail += 1;
    failures.push("خطای اجرای تست");
    console.error("خطای غیرمنتظره:", error);
  } finally {
    if (createdIds.length > 0) {
      await db.competitionAuditLog
        .deleteMany({ where: { competitionId: { in: createdIds } } })
        .catch(() => undefined);
      await db.competition
        .deleteMany({ where: { id: { in: createdIds } } })
        .catch(() => undefined);
    }
    await db.$disconnect().catch(() => undefined);
    await fs.rm(TMP_DB, { force: true }).catch(() => undefined);
    await fs.rm(`${TMP_DB}-journal`, { force: true }).catch(() => undefined);
  }

  console.log("");
  console.log(`نتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.log("موارد ناموفق:", failures.join(" | "));
    process.exitCode = 1;
  }
}

void main();
