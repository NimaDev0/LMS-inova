import { createHash } from "crypto";
import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { getStorage } from "@/lib/storage";
import {
  DEFAULT_COVER_WIDTH,
  loadCoverImage,
  parseCoverWidth,
} from "@/lib/cover-image";

export const runtime = "nodejs";

const LONG_CACHE = "private, max-age=604800, immutable";
const SHORT_CACHE = "private, max-age=300";

function notFoundCached(message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status: 404,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * نمایش تصویر کاور دوره
 * GET /api/covers/[courseId]?v=...&w=480|960|1280
 * دسترسی: مدیر، مدرس تخصیص‌یافته به دوره، یا هنرجوی دارای ثبت‌نام در دوره
 *
 * - پاسخ با ETag و Cache-Control طولانی (چون v با تغییر کاور عوض می‌شود)
 * - نسخه‌های بهینه WebP (۴۸۰/۹۶۰/۱۲۸۰)؛ برای کاور قدیمی یک بار ساخته می‌شود
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const user = await requireUserApi();
  if (!user) return jsonError("دسترسی غیرمجاز است.", 401);

  const { courseId: rawId } = await params;
  const courseId = Number(rawId);
  if (!Number.isInteger(courseId) || courseId <= 0) {
    return jsonError("شناسه دوره نامعتبر است.", 400);
  }

  const requestedWidth = parseCoverWidth(new URL(request.url).searchParams.get("w"));
  const width = requestedWidth ?? DEFAULT_COVER_WIDTH;

  // کوئری یکپارچه: اطلاعات کاور + بررسی دسترسی در همان رفت‌وبرگشت
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      coverImage: true,
      teacherCourses:
        user.role === "TEACHER"
          ? { where: { teacherId: user.id }, select: { id: true }, take: 1 }
          : false,
      enrollments:
        user.role === "STUDENT"
          ? { where: { studentId: user.id }, select: { id: true }, take: 1 }
          : false,
    },
  });
  if (!course || !course.coverImage) {
    return notFoundCached("تصویری برای این دوره ثبت نشده است.");
  }

  if (user.role === "TEACHER" && !course.teacherCourses?.[0]) {
    return jsonError("شما به این دوره دسترسی ندارید.", 403);
  }
  if (user.role === "STUDENT" && !course.enrollments?.[0]) {
    return jsonError("شما به این دوره دسترسی ندارید.", 403);
  }

  const image = await loadCoverImage(getStorage(), course.coverImage, width);
  if (!image) return notFoundCached("تصویر یافت نشد.");

  const etag = `"${createHash("sha1").update(image.key).digest("base64url").slice(0, 16)}"`;
  const hasVersion = new URL(request.url).searchParams.has("v");
  const cacheHeaders: Record<string, string> = {
    "Cache-Control": hasVersion ? LONG_CACHE : SHORT_CACHE,
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    Vary: "Cookie",
  };

  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: cacheHeaders });
  }

  return new Response(new Uint8Array(image.data), {
    status: 200,
    headers: {
      ...cacheHeaders,
      "Content-Type": image.mime,
      "Content-Length": String(image.data.length),
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
