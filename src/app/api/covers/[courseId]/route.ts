import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

/**
 * نمایش تصویر کاور دوره
 * GET /api/covers/[courseId]
 * دسترسی: مدیر، مدرس تخصیص‌یافته به دوره، یا هنرجوی دارای ثبت‌نام در دوره
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const user = await requireUserApi();
  if (!user) return jsonError("دسترسی غیرمجاز است.", 401);

  const { courseId: rawId } = await params;
  const courseId = Number(rawId);
  if (!Number.isInteger(courseId) || courseId <= 0) {
    return jsonError("شناسه دوره نامعتبر است.", 400);
  }

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, coverImage: true },
  });
  if (!course || !course.coverImage) {
    return jsonError("تصویری برای این دوره ثبت نشده است.", 404);
  }

  if (user.role !== "ADMIN") {
    let allowed = false;
    if (user.role === "TEACHER") {
      const assigned = await db.teacherCourse.findFirst({
        where: { teacherId: user.id, courseId: course.id },
        select: { id: true },
      });
      allowed = Boolean(assigned);
    } else {
      const enrolled = await db.courseEnrollment.findUnique({
        where: { studentId_courseId: { studentId: user.id, courseId: course.id } },
        select: { id: true },
      });
      allowed = Boolean(enrolled);
    }
    if (!allowed) return jsonError("شما به این دوره دسترسی ندارید.", 403);
  }

  const data = await getStorage().get(course.coverImage);
  if (!data) return jsonError("تصویر یافت نشد.", 404);

  const ext = course.coverImage.split(".").pop()?.toLowerCase();
  const mime =
    ext === "png"
      ? "image/png"
      : ext === "webp"
        ? "image/webp"
        : "image/jpeg";

  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Length": String(data.length),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
