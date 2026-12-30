import { getCurrentUser } from "@/lib/session";
import { jsonError } from "@/lib/http";
import { getReportCard } from "@/lib/report-card";
import { buildReportCardHtml } from "@/lib/report-card-pdf";
import { htmlToPdf, PdfEngineUnavailableError } from "@/lib/pdf-browser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * آپدیت ۱۶ — دریافت PDF کارنامه
 *
 * دسترسی پیش از هر کوئری داده و پیش از تولید فایل بررسی می‌شود:
 *  - فقط ADMIN و STUDENT
 *  - هنرجو فقط کارنامه خودش (هر شناسه دیگری ۴۰۳)
 *  - مدرس هیچ دسترسی‌ای ندارد
 * فایل در مسیر عمومی ذخیره نمی‌شود؛ خروجی مستقیماً به پاسخ برگردانده می‌شود.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("برای دریافت کارنامه باید وارد حساب خود شوید.", 401);
  if (user.role !== "ADMIN" && user.role !== "STUDENT") {
    return jsonError("نقش شما اجازه دسترسی به کارنامه را ندارد.", 403);
  }

  const url = new URL(request.url);
  const studentIdRaw = url.searchParams.get("studentId");
  const courseIdRaw = url.searchParams.get("courseId");

  let studentId: number;
  if (user.role === "STUDENT") {
    if (studentIdRaw !== null && Number(studentIdRaw) !== user.id) {
      return jsonError("شما فقط به کارنامه خودتان دسترسی دارید.", 403);
    }
    studentId = user.id;
  } else {
    const parsed = Number(studentIdRaw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return jsonError("شناسه هنرجو الزامی است.", 400);
    }
    studentId = parsed;
  }

  let courseId: number | undefined;
  if (courseIdRaw !== null && courseIdRaw !== "") {
    const parsed = Number(courseIdRaw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return jsonError("شناسه دوره نامعتبر است.", 400);
    }
    courseId = parsed;
  }

  // کارنامه هنرجو فقط تکالیف گروه خودش را نشان می‌دهد؛ کارنامه ادمین بدون تغییر است
  const report = await getReportCard(studentId, {
    courseId,
    withGrades: true,
    studentGroupOnly: user.role === "STUDENT",
  });
  if (!report) {
    return jsonError("کارنامه موردنظر یافت نشد یا دسترسی به آن مجاز نیست.", 404);
  }

  try {
    const html = await buildReportCardHtml(report, {
      courseTitle: courseId ? report.courses[0]?.title ?? null : null,
    });
    const pdf = await htmlToPdf(html);
    const stamp = new Date().toISOString().slice(0, 10);
    const displayName = report.courses[0]?.title && courseId
      ? `کارنامه-${report.student.fullName}-${report.courses[0].title}`
      : `کارنامه-${report.student.fullName}`;
    const fileName = `${displayName}.pdf`.replace(/[\\/:*?"<>|]+/g, "-");
    const asciiFallback = `inova-report-card-${stamp}.pdf`;

    return new Response(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.length),
        "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(
          fileName
        )}`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof PdfEngineUnavailableError) {
      console.error("[report-card:pdf]", error.message);
      return jsonError("تولید PDF در این سرور در دسترس نیست. لطفاً با مدیر سامانه هماهنگ کنید.", 503);
    }
    console.error(
      "[report-card:pdf]",
      error instanceof Error ? error.message : error
    );
    return jsonError("تولید فایل PDF ناموفق بود. لطفاً دوباره تلاش کنید.", 500);
  }
}
