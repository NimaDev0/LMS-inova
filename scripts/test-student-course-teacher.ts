/**
 * تست نمایش فقط مدرس گروه هنرجو در «دوره‌های من»
 *
 *   npx tsx scripts/test-student-course-teacher.ts
 *
 * روی کپی موقت و ایزوله از `prisma/dev.db` در پوشه Temp سیستم اجرا می‌شود؛
 * دیتابیس اصلی و Storage دست‌نخورده می‌مانند و فایل موقت در پایان پاک می‌شود.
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
  const TMP_DIR = await fs.mkdtemp(path.join(os.tmpdir(), "inova-course-teacher-"));
  const TMP_DB = path.join(TMP_DIR, "test.db");
  await fs.copyFile(path.join(process.cwd(), "prisma", "dev.db"), TMP_DB);
  process.env.DATABASE_URL = `file:${TMP_DB.replace(/\\/g, "/")}`;

  const { db } = await import("../src/lib/db");
  const { loadStudentCoursesChunk } = await import("../src/lib/course-listing");
  const stamp = Date.now().toString(36);
  const name = (label: string) => `تست مدرس ${label} ${stamp}`;

  try {
    const teacherA = await db.user.create({
      data: { fullName: name("A"), username: `tct-a-${stamp}`, passwordHash: "x", role: "TEACHER", isActive: true },
    });
    const teacherA2 = await db.user.create({
      data: { fullName: name("A2"), username: `tct-a2-${stamp}`, passwordHash: "x", role: "TEACHER", isActive: true },
    });
    const teacherB = await db.user.create({
      data: { fullName: name("B"), username: `tct-b-${stamp}`, passwordHash: "x", role: "TEACHER", isActive: true },
    });
    const teacherInactive = await db.user.create({
      data: { fullName: name("Inactive"), username: `tct-in-${stamp}`, passwordHash: "x", role: "TEACHER", isActive: false },
    });
    const teacherWrongRole = await db.user.create({
      data: { fullName: name("AdminRole"), username: `tct-adm-${stamp}`, passwordHash: "x", role: "ADMIN", isActive: true },
    });
    const teacherC = await db.user.create({
      data: { fullName: name("C"), username: `tct-c-${stamp}`, passwordHash: "x", role: "TEACHER", isActive: true },
    });

    const courseMain = await db.course.create({
      data: {
        title: `دوره تست اصلی ${stamp}`,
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
        title: `دوره تست دوم ${stamp}`,
        isActive: true,
        groups: { create: [{ letter: "C", term: 1, code: "C1" }] },
      },
      include: { groups: true },
    });
    const groupC = courseOther.groups[0]!;

    // گروه A: دو مدرس واجد شرایط؛ teacherA زودتر تخصیص یافته → مدرس اصلی
    await db.teacherCourse.createMany({
      data: [
        { teacherId: teacherA.id, courseId: courseMain.id, groupId: groupA.id, createdAt: new Date("2026-01-01T00:00:00Z") },
        { teacherId: teacherA2.id, courseId: courseMain.id, groupId: groupA.id, createdAt: new Date("2026-02-01T00:00:00Z") },
        { teacherId: teacherB.id, courseId: courseMain.id, groupId: groupB.id },
        // گروه X: مدرس غیرفعال و حساب با نقش غیر TEACHER → هیچ‌کدام واجد شرایط نیست
        { teacherId: teacherInactive.id, courseId: courseMain.id, groupId: groupX.id },
        { teacherId: teacherWrongRole.id, courseId: courseMain.id, groupId: groupX.id },
        { teacherId: teacherC.id, courseId: courseOther.id, groupId: groupC.id },
      ],
    });

    const studentA = await db.user.create({
      data: { fullName: `هنرجو A ${stamp}`, username: `sct-a-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    const studentNoTeacher = await db.user.create({
      data: { fullName: `هنرجو N ${stamp}`, username: `sct-n-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    const studentX = await db.user.create({
      data: { fullName: `هنرجو X ${stamp}`, username: `sct-x-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });
    const studentMulti = await db.user.create({
      data: { fullName: `هنرجو Multi ${stamp}`, username: `sct-m-${stamp}`, passwordHash: "x", role: "STUDENT" },
    });

    await db.courseEnrollment.createMany({
      data: [
        { studentId: studentA.id, courseId: courseMain.id, groupId: groupA.id },
        { studentId: studentNoTeacher.id, courseId: courseMain.id, groupId: groupN.id },
        { studentId: studentX.id, courseId: courseMain.id, groupId: groupX.id },
        { studentId: studentMulti.id, courseId: courseMain.id, groupId: groupA.id },
        { studentId: studentMulti.id, courseId: courseOther.id, groupId: groupC.id },
      ],
    });

    // ۱ و ۲) هنرجوی گروه A فقط مدرس گروه A را می‌بیند؛ مدرس گروه B افشا نمی‌شود
    const chunkA = await loadStudentCoursesChunk({ studentId: studentA.id });
    const rowA = chunkA.rows.find((row) => row.id === courseMain.id);
    check("۱. هنرجوی گروه A نام مدرس گروه A را می‌بیند", rowA?.teacherName === teacherA.fullName, rowA);
    check("۲. نام مدرس گروه B نمایش داده نمی‌شود", rowA?.teacherName !== teacherB.fullName, rowA?.teacherName);

    // ۳) چند مدرس روی گروه A → فقط مدرس اصلی (قدیمی‌ترین تخصیص)
    check(
      "۳. با چند مدرس روی یک گروه فقط مدرس اصلی نمایش داده می‌شود",
      rowA?.teacherName === teacherA.fullName && rowA?.teacherName !== teacherA2.fullName,
      rowA?.teacherName
    );

    // ۴) هر ردیف حداکثر یک نام مدرس دارد (فیلد رشته‌ای واحد)
    check(
      "۴. در هر کارت فقط یک فیلد نام مدرس وجود دارد",
      chunkA.rows.every((row) => row.teacherName === null || typeof row.teacherName === "string")
    );

    // ۵) گروه بدون مدرس → null برای نمایش «مدرسی تخصیص داده نشده»
    const chunkN = await loadStudentCoursesChunk({ studentId: studentNoTeacher.id });
    const rowN = chunkN.rows.find((row) => row.id === courseMain.id);
    check("۵. گروه بدون مدرس مقدار teacherName خالی (null) دارد", rowN?.teacherName === null, rowN);

    // ۸) مدرس غیرفعال یا حساب با نقش غیر TEACHER نمایش داده نمی‌شود
    const chunkX = await loadStudentCoursesChunk({ studentId: studentX.id });
    const rowX = chunkX.rows.find((row) => row.id === courseMain.id);
    check("۸. مدرس غیرفعال و حساب غیر TEACHER نمایش داده نمی‌شوند", rowX?.teacherName === null, rowX);

    // ۷) دوره‌های متعدد هنرجو مستقل و درست پردازش می‌شوند
    const chunkMulti = await loadStudentCoursesChunk({ studentId: studentMulti.id });
    const multiMain = chunkMulti.rows.find((row) => row.id === courseMain.id);
    const multiOther = chunkMulti.rows.find((row) => row.id === courseOther.id);
    check(
      "۷. دوره‌های متعدد هنرجو مستقل و درست پردازش می‌شوند",
      multiMain?.teacherName === teacherA.fullName &&
        multiOther?.teacherName === teacherC.fullName &&
        chunkMulti.rows.length === 2,
      chunkMulti.rows
    );

    // ۹) پاسخ API/لودر هیچ نام مدرسی از سایر گروه‌ها را افشا نمی‌کند
    const serialized = JSON.stringify(chunkA);
    check(
      "۹. نام مدرس‌های سایر گروه‌ها در خروجی لودر هنرجو وجود ندارد",
      serialized.includes(teacherA.fullName) &&
        !serialized.includes(teacherB.fullName) &&
        !serialized.includes(teacherA2.fullName) &&
        !serialized.includes(teacherC.fullName)
    );

    // ۶) تغییر گروه هنرجو → نمایش مدرس گروه جدید
    await db.courseEnrollment.update({
      where: {
        studentId_courseId: { studentId: studentA.id, courseId: courseMain.id },
      },
      data: { groupId: groupB.id },
    });
    const chunkAfter = await loadStudentCoursesChunk({ studentId: studentA.id });
    const rowAfter = chunkAfter.rows.find((row) => row.id === courseMain.id);
    check(
      "۶. تغییر گروه هنرجو باعث نمایش مدرس گروه جدید می‌شود",
      rowAfter?.teacherName === teacherB.fullName && rowAfter?.groupCode === "B1",
      rowAfter
    );

    // ۱۰) سایر هنرجویان/دوره‌ها بدون تغییر (نمایش هنرجوی دیگر دست‌نخورده)
    const chunkMultiAgain = await loadStudentCoursesChunk({ studentId: studentMulti.id });
    check(
      "۱۰. خروجی سایر هنرجویان بدون تغییر می‌ماند",
      chunkMultiAgain.rows.find((row) => row.id === courseMain.id)?.teacherName ===
        teacherA.fullName
    );

    // بازگرداندن هنرجو به گروه A برای بررسی صفحه‌های واقعی
    await db.courseEnrollment.update({
      where: {
        studentId_courseId: { studentId: studentA.id, courseId: courseMain.id },
      },
      data: { groupId: groupA.id },
    });

    // ۵ (ادامه) و ۴ (ادامه): بررسی HTML واقعی دو صفحه «دوره‌های من»
    // سرور Next روی همین دیتابیس موقت و پورت آزمایشی اجرا می‌شود.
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
    const cookieN = await makeToken(studentNoTeacher.id);
    const cookieX = await makeToken(studentX.id);

    const baseUrl = "http://127.0.0.1:3101";
    const server = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-p", "3101", "-H", "127.0.0.1"],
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
          // سرور هنوز بالا نیامده
        }
        if (!ready) await new Promise((resolve) => setTimeout(resolve, 500));
      }
      check("سرور آزمایشی برای بررسی صفحات بالا آمد", ready);

      const readPage = async (url: string, cookie: string) => {
        const res = await fetch(url, { headers: { Cookie: cookie }, redirect: "manual" });
        return { status: res.status, location: res.headers.get("location"), html: await res.text() };
      };
      const [pageCoursesA, pageDashA, pageCoursesN, pageCoursesX] = await Promise.all([
        readPage(`${baseUrl}/dashboard/courses`, cookieA),
        readPage(`${baseUrl}/dashboard`, cookieA),
        readPage(`${baseUrl}/dashboard/courses`, cookieN),
        readPage(`${baseUrl}/dashboard/courses`, cookieX),
      ]);
      const coursesA = pageCoursesA.html;
      const dashA = pageDashA.html;
      const coursesN = pageCoursesN.html;
      const coursesX = pageCoursesX.html;

      check(
        "۴. صفحه /dashboard/courses فقط یک نام مدرس گروه خودش را نشان می‌دهد",
        pageCoursesA.status === 200 &&
          coursesA.includes(teacherA.fullName) &&
          !coursesA.includes(teacherA2.fullName) &&
          !coursesA.includes(teacherB.fullName) &&
          !coursesA.includes(teacherC.fullName),
        { status: pageCoursesA.status, hasCourse: coursesA.includes(courseMain.title), hasTeacher: coursesA.includes(teacherA.fullName) }
      );
      check(
        "۴. بخش «دوره‌های من» داشبورد فقط نام مدرس گروه خودش را نشان می‌دهد",
        pageDashA.status === 200 &&
          dashA.includes(teacherA.fullName) &&
          !dashA.includes(teacherA2.fullName) &&
          !dashA.includes(teacherB.fullName) &&
          !dashA.includes(teacherC.fullName),
        { status: pageDashA.status, hasCourse: dashA.includes(courseMain.title), hasTeacher: dashA.includes(teacherA.fullName) }
      );
      check(
        "۵. کارت دوره بدون مدرس پیام «مدرسی تخصیص داده نشده» را نشان می‌دهد",
        coursesN.includes("مدرسی تخصیص داده نشده") && !coursesN.includes(teacherA.fullName)
      );
      check(
        "۸. کارت گروه با مدرس غیرفعال/غیر TEACHER پیام «مدرسی تخصیص داده نشده» را نشان می‌دهد",
        coursesX.includes("مدرسی تخصیص داده نشده") &&
          !coursesX.includes(teacherInactive.fullName) &&
          !coursesX.includes(teacherWrongRole.fullName)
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
