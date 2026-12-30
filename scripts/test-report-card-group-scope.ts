/**
 * تست محدودسازی تکالیف کارنامه هنرجو به گروه ثبت‌نام خودش
 *
 *   npx tsx scripts/test-report-card-group-scope.ts
 *
 * روی کپی موقت و ایزوله از `prisma/dev.db` در پوشه Temp سیستم اجرا می‌شود؛
 * دیتابیس اصلی و Storage دست‌نخورده می‌مانند و فایل موقت در پایان پاک می‌شود.
 * برای بخش صفحات واقعی، ابتدا `npm run build` اجرا شده باشد.
 */
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";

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

async function main() {
  const TMP_DIR = await fs.mkdtemp(path.join(os.tmpdir(), "inova-report-group-scope-"));
  const TMP_DB = path.join(TMP_DIR, "test.db");
  await fs.copyFile(path.join(process.cwd(), "prisma", "dev.db"), TMP_DB);
  process.env.DATABASE_URL = `file:${TMP_DB.replace(/\\/g, "/")}`;

  const { db } = await import("../src/lib/db");
  const { getReportCard } = await import("../src/lib/report-card");
  const stamp = Date.now().toString(36);
  const tag = `QA-GS-${stamp}`;

  try {
    const course = await db.course.create({
      data: {
        title: `${tag} دوره گروه‌بندی`,
        isActive: true,
        groups: {
          create: [
            { letter: "A", term: 1, code: "A1" },
            { letter: "B", term: 1, code: "B1" },
          ],
        },
      },
      include: { groups: true },
    });
    const groupA = course.groups.find((g) => g.code === "A1")!;
    const groupB = course.groups.find((g) => g.code === "B1")!;

    const courseOther = await db.course.create({
      data: {
        title: `${tag} دوره دیگر`,
        isActive: true,
        groups: { create: [{ letter: "A", term: 1, code: "A1" }] },
      },
      include: { groups: true },
    });
    const groupOther = courseOther.groups[0]!;

    const makeUser = (label: string, role: string) =>
      db.user.create({
        data: {
          fullName: `${label} ${stamp}`,
          username: `gs-${label}-${stamp}`,
          passwordHash: "x",
          role,
          isActive: true,
        },
      });

    const studentA = await makeUser("studentA", "STUDENT");
    const studentB = await makeUser("studentB", "STUDENT");
    const studentNoGroup = await makeUser("studentNoGroup", "STUDENT");
    const admin = await makeUser("admin", "ADMIN");

    await db.courseEnrollment.createMany({
      data: [
        { studentId: studentA.id, courseId: course.id, groupId: groupA.id },
        { studentId: studentB.id, courseId: course.id, groupId: groupB.id },
        { studentId: studentNoGroup.id, courseId: course.id, groupId: null },
      ],
    });

    const baseAssignment = {
      courseId: course.id,
      publishedAt: new Date(Date.now() - 86_400_000),
      dueAt: new Date(Date.now() + 7 * 86_400_000),
      isActive: true,
      isArchived: false,
    };

    // تکلیف گروه A — عمومی برای اعضای گروه A
    const aA = await db.assignment.create({
      data: {
        ...baseAssignment,
        groupId: groupA.id,
        title: `${tag} تکلیف گروه A`,
        maxScore: 20,
        audienceAll: true,
      },
    });
    // تکلیف گروه A — اختصاصی برای هنرجوی A
    const aAPrivate = await db.assignment.create({
      data: {
        ...baseAssignment,
        groupId: groupA.id,
        title: `${tag} تکلیف اختصاصی گروه A`,
        maxScore: 10,
        audienceAll: false,
        recipients: { create: [{ studentId: studentA.id }] },
      },
    });
    // تکلیف گروه B — عمومی
    const aB = await db.assignment.create({
      data: {
        ...baseAssignment,
        groupId: groupB.id,
        title: `${tag} تکلیف گروه B`,
        maxScore: 100,
        audienceAll: true,
      },
    });
    // تکلیف گروه B با مخاطب A — نباید به A نمایش داده شود (گروه نادرست)
    const aBForA = await db.assignment.create({
      data: {
        ...baseAssignment,
        groupId: groupB.id,
        title: `${tag} تکلیف گروه B ویژه A`,
        maxScore: 7,
        audienceAll: false,
        recipients: { create: [{ studentId: studentA.id }] },
      },
    });
    // تکلیف بدون تخصیص گروه — نباید در کارنامه هنرجو نمایش داده شود
    const aNoGroup = await db.assignment.create({
      data: {
        ...baseAssignment,
        groupId: null,
        title: `${tag} تکلیف بدون گروه`,
        maxScore: 5,
        audienceAll: true,
      },
    });
    // تکلیف دوره دیگر — نباید در کارنامه این دوره دیده شود
    await db.assignment.create({
      data: {
        courseId: courseOther.id,
        groupId: groupOther.id,
        title: `${tag} تکلیف دوره دیگر`,
        maxScore: 30,
        audienceAll: true,
        publishedAt: new Date(Date.now() - 86_400_000),
        dueAt: new Date(Date.now() + 7 * 86_400_000),
      },
    });

    // پاسخ ارزیابی‌شده هنرجوی A روی تکلیف مجاز گروه A
    const evaluatedAt = new Date("2026-06-15T10:00:00.000Z");
    const submissionA = await db.submission.create({
      data: {
        assignmentId: aA.id,
        studentId: studentA.id,
        status: "EVALUATED",
        firstSubmittedAt: new Date("2026-06-10T10:00:00.000Z"),
        lastSubmittedAt: new Date("2026-06-10T10:00:00.000Z"),
      },
    });
    const versionA = await db.submissionVersion.create({
      data: {
        submissionId: submissionA.id,
        versionNo: 1,
        submittedAt: new Date("2026-06-10T10:00:00.000Z"),
      },
    });
    const evaluationA = await db.submissionEvaluation.create({
      data: {
        submissionId: submissionA.id,
        versionId: versionA.id,
        score: 16,
        maxScore: 20,
        feedback: `${tag} بازخورد معتبر`,
        decision: "APPROVED",
        evaluatorName: `${tag} مدرس`,
        evaluatedAt,
      },
    });
    await db.studentScore.create({
      data: {
        studentId: studentA.id,
        courseId: course.id,
        groupId: groupA.id,
        assignmentId: aA.id,
        submissionId: submissionA.id,
        evaluationId: evaluationA.id,
        score: 16,
        maxScore: 20,
        monthKey: "2026-06",
        submittedAt: new Date("2026-06-10T10:00:00.000Z"),
        evaluatedAt,
        isActive: true,
      },
    });

    // پاسخ ارسال‌شده (بدون ارزیابی) هنرجوی B روی تکلیف گروه B
    await db.submission.create({
      data: {
        assignmentId: aB.id,
        studentId: studentB.id,
        status: "SUBMITTED",
        firstSubmittedAt: new Date("2026-06-12T10:00:00.000Z"),
        lastSubmittedAt: new Date("2026-06-12T10:00:00.000Z"),
      },
    });

    // ---------- ۱) کارنامه هنرجوی گروه A ----------
    const reportA = await getReportCard(studentA.id, { studentGroupOnly: true });
    const courseA = reportA?.courses.find((row) => row.id === course.id);
    const detailA = await getReportCard(studentA.id, {
      courseId: course.id,
      withGrades: true,
      studentGroupOnly: true,
    });
    const gradesA = detailA?.courses[0]?.grades ?? [];
    const titlesA = gradesA.map((g) => g.title);

    check(
      "۱. هنرجوی گروه A فقط تکالیف گروه A را می‌بیند",
      courseA?.assignmentCount === 2 &&
        titlesA.includes(aA.title) &&
        titlesA.includes(aAPrivate.title),
      { count: courseA?.assignmentCount, titlesA }
    );
    check(
      "۲. تکالیف گروه B و تکلیف بدون گروه در کارنامه A نیست",
      !titlesA.includes(aB.title) &&
        !titlesA.includes(aBForA.title) &&
        !titlesA.includes(aNoGroup.title) &&
        !JSON.stringify(detailA).includes(aB.title) &&
        !JSON.stringify(detailA).includes(aNoGroup.title),
      titlesA
    );

    const gradeAA = gradesA.find((g) => g.assignmentId === aA.id);
    const gradeAPrivate = gradesA.find((g) => g.assignmentId === aAPrivate.id);
    check(
      "۳. نمره، سقف، درصد، وضعیت، تاریخ ارزیابی و بازخورد تکلیف مجاز حفظ شده",
      gradeAA?.score === 16 &&
        gradeAA?.maxScore === 20 &&
        gradeAA?.submissionStatus === "EVALUATED" &&
        gradeAA?.evaluatedAt?.getTime() === evaluatedAt.getTime() &&
        gradeAA?.evaluatorName === `${tag} مدرس` &&
        gradeAA?.feedback === `${tag} بازخورد معتبر`,
      gradeAA
    );
    check(
      "۴. تکلیف مجاز ارسال‌نشده بدون نمره و با وضعیت خالی است",
      gradeAPrivate?.score === null &&
        gradeAPrivate?.maxScore === 10 &&
        gradeAPrivate?.submissionStatus === null &&
        gradeAPrivate?.evaluatedAt === null,
      gradeAPrivate
    );
    check(
      "۵. مجموع و درصد کارنامه فقط از تکالیف مجاز محاسبه می‌شود",
      courseA?.scoreTotal === 16 &&
        courseA?.scoreMaxTotal === 20 &&
        courseA?.percent === 80 &&
        courseA?.evaluatedCount === 1 &&
        courseA?.notSubmittedCount === 1 &&
        detailA?.summary.assignmentCount === 2,
      { courseA, summary: detailA?.summary }
    );

    // ---------- ۲) کارنامه هنرجوی گروه B ----------
    const detailB = await getReportCard(studentB.id, {
      courseId: course.id,
      withGrades: true,
      studentGroupOnly: true,
    });
    const courseB = detailB?.courses[0];
    const gradesB = courseB?.grades ?? [];
    const gradeAB = gradesB.find((g) => g.assignmentId === aB.id);
    check(
      "۶. هنرجوی گروه B فقط تکلیف گروه B را می‌بیند",
      courseB?.assignmentCount === 1 &&
        gradesB.length === 1 &&
        gradeAB?.title === aB.title,
      gradesB.map((g) => g.title)
    );
    check(
      "۷. وضعیت ارسال تکلیف مجاز B بدون تغییر است",
      gradeAB?.submissionStatus === "SUBMITTED" &&
        gradeAB?.score === null &&
        gradeAB?.maxScore === 100 &&
        gradeAB?.submittedAt?.getTime() ===
          new Date("2026-06-12T10:00:00.000Z").getTime(),
      gradeAB
    );

    // ---------- ۳) هنرجوی بدون گروه ----------
    const noGroupReport = await getReportCard(studentNoGroup.id, {
      courseId: course.id,
      withGrades: true,
      studentGroupOnly: true,
    });
    const noGroupCourse = noGroupReport?.courses[0];
    check(
      "۸. هنرجوی بدون گروه هیچ تکلیفی از گروه‌های دیگر نمی‌بیند",
      noGroupCourse?.assignmentCount === 0 &&
        (noGroupCourse?.grades ?? []).length === 0 &&
        !JSON.stringify(noGroupReport).includes(aA.title) &&
        !JSON.stringify(noGroupReport).includes(aB.title) &&
        !JSON.stringify(noGroupReport).includes(aNoGroup.title),
      { count: noGroupCourse?.assignmentCount, grades: noGroupCourse?.grades }
    );

    // ---------- ۴) کارنامه مدیر بدون تغییر ----------
    const adminDetail = await getReportCard(studentA.id, {
      courseId: course.id,
      withGrades: true,
    });
    const adminCourse = adminDetail?.courses[0];
    const adminTitles = (adminCourse?.grades ?? []).map((g) => g.title);
    check(
      "۹. نمایش کارنامه مدیر (بدون محدودیت گروه) مانند قبل است",
      adminCourse?.assignmentCount === 5 &&
        adminTitles.includes(aA.title) &&
        adminTitles.includes(aB.title) &&
        adminTitles.includes(aNoGroup.title) &&
        adminTitles.includes(aBForA.title),
      { count: adminCourse?.assignmentCount, adminTitles }
    );

    // ---------- ۵) تغییر گروه هنرجو از دیتابیس ----------
    await db.courseEnrollment.update({
      where: { studentId_courseId: { studentId: studentA.id, courseId: course.id } },
      data: { groupId: groupB.id },
    });
    const afterMove = await getReportCard(studentA.id, {
      courseId: course.id,
      withGrades: true,
      studentGroupOnly: true,
    });
    const movedTitles = (afterMove?.courses[0]?.grades ?? []).map((g) => g.title);
    check(
      "۱۰. پس از انتقال هنرجو به گروه B فقط تکالیف B دیده می‌شود",
      movedTitles.includes(aB.title) &&
        movedTitles.includes(aBForA.title) &&
        !movedTitles.includes(aA.title) &&
        !movedTitles.includes(aAPrivate.title) &&
        !movedTitles.includes(aNoGroup.title),
      movedTitles
    );
    await db.courseEnrollment.update({
      where: { studentId_courseId: { studentId: studentA.id, courseId: course.id } },
      data: { groupId: groupA.id },
    });

    // ---------- ۶) کنترل دسترسی API/صفحه ----------
    async function makeToken(userId: number) {
      const token = randomBytes(32).toString("base64url");
      await db.authSession.create({
        data: {
          userId,
          tokenHash: createHash("sha256").update(token).digest("hex"),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });
      return `inova_session=${token}`;
    }

    const cookieA = await makeToken(studentA.id);
    const cookieAdmin = await makeToken(admin.id);

    const PORT = 3113;
    const baseUrl = `http://127.0.0.1:${PORT}`;
    const server = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"],
      {
        cwd: process.cwd(),
        env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
        stdio: "ignore",
      }
    );

    try {
      let ready = false;
      for (let attempt = 0; attempt < 60 && !ready; attempt += 1) {
        try {
          const res = await fetch(`${baseUrl}/login`);
          ready = res.status < 500;
        } catch {
          // سرور هنوز آماده نیست
        }
        if (!ready) await new Promise((resolve) => setTimeout(resolve, 500));
      }
      check("۱۱. سرور آزمایشی بالا آمد", ready);

      const readPage = async (url: string, cookie: string) => {
        const res = await fetch(url, {
          headers: { Cookie: cookie },
          redirect: "manual",
        });
        return { status: res.status, html: await res.text() };
      };

      const detailPage = await readPage(
        `${baseUrl}/dashboard/report-card/${course.id}?groupId=${groupB.id}&studentId=${studentB.id}`,
        cookieA
      );
      check(
        "۱۲. دستکاری groupId/studentId در آدرس، تکالیف گروه B را نشان نمی‌دهد",
        detailPage.status === 200 &&
          detailPage.html.includes(aA.title) &&
          detailPage.html.includes(aAPrivate.title) &&
          !detailPage.html.includes(aB.title) &&
          !detailPage.html.includes(aBForA.title) &&
          !detailPage.html.includes(aNoGroup.title),
        {
          status: detailPage.status,
          hasA: detailPage.html.includes(aA.title),
          hasB: detailPage.html.includes(aB.title),
        }
      );

      const listPage = await readPage(
        `${baseUrl}/dashboard/report-card?groupId=${groupB.id}`,
        cookieA
      );
      check(
        "۱۳. صفحه کلی کارنامه هنرجو با پارامتر دستکاری‌شده، داده گروه B را نشان نمی‌دهد",
        listPage.status === 200 &&
          listPage.html.includes(course.title) &&
          !listPage.html.includes(aB.title) &&
          !listPage.html.includes(aNoGroup.title),
        { status: listPage.status }
      );

      const adminPage = await readPage(
        `${baseUrl}/admin/report-cards/${studentA.id}/${course.id}`,
        cookieAdmin
      );
      check(
        "۱۴. کارنامه مدیر همچنان همه تکالیف را نشان می‌دهد",
        adminPage.status === 200 &&
          adminPage.html.includes(aA.title) &&
          adminPage.html.includes(aB.title) &&
          adminPage.html.includes(aNoGroup.title),
        { status: adminPage.status, hasB: adminPage.html.includes(aB.title) }
      );

      const pdfForeign = await fetch(
        `${baseUrl}/api/report-card/pdf?studentId=${studentB.id}&courseId=${course.id}&groupId=${groupB.id}`,
        { headers: { Cookie: cookieA }, redirect: "manual" }
      );
      check(
        "۱۵. API کارنامه اجازه دریافت کارنامه هنرجوی دیگر را نمی‌دهد",
        pdfForeign.status === 403,
        pdfForeign.status
      );
    } finally {
      server.kill();
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } finally {
    try {
      await db.$disconnect();
    } catch {
      // اتصال برقرار نشده بود
    }
    await fs.rm(TMP_DIR, { recursive: true, force: true });
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  if (fail > 0) {
    console.error("تست‌های ناموفق:", failures.join(" | "));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
