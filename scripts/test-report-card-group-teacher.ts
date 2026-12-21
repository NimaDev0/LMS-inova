/**
 * تست نمایش فقط مدرس گروه هنرجو در کارنامه و تفکیک دسترسی
 *
 *   npx tsx scripts/test-report-card-group-teacher.ts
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
  const TMP_DIR = await fs.mkdtemp(path.join(os.tmpdir(), "inova-report-teacher-"));
  const TMP_DB = path.join(TMP_DIR, "test.db");
  await fs.copyFile(path.join(process.cwd(), "prisma", "dev.db"), TMP_DB);
  process.env.DATABASE_URL = `file:${TMP_DB.replace(/\\/g, "/")}`;

  const { db } = await import("../src/lib/db");
  const { getReportCard } = await import("../src/lib/report-card");
  const stamp = Date.now().toString(36);
  const name = (label: string) => `تست کارنامه ${label} ${stamp}`;

  try {
    const makeTeacher = (label: string, extra: Record<string, unknown> = {}) =>
      db.user.create({
        data: {
          fullName: name(label),
          username: `rcg-${label}-${stamp}`,
          passwordHash: "x",
          role: "TEACHER",
          isActive: true,
          ...extra,
        },
      });

    const teacherA = await makeTeacher("A");
    const teacherA2 = await makeTeacher("A2");
    const teacherB = await makeTeacher("B");
    const teacherInactive = await makeTeacher("Inactive", { isActive: false });
    const teacherWrongRole = await makeTeacher("AdminRole", { role: "ADMIN" });
    const teacherC = await makeTeacher("C");
    const teacherCross = await makeTeacher("Cross");
    const teacherCourseLevel = await makeTeacher("CourseLevel");

    const courseMain = await db.course.create({
      data: {
        title: `دوره تست کارنامه اصلی ${stamp}`,
        isActive: true,
        groups: {
          create: [
            { letter: "A", term: 1, code: "A1" },
            { letter: "B", term: 1, code: "B1" },
            { letter: "N", term: 1, code: "N1" },
            { letter: "X", term: 1, code: "X1" },
          ],
        },
      },
      include: { groups: true },
    });
    const groupA = courseMain.groups.find((g) => g.code === "A1")!;
    const groupB = courseMain.groups.find((g) => g.code === "B1")!;
    const groupN = courseMain.groups.find((g) => g.code === "N1")!;
    const groupX = courseMain.groups.find((g) => g.code === "X1")!;

    const courseOther = await db.course.create({
      data: {
        title: `دوره تست کارنامه دوم ${stamp}`,
        isActive: true,
        groups: {
          create: [
            { letter: "C", term: 1, code: "C1" },
            { letter: "D", term: 1, code: "D1" },
          ],
        },
      },
      include: { groups: true },
    });
    const groupC = courseOther.groups.find((g) => g.code === "C1")!;
    const groupD = courseOther.groups.find((g) => g.code === "D1")!;

    await db.teacherCourse.createMany({
      data: [
        // گروه A: دو مدرس واجد شرایط؛ teacherA قدیمی‌ترین تخصیص
        {
          teacherId: teacherA.id,
          courseId: courseMain.id,
          groupId: groupA.id,
          createdAt: new Date("2026-01-01T00:00:00Z"),
        },
        {
          teacherId: teacherA2.id,
          courseId: courseMain.id,
          groupId: groupA.id,
          createdAt: new Date("2026-02-01T00:00:00Z"),
        },
        { teacherId: teacherB.id, courseId: courseMain.id, groupId: groupB.id },
        // گروه X: مدرس غیرفعال و حساب غیر TEACHER
        { teacherId: teacherInactive.id, courseId: courseMain.id, groupId: groupX.id },
        { teacherId: teacherWrongRole.id, courseId: courseMain.id, groupId: groupX.id },
        // مدرس تخصیص‌یافته در سطح کل دوره (بدون گروه) نباید به گروه بدون مدرس نسبت داده شود
        { teacherId: teacherCourseLevel.id, courseId: courseMain.id, groupId: null },
        // مدرس دوره دوم
        { teacherId: teacherC.id, courseId: courseOther.id, groupId: groupC.id },
        // تخصیص ناهمخوان: گروه دوره دوم با شناسه دوره اصلی — نباید تطبیق بخورد
        { teacherId: teacherCross.id, courseId: courseMain.id, groupId: groupD.id },
      ],
    });

    const makeStudent = (label: string) =>
      db.user.create({
        data: {
          fullName: `هنرجو ${label} ${stamp}`,
          username: `rcs-${label}-${stamp}`,
          passwordHash: "x",
          role: "STUDENT",
        },
      });

    const studentA = await makeStudent("A");
    const studentN = await makeStudent("N");
    const studentX = await makeStudent("X");
    const studentNoGroup = await makeStudent("NoGroup");
    const studentD = await makeStudent("D");
    const studentMulti = await makeStudent("Multi");

    await db.courseEnrollment.createMany({
      data: [
        { studentId: studentA.id, courseId: courseMain.id, groupId: groupA.id },
        { studentId: studentN.id, courseId: courseMain.id, groupId: groupN.id },
        { studentId: studentX.id, courseId: courseMain.id, groupId: groupX.id },
        { studentId: studentNoGroup.id, courseId: courseMain.id, groupId: null },
        { studentId: studentD.id, courseId: courseOther.id, groupId: groupD.id },
        { studentId: studentMulti.id, courseId: courseMain.id, groupId: groupA.id },
        { studentId: studentMulti.id, courseId: courseOther.id, groupId: groupC.id },
      ],
    });

    const reportA = await getReportCard(studentA.id);
    const courseA = reportA?.courses.find((row) => row.id === courseMain.id);
    check("۱. هنرجوی گروه A نام مدرس گروه A را می‌بیند", courseA?.teacherName === teacherA.fullName, courseA);

    const serializedA = JSON.stringify(reportA);
    check(
      "۲. نام مدرسان گروه‌های دیگر و مدرسان غیرمجاز در خروجی کارنامه نیست",
      !serializedA.includes(teacherA2.fullName) &&
        !serializedA.includes(teacherB.fullName) &&
        !serializedA.includes(teacherC.fullName) &&
        !serializedA.includes(teacherInactive.fullName) &&
        !serializedA.includes(teacherWrongRole.fullName) &&
        !serializedA.includes(teacherCross.fullName) &&
        !serializedA.includes(teacherCourseLevel.fullName),
      serializedA
    );
    check(
      "۳. با چند مدرس روی یک گروه فقط مدرس اصلی نمایش داده می‌شود",
      courseA?.teacherName === teacherA.fullName && courseA?.teacherName !== teacherA2.fullName
    );
    check(
      "۴. رکورد کارنامه فقط یک فیلد رشته‌ای teacherName دارد (بدون فهرست مدرسان)",
      reportA?.courses.every(
        (row) =>
          typeof row.teacherName === "string" || row.teacherName === null
      ) === true &&
        !Object.prototype.hasOwnProperty.call(courseA ?? {}, "teacherNames")
    );

    const reportN = await getReportCard(studentN.id);
    const courseN = reportN?.courses.find((row) => row.id === courseMain.id);
    check("۵. گروه بدون مدرس مقدار teacherName برابر null دارد", courseN?.teacherName === null, courseN);

    const reportX = await getReportCard(studentX.id);
    const courseX = reportX?.courses.find((row) => row.id === courseMain.id);
    check(
      "۶. مدرس غیرفعال و حساب با نقش غیر TEACHER نمایش داده نمی‌شوند",
      courseX?.teacherName === null,
      courseX
    );

    const reportNoGroup = await getReportCard(studentNoGroup.id);
    const courseNoGroup = reportNoGroup?.courses.find((row) => row.id === courseMain.id);
    check(
      "۷. تخصیص سطح دوره (بدون گروه) به هنرجوی بدون گروه نسبت داده نمی‌شود",
      courseNoGroup?.teacherName === null,
      courseNoGroup
    );

    const reportD = await getReportCard(studentD.id);
    const courseD = reportD?.courses.find((row) => row.id === courseOther.id);
    check(
      "۸. تخصیص ناهمخوان دوره/گروه تطبیق داده نمی‌شود",
      courseD?.teacherName === null,
      courseD
    );

    const reportMulti = await getReportCard(studentMulti.id);
    const multiMain = reportMulti?.courses.find((row) => row.id === courseMain.id);
    const multiOther = reportMulti?.courses.find((row) => row.id === courseOther.id);
    check(
      "۹. هر دوره هنرجو مستقل و فقط مدرس گروه خودش را نشان می‌دهد",
      multiMain?.teacherName === teacherA.fullName &&
        multiOther?.teacherName === teacherC.fullName &&
        reportMulti?.courses.length === 2,
      reportMulti?.courses.map((row) => ({ id: row.id, teacherName: row.teacherName }))
    );

    // تغییر گروه هنرجو → مدرس گروه جدید
    await db.courseEnrollment.update({
      where: { studentId_courseId: { studentId: studentA.id, courseId: courseMain.id } },
      data: { groupId: groupB.id },
    });
    const reportAfter = await getReportCard(studentA.id);
    const courseAfter = reportAfter?.courses.find((row) => row.id === courseMain.id);
    check(
      "۱۰. تغییر گروه هنرجو مدرس گروه جدید را نشان می‌دهد",
      courseAfter?.teacherName === teacherB.fullName && courseAfter?.groupCode === "B1",
      courseAfter
    );
    await db.courseEnrollment.update({
      where: { studentId_courseId: { studentId: studentA.id, courseId: courseMain.id } },
      data: { groupId: groupA.id },
    });

    // کنترل دسترسی کارنامه
    const foreign = await getReportCard(studentA.id, {
      courseId: courseOther.id,
      withGrades: true,
    });
    check("۱۱. هنرجو برای دوره‌ای که در آن ثبت‌نام نکرده کارنامه نمی‌گیرد", foreign === null);
    check("۱۲. شناسه ناموجود کارنامه نمی‌دهد", (await getReportCard(999_999)) === null);

    // ---------- بررسی صفحات واقعی ----------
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
    const cookieN = await makeToken(studentN.id);
    const cookieX = await makeToken(studentX.id);

    const baseUrl = "http://127.0.0.1:3102";
    const server = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-p", "3102", "-H", "127.0.0.1"],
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
      check("سرور آزمایشی بالا آمد", ready);

      const readPage = async (url: string, cookie: string) => {
        const res = await fetch(url, { headers: { Cookie: cookie }, redirect: "manual" });
        return { status: res.status, location: res.headers.get("location"), html: await res.text() };
      };

      const [pageA, pageN, pageX, detailA, foreignDetail] = await Promise.all([
        readPage(`${baseUrl}/dashboard/report-card`, cookieA),
        readPage(`${baseUrl}/dashboard/report-card`, cookieN),
        readPage(`${baseUrl}/dashboard/report-card`, cookieX),
        readPage(`${baseUrl}/dashboard/report-card/${courseMain.id}`, cookieA),
        readPage(`${baseUrl}/dashboard/report-card/${courseOther.id}`, cookieA),
      ]);

      check(
        "۱۳. صفحه کارنامه هنرجوی گروه A فقط مدرس گروه خودش را نشان می‌دهد",
        pageA.status === 200 &&
          pageA.html.includes(teacherA.fullName) &&
          !pageA.html.includes(teacherA2.fullName) &&
          !pageA.html.includes(teacherB.fullName) &&
          !pageA.html.includes(teacherC.fullName) &&
          !pageA.html.includes(teacherInactive.fullName) &&
          !pageA.html.includes(teacherWrongRole.fullName),
        { status: pageA.status, hasTeacher: pageA.html.includes(teacherA.fullName) }
      );
      check(
        "۱۴. صفحه کارنامه گروه بدون مدرس عبارت «مدرسی تخصیص داده نشده» را نشان می‌دهد",
        pageN.status === 200 &&
          pageN.html.includes("مدرسی تخصیص داده نشده") &&
          !pageN.html.includes(teacherA.fullName),
        { status: pageN.status }
      );
      check(
        "۱۵. صفحه کارنامه گروه با مدرس غیرفعال/غیر TEACHER همان عبارت را نشان می‌دهد",
        pageX.status === 200 &&
          pageX.html.includes("مدرسی تخصیص داده نشده") &&
          !pageX.html.includes(teacherInactive.fullName) &&
          !pageX.html.includes(teacherWrongRole.fullName),
        { status: pageX.status }
      );
      check(
        "۱۶. صفحه جزئیات کارنامه دوره فقط مدرس گروه هنرجو را نشان می‌دهد",
        detailA.status === 200 &&
          detailA.html.includes(teacherA.fullName) &&
          !detailA.html.includes(teacherA2.fullName) &&
          !detailA.html.includes(teacherB.fullName),
        { status: detailA.status }
      );
      check(
        "۱۷. صفحه جزئیات دوره غیرمرتبط برای هنرجو در دسترس نیست",
        foreignDetail.status === 404,
        { status: foreignDetail.status, location: foreignDetail.location }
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
