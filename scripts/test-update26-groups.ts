/**
 * آپدیت ۲۶ — تست جداسازی کامل گروه‌ها در امتیاز مسابقات و اعلان گروهی
 *
 *   npx tsx scripts/test-update26-groups.ts
 *
 * پیش‌نیاز: سرور روی TEST_BASE_URL (پیش‌فرض http://localhost:3100) در حال اجرا باشد
 *   (npm run dev -- -p 3100)
 *
 * داده‌های موقت در پایان پاک می‌شوند. backfill روی یک کپی موقت از دیتابیس آزمون می‌شود.
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3100";
const STAMP = Date.now().toString(36);

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`✔ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.error(`✘ ${name}`, extra ?? "");
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function main() {
  const dbUrl = `file:${path.resolve("prisma/dev.db").replace(/\\/g, "/")}`;
  process.env.DATABASE_URL = dbUrl;

  // ایمپورت پس از تنظیم DATABASE_URL
  const gamification = await import("../src/lib/gamification");
  const leaderboard = await import("../src/lib/competition-leaderboard");
  const db = new PrismaClient();

  const createdUserIds: number[] = [];
  const createdCourseIds: number[] = [];
  const createdSessionIds: number[] = [];
  const createdCompetitionIds: number[] = [];
  const createdNotificationRequestIds: string[] = [];

  async function makeUser(label: string, role: "ADMIN" | "TEACHER" | "STUDENT") {
    const user = await db.user.create({
      data: {
        fullName: `تست۲۶ ${label} ${STAMP}`,
        username: `t26-${label}-${STAMP}`,
        passwordHash: "test-only-not-a-real-hash",
        role,
        isActive: true,
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  async function makeToken(userId: number) {
    const token = randomBytes(32).toString("base64url");
    const session = await db.authSession.create({
      data: {
        userId,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    createdSessionIds.push(session.id);
    return `inova_session=${token}`;
  }

  async function makeCompetition(input: {
    title: string;
    courseId: number;
    groupId: number;
    maxScore?: number;
  }) {
    const competition = await db.competition.create({
      data: {
        title: `${input.title} ${STAMP}`,
        organizerName: "تست",
        audienceType: "COURSE",
        courseId: input.courseId,
        groupId: input.groupId,
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        status: "ACTIVE",
        isActive: true,
        gamificationEnabled: true,
        maxScore: input.maxScore ?? 100,
      },
    });
    createdCompetitionIds.push(competition.id);
    return competition;
  }

  try {
    const admin = await makeUser("admin", "ADMIN");
    const teacherA = await makeUser("teacher-a", "TEACHER");
    const studentA1 = await makeUser("student-a1", "STUDENT");
    const studentA2 = await makeUser("student-a2", "STUDENT");
    const studentB1 = await makeUser("student-b1", "STUDENT");

    // ---------- دوره A با دو گروه A1 و A2 ----------
    const courseA = await db.course.create({
      data: {
        title: `دوره تست A ${STAMP}`,
        groups: {
          create: [
            { letter: "A", term: 1, code: "A1" },
            { letter: "A", term: 2, code: "A2" },
          ],
        },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseA.id);
    const groupA1 = courseA.groups.find((group) => group.code === "A1")!;
    const groupA2 = courseA.groups.find((group) => group.code === "A2")!;

    const courseB = await db.course.create({
      data: {
        title: `دوره تست B ${STAMP}`,
        groups: { create: [{ letter: "B", term: 1, code: "B1" }] },
      },
      include: { groups: true },
    });
    createdCourseIds.push(courseB.id);
    const groupB1 = courseB.groups[0]!;

    await db.teacherCourse.createMany({
      data: [{ teacherId: teacherA.id, courseId: courseA.id, groupId: groupA1.id }],
    });

    await db.courseEnrollment.createMany({
      data: [
        { studentId: studentA1.id, courseId: courseA.id, groupId: groupA1.id },
        { studentId: studentA2.id, courseId: courseA.id, groupId: groupA2.id },
        { studentId: studentB1.id, courseId: courseB.id, groupId: groupB1.id },
      ],
    });

    // ---------- (۱) امتیاز مسابقه گروه‌محور ----------
    const compA1 = await makeCompetition({
      title: "مسابقه A1",
      courseId: courseA.id,
      groupId: groupA1.id,
    });
    const compA2 = await makeCompetition({
      title: "مسابقه A2",
      courseId: courseA.id,
      groupId: groupA2.id,
    });
    const compB1 = await makeCompetition({
      title: "مسابقه B1",
      courseId: courseB.id,
      groupId: groupB1.id,
    });

    const now = new Date();
    const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    await db.competitionScore.createMany({
      data: [
        {
          competitionId: compA1.id,
          studentId: studentA1.id,
          courseId: courseA.id,
          groupId: groupA1.id,
          score: 90,
          maxScore: 100,
          monthKey,
          submittedAt: now,
          isActive: true,
        },
        {
          competitionId: compA2.id,
          studentId: studentA2.id,
          courseId: courseA.id,
          groupId: groupA2.id,
          score: 80,
          maxScore: 100,
          monthKey,
          submittedAt: now,
          isActive: true,
        },
        {
          competitionId: compB1.id,
          studentId: studentB1.id,
          courseId: courseB.id,
          groupId: groupB1.id,
          score: 70,
          maxScore: 100,
          monthKey,
          submittedAt: now,
          isActive: true,
        },
      ],
    });

    // داوری معتبر برای لیدربورد مسابقات (منبع لیدربورد، نتایج داوری است)
    async function makeJudgment(competitionId: number, studentId: number, score: number) {
      const submission = await db.competitionSubmission.create({
        data: { competitionId, studentId, status: "GRADED" },
      });
      const version = await db.competitionSubmissionVersion.create({
        data: { submissionId: submission.id, versionNo: 1, isFinal: true },
      });
      return db.competitionJudgment.create({
        data: {
          competitionId,
          submissionId: submission.id,
          versionId: version.id,
          studentId,
          score,
          maxScore: 100,
          judgeName: "تست۲۶",
          isCurrent: true,
        },
      });
    }
    await makeJudgment(compA1.id, studentA1.id, 90);
    await makeJudgment(compA2.id, studentA2.id, 80);
    await makeJudgment(compB1.id, studentB1.id, 70);
    leaderboard.invalidateCompetitionLeaderboardCache();

    gamification.invalidateGamificationCaches();
    const groupRankings = await gamification.computeGroupRankings([
      groupA1.id,
      groupA2.id,
      groupB1.id,
    ]);
    const a1Rows = groupRankings.get(groupA1.id) ?? [];
    const a2Rows = groupRankings.get(groupA2.id) ?? [];
    const b1Rows = groupRankings.get(groupB1.id) ?? [];

    check(
      "امتیاز مسابقه A1 در رتبه‌بندی گروه A1 حساب می‌شود",
      a1Rows.some((row) => row.studentId === studentA1.id && row.score >= 90),
      a1Rows
    );
    check(
      "امتیاز مسابقه هنرجوی A1 در رتبه گروه A2 اثر ندارد",
      !a2Rows.some((row) => row.studentId === studentA1.id) &&
        a2Rows.every((row) => row.studentId === studentA2.id),
      a2Rows
    );
    check(
      "رتبه هر هنرجو فقط بین هم‌گروهی‌هایش است (B1 مستقل)",
      b1Rows.length === 1 && b1Rows[0]!.studentId === studentB1.id,
      b1Rows
    );

    // رتبه ماهانه گروهی
    const monthlyBoards = await gamification.getMonthlyGroupLeaderboards(
      [groupA1.id, groupA2.id],
      monthKey,
      5
    );
    check(
      "برترین‌های ماه گروه A1 شامل هنرجوی A1 و بدون هنرجوی A2 است",
      (monthlyBoards.get(groupA1.id) ?? []).some((row) => row.studentId === studentA1.id) &&
        !(monthlyBoards.get(groupA1.id) ?? []).some((row) => row.studentId === studentA2.id),
      monthlyBoards.get(groupA1.id)
    );

    // ---------- (۲) لیدربورد مسابقات و گروه ----------
    const scopedA1 = await leaderboard.computeCompetitionLeaderboard({
      groupIds: [groupA1.id],
    });
    check(
      "لیدربورد مسابقات با فیلتر گروه A1 فقط هنرجوی A1 را می‌دهد",
      scopedA1.some((row) => row.studentId === studentA1.id) &&
        !scopedA1.some((row) => row.studentId === studentB1.id),
      scopedA1.map((row) => row.studentId)
    );
    const scopedB1Results = await leaderboard.computeCompetitionResults(
      compB1.id,
      null,
      { groupIds: [groupA1.id] }
    );
    check(
      "نتایج مسابقه B1 با دامنه گروه A1 خالی است",
      scopedB1Results.rows.length === 0,
      scopedB1Results.rows.length
    );

    const cookieTeacherA = await makeToken(teacherA.id);
    const cookieAdmin = await makeToken(admin.id);
    const teacherBoardPage = await fetch(`${BASE}/teacher/competitions/leaderboard`, {
      headers: { Cookie: cookieTeacherA },
      redirect: "manual",
    });
    check(
      "مدرس A1 صفحه لیدربورد مسابقات ندارد (URL مستقیم → 404)",
      teacherBoardPage.status === 404,
      teacherBoardPage.status
    );

    // ---------- (۳) اعلان گروهی ----------
    async function sendNotification(input: {
      cookie: string;
      courseId: number;
      groupIds: number[];
      title: string;
      body?: string;
      requestId?: string;
    }) {
      const requestId = input.requestId ?? randomUUID();
      createdNotificationRequestIds.push(requestId);
      const form = new FormData();
      form.set("courseId", String(input.courseId));
      form.set("requestId", requestId);
      form.set("title", input.title);
      form.set("body", input.body ?? "متن تست اعلان گروهی");
      for (const groupId of input.groupIds) form.append("groupIds", String(groupId));
      const response = await fetch(`${BASE}/api/notifications/group`, {
        method: "POST",
        headers: { Cookie: input.cookie, Origin: BASE },
        body: form,
      });
      const payload = (await response.json().catch(() => ({}))) as {
        recipients?: number;
        error?: string;
      };
      return { status: response.status, payload, requestId };
    }

    const forbidden = await sendNotification({
      cookie: cookieTeacherA,
      courseId: courseB.id,
      groupIds: [groupB1.id],
      title: `اعلان غیرمجاز ${STAMP}`,
    });
    check("ارسال مدرس A1 به گروه B1 → 403", forbidden.status === 403, forbidden);

    const noGroup = await sendNotification({
      cookie: cookieAdmin,
      courseId: courseA.id,
      groupIds: [],
      title: `اعلان بدون گروه ${STAMP}`,
    });
    check("ارسال بدون انتخاب گروه → 400", noGroup.status === 400, noGroup);

    const ownGroup = await sendNotification({
      cookie: cookieTeacherA,
      courseId: courseA.id,
      groupIds: [groupA1.id],
      title: `اعلان گروه A1 ${STAMP}`,
    });
    check("ارسال مدرس A1 به گروه خودش → 201", ownGroup.status === 201, ownGroup);
    const ownTitle = `اعلان گروه A1 ${STAMP}`;
    const notifA1 = await db.notification.count({
      where: { userId: studentA1.id, title: ownTitle },
    });
    const notifA2 = await db.notification.count({
      where: { userId: studentA2.id, title: ownTitle },
    });
    const notifB1 = await db.notification.count({
      where: { userId: studentB1.id, title: ownTitle },
    });
    check("اعلان گروه A1 به هنرجوی A1 می‌رسد", notifA1 === 1, notifA1);
    check("اعلان گروه A1 به هنرجوی A2 نمی‌رسد", notifA2 === 0, notifA2);
    check("اعلان گروه A1 به هنرجوی B1 نمی‌رسد", notifB1 === 0, notifB1);
    const storedNotif = await db.notification.findFirst({
      where: { userId: studentA1.id, title: ownTitle },
      select: { groupId: true },
    });
    check("اعلان گروهی groupId گروه خودش را دارد", storedNotif?.groupId === groupA1.id, storedNotif);

    const duplicate = await sendNotification({
      cookie: cookieTeacherA,
      courseId: courseA.id,
      groupIds: [groupA1.id],
      title: `اعلان تکرار ${STAMP}`,
      requestId: ownGroup.requestId,
    });
    check("ارسال دوباره با همان requestId → 409 (بدون تکرار)", duplicate.status === 409, duplicate);

    const adminMulti = await sendNotification({
      cookie: cookieAdmin,
      courseId: courseA.id,
      groupIds: [groupA1.id, groupA2.id],
      title: `اعلان ادمین چندگروهی ${STAMP}`,
    });
    check("ادمین به چند گروه یک دوره ارسال می‌کند → 201", adminMulti.status === 201, adminMulti);
    const multiA1 = await db.notification.count({
      where: { userId: studentA1.id, title: `اعلان ادمین چندگروهی ${STAMP}` },
    });
    const multiA2 = await db.notification.count({
      where: { userId: studentA2.id, title: `اعلان ادمین چندگروهی ${STAMP}` },
    });
    check(
      "اعلان چندگروهی ادمین به هنرجویان هر دو گروه می‌رسد",
      multiA1 === 1 && multiA2 === 1,
      { multiA1, multiA2 }
    );
    check(
      "شمارش گیرندگان پاسخ برابر اعضای گروه‌ها است",
      adminMulti.payload.recipients === 2,
      adminMulti.payload
    );

    const audit = await db.auditLog.findFirst({
      where: { action: "GROUP_NOTIFICATION_SENT", actorId: admin.id },
      orderBy: { createdAt: "desc" },
      select: { details: true, entityType: true },
    });
    check(
      "ارسال گروهی در Audit Log ثبت می‌شود",
      Boolean(audit) && audit!.entityType === "NotificationBroadcast",
      audit
    );

    // ---------- (۴) انتقال هنرجو: امتیاز قدیمی با گروه قبلی می‌ماند ----------
    await db.courseEnrollment.update({
      where: {
        studentId_courseId: { studentId: studentA1.id, courseId: courseA.id },
      },
      data: { groupId: groupA2.id },
    });
    const oldScore = await db.competitionScore.findFirst({
      where: { studentId: studentA1.id, competitionId: compA1.id },
      select: { groupId: true },
    });
    check("پس از انتقال، groupId امتیاز قدیمی A1 باقی می‌ماند", oldScore?.groupId === groupA1.id, oldScore);

    gamification.invalidateGamificationCaches();
    const afterTransfer = await gamification.computeGroupRankings([
      groupA1.id,
      groupA2.id,
    ]);
    check(
      "امتیاز قدیمی هنرجوی منتقل‌شده در رتبه A2 نمی‌آید",
      !(afterTransfer.get(groupA2.id) ?? []).some((row) => row.studentId === studentA1.id),
      afterTransfer.get(groupA2.id)
    );
    check(
      "امتیاز قدیمی هنرجوی منتقل‌شده در رتبه A1 می‌ماند",
      (afterTransfer.get(groupA1.id) ?? []).some((row) => row.studentId === studentA1.id),
      afterTransfer.get(groupA1.id)
    );

    // ---------- (۵) backfill روی کپی دیتابیس ----------
    const shadowPath = path.resolve(`tmp-shadow-update26-${STAMP}.db`);
    await fs.copyFile(path.resolve("prisma/dev.db"), shadowPath);
    const shadowUrl = `file:${shadowPath.replace(/\\/g, "/")}`;
    const shadow = new PrismaClient({ datasources: { db: { url: shadowUrl } } });
    try {
      const beforeTotal = await shadow.competitionScore.count();
      const beforeWithGroup = await shadow.competitionScore.count({
        where: { groupId: { not: null } },
      });
      // ردیف‌های آزمایشی با groupId خالی، شبیه امتیازهای قبل از migration
      await shadow.$executeRawUnsafe(
        `UPDATE "CompetitionScore" SET "groupId" = NULL WHERE "competitionId" IN (${createdCompetitionIds.join(
          ","
        )})`
      );
      const nullBefore = await shadow.competitionScore.count({ where: { groupId: null } });

      await shadow.$executeRawUnsafe(`
        UPDATE "CompetitionScore"
        SET "groupId" = (SELECT c."groupId" FROM "Competition" c WHERE c."id" = "CompetitionScore"."competitionId")
        WHERE "groupId" IS NULL AND EXISTS (
          SELECT 1 FROM "Competition" c
          WHERE c."id" = "CompetitionScore"."competitionId" AND c."groupId" IS NOT NULL
        )
      `);
      await shadow.$executeRawUnsafe(`
        UPDATE "CompetitionScore"
        SET "groupId" = (
          SELECT e."groupId" FROM "CourseEnrollment" e
          WHERE e."studentId" = "CompetitionScore"."studentId"
            AND e."courseId" = "CompetitionScore"."courseId"
        )
        WHERE "groupId" IS NULL AND "courseId" IS NOT NULL AND EXISTS (
          SELECT 1 FROM "CourseEnrollment" e
          WHERE e."studentId" = "CompetitionScore"."studentId"
            AND e."courseId" = "CompetitionScore"."courseId" AND e."groupId" IS NOT NULL
        )
      `);

      const afterTotal = await shadow.competitionScore.count();
      const nullAfter = await shadow.competitionScore.count({ where: { groupId: null } });
      const ownRows = await shadow.competitionScore.findMany({
        where: { competitionId: { in: createdCompetitionIds } },
        select: { competitionId: true, studentId: true, groupId: true },
      });
      const compGroup = new Map<number, number>([
        [compA1.id, groupA1.id],
        [compA2.id, groupA2.id],
        [compB1.id, groupB1.id],
      ]);
      check(
        "backfill: تعداد ردیف‌ها قبل و بعد برابر است",
        beforeTotal === afterTotal,
        { beforeTotal, afterTotal }
      );
      check("backfill: پیش از اجرا ردیف بدون گروه وجود دارد", nullBefore > 0, nullBefore);
      check("backfill: پس از اجرا هیچ ردیف بدون گروه نماند", nullAfter === 0, nullAfter);
      check(
        "backfill: groupId از گروه مسابقه درست پر شد",
        ownRows.every((row) => row.groupId === compGroup.get(row.competitionId)),
        ownRows
      );
      check(
        "backfill: ردیف‌های دارای گروه قبلی دست‌نخورده ماندند",
        beforeWithGroup <= (await shadow.competitionScore.count({ where: { groupId: { not: null } } })),
        beforeWithGroup
      );
    } finally {
      await shadow.$disconnect();
      await fs.rm(shadowPath, { force: true });
    }
  } finally {
    // ---------- پاک‌سازی ----------
    if (createdCompetitionIds.length > 0) {
      await db.competitionScore.deleteMany({
        where: { competitionId: { in: createdCompetitionIds } },
      });
      await db.competitionJudgment.deleteMany({
        where: { competitionId: { in: createdCompetitionIds } },
      });
      await db.competitionSubmissionVersion.deleteMany({
        where: { submission: { competitionId: { in: createdCompetitionIds } } },
      });
      await db.competitionSubmission.deleteMany({
        where: { competitionId: { in: createdCompetitionIds } },
      });
      await db.competition.deleteMany({ where: { id: { in: createdCompetitionIds } } });
    }
    await db.notification.deleteMany({
      where: {
        OR: [
          { userId: { in: createdUserIds } },
          ...createdNotificationRequestIds.map((requestId) => ({
            dedupeKey: { startsWith: `notif:group:${requestId}:` },
          })),
        ],
      },
    });
    await db.teacherCourse.deleteMany({ where: { teacherId: { in: createdUserIds } } });
    await db.courseEnrollment.deleteMany({ where: { studentId: { in: createdUserIds } } });
    await db.authSession.deleteMany({ where: { id: { in: createdSessionIds } } });
    await db.auditLog.deleteMany({ where: { actorId: { in: createdUserIds } } });
    await db.courseGroup.deleteMany({ where: { courseId: { in: createdCourseIds } } });
    await db.course.deleteMany({ where: { id: { in: createdCourseIds } } });
    await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await db.$disconnect();
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.error("موارد ناموفق:", failures);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
