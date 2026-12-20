import { isSameOrigin, jsonError } from "@/lib/http";
import { requireUserApi } from "@/lib/guards";
import { loadStudentTicketRecipients } from "@/lib/ticket-recipients";

export const runtime = "nodejs";

/**
 * فهرست گیرندگان مجاز پیام برای هنرجو
 * GET /api/tickets/recipients
 * GET /api/tickets/recipients?courseId=ID
 *
 * هویت هنرجو از Session سمت سرور استخراج می‌شود و فقط مدرس‌های گروه
 * تخصیص‌یافته به همان دوره/گروه هنرجو برگردانده می‌شوند.
 */
export async function GET(request: Request) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای دریافت فهرست گیرندگان باید وارد حساب خود شوید.", 401);
  if (user.role !== "STUDENT") {
    return jsonError("این فهرست فقط برای هنرجویان است.", 403);
  }
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  const url = new URL(request.url);
  const rawCourseId = url.searchParams.get("courseId");
  let courseId: number | null = null;
  if (rawCourseId !== null && rawCourseId.trim() !== "") {
    const parsed = Number(rawCourseId);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return jsonError("شناسه دوره معتبر نیست.", 400);
    }
    courseId = parsed;
  }

  const result = await loadStudentTicketRecipients(user.id, courseId);
  if (!result.enrolled) {
    return jsonError("دوره انتخاب‌شده معتبر نیست یا به شما تخصیص نیافته است.", 403);
  }

  return Response.json(
    {
      ok: true,
      courses: result.data.courses,
      teachers: result.data.teachers,
      management: result.data.management,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
