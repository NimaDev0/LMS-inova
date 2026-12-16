import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

/**
 * دریافت فایل آموزشی از طریق مسیر امن سمت سرور
 * GET /api/files/[id]?mode=inline|attachment
 * دسترسی: مدیر یا هنرجوی دارای ثبت‌نام در دوره جلسه
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای دریافت فایل باید وارد حساب خود شوید.", 401);

  const { id } = await params;
  const materialId = Number(id);
  if (!Number.isInteger(materialId) || materialId <= 0) {
    return jsonError("شناسه فایل نامعتبر است.", 400);
  }

  const material = await db.material.findUnique({
    where: { id: materialId },
    include: {
      session: {
        select: {
          groupId: true,
          course: { select: { id: true, isActive: true } },
        },
      },
    },
  });
  if (!material || material.type !== "FILE" || !material.filePath) {
    return jsonError("فایل موردنظر پیدا نشد.", 404);
  }

  // کنترل دسترسی: مدیر همه فایل‌ها را می‌گیرد
  if (user.role !== "ADMIN") {
    if (user.role === "TEACHER") {
      // مدرس فقط فایل جلسه‌های گروه تخصیص‌یافته خودش را می‌گیرد
      const assigned = await db.teacherCourse.findFirst({
        where: {
          teacherId: user.id,
          courseId: material.session.course.id,
          ...(material.session.groupId ? { groupId: material.session.groupId } : {}),
        },
        select: { id: true },
      });
      if (!assigned) return jsonError("شما به این فایل دسترسی ندارید.", 403);
    } else {
      if (!material.session.course.isActive) {
        return jsonError("این دوره در حال حاضر غیرفعال است.", 403);
      }
      // فایل جلسه فقط برای هنرجوی همان گروه (ترم) قابل دریافت است
      const enrolled = await db.courseEnrollment.findFirst({
        where: {
          studentId: user.id,
          courseId: material.session.course.id,
          ...(material.session.groupId ? { groupId: material.session.groupId } : {}),
        },
      });
      if (!enrolled) return jsonError("شما به این فایل دسترسی ندارید.", 403);
    }
  }

  const data = await getStorage().get(material.filePath);
  if (!data) return jsonError("فایل در حافظه ذخیره‌سازی یافت نشد.", 404);

  const url = new URL(request.url);
  const inline = url.searchParams.get("mode") === "inline";
  const isViewable =
    inline &&
    (material.mimeType?.startsWith("image/") || material.mimeType === "application/pdf");

  const fileName = material.originalFileName || material.title;
  // نام فارسی مطابق RFC 5987 + جایگزین ASCII برای مرورگرهای قدیمی
  const asciiFallback =
    fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") ||
    `inova-file-${material.id}.${material.filePath.split(".").pop()}`;

  const disposition = `${isViewable ? "inline" : "attachment"}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;

  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": material.mimeType ?? "application/octet-stream",
      "Content-Length": String(data.length),
      "Content-Disposition": disposition,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
