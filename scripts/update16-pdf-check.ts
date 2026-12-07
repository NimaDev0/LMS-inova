/**
 * Update 16 — بررسی تولید PDF کارنامه (روی کپی ایزوله دیتابیس)
 *
 * اجرا:
 *   DATABASE_URL="file:<absolute>/storage/bench/update16/work.db" npx tsx scripts/update16-pdf-check.ts
 *
 * خروجی: HTML و PDF آزمایشی در storage/bench/update16 (مسیر خارج از public).
 */
import { writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { getReportCard } from "../src/lib/report-card";
import { buildReportCardHtml } from "../src/lib/report-card-pdf";
import { htmlToPdf } from "../src/lib/pdf-browser";

const url = process.env.DATABASE_URL ?? "";
if (!/storage[\\/]bench[\\/]update16[\\/]/.test(url)) {
  console.error("REFUSED: DATABASE_URL must point inside storage/bench/update16 — got:", url);
  process.exit(1);
}

const db = new PrismaClient();

async function main() {
  const student = await db.user.findFirstOrThrow({ where: { username: "qa.u16.student" } });
  const report = await getReportCard(student.id, { withGrades: true });
  if (!report) throw new Error("کارنامه ساخته نشد");

  const overallHtml = await buildReportCardHtml(report);
  writeFileSync("storage/bench/update16/report-preview.html", overallHtml, "utf8");

  const started = Date.now();
  const pdf = await htmlToPdf(overallHtml);
  const elapsed = Date.now() - started;
  writeFileSync("storage/bench/update16/report-overall.pdf", pdf);

  const pageCount = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  const header = pdf.subarray(0, 8).toString("latin1");

  const course = report.courses[0]!;
  const courseHtml = await buildReportCardHtml(report, { courseTitle: course.title });
  const courseStarted = Date.now();
  const coursePdf = await htmlToPdf(courseHtml);
  const courseElapsed = Date.now() - courseStarted;
  writeFileSync("storage/bench/update16/report-course.pdf", coursePdf);
  const coursePages = (coursePdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;

  console.log(
    JSON.stringify(
      {
        overall: {
          bytes: pdf.length,
          pages: pageCount,
          header,
          ms: elapsed,
          htmlChars: overallHtml.length,
        },
        course: { bytes: coursePdf.length, pages: coursePages, ms: courseElapsed },
      },
      null,
      2
    )
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
