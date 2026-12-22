import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";
import { getStorage, buildCoverKey } from "@/lib/storage";
import { validateUpload, sniffMatchesExtension } from "@/lib/files";
import { ALLOWED_COVER_EXTENSIONS } from "@/lib/validation";
import {
  deleteCoverFiles,
  optimizeCoverUpload,
  writeCoverThumbnails,
} from "@/lib/cover-image";

export const runtime = "nodejs";

/**
 * بارگذاری تصویر کاور دوره (فقط مدیر)
 * POST /api/admin/covers — multipart/form-data
 */
export async function POST(request: Request) {
  const admin = await requireAdminApi();
  if (!admin) return jsonError("دسترسی غیرمجاز است.", 403);
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const courseId = Number(form.get("courseId"));
  if (!Number.isInteger(courseId) || courseId <= 0) {
    return jsonError("شناسه دوره نامعتبر است.", 400);
  }

  const course = await db.course.findUnique({ where: { id: courseId } });
  if (!course) return jsonError("دوره موردنظر پیدا نشد.", 404);

  const file = form.get("file");
  if (!(file instanceof File)) {
    return jsonError("تصویری انتخاب نشده است.", 400);
  }

  const check = validateUpload(file, ALLOWED_COVER_EXTENSIONS);
  if (!check.ok) return jsonError(check.error, 400);

  const data = Buffer.from(await file.arrayBuffer());
  if (!sniffMatchesExtension(data, check.file.ext)) {
    return jsonError("محتوای فایل تصویری نیست.", 400);
  }

  // تبدیل به WebP بهینه 16:9 (حداکثر 1280×720) و ساخت نسخه‌های کارت (480/960)
  const storage = getStorage();
  let key: string;
  let optimized: Buffer | null = null;
  try {
    optimized = await optimizeCoverUpload(data);
  } catch {
    optimized = null;
  }

  if (optimized) {
    key = buildCoverKey(courseId, "webp");
    await storage.put(key, optimized);
    await writeCoverThumbnails(storage, key, optimized);
  } else {
    // اگر پردازش تصویر ممکن نبود، فایل اصلی ذخیره می‌شود و در نخستین درخواست بهینه می‌شود
    key = buildCoverKey(courseId, check.file.ext);
    await storage.put(key, data);
  }

  // کاور قبلی و نسخه‌های بهینه‌اش (در صورت وجود) از حافظه حذف می‌شوند
  if (course.coverImage) {
    await deleteCoverFiles(storage, course.coverImage);
  }

  try {
    await db.course.update({ where: { id: courseId }, data: { coverImage: key } });
  } catch (error) {
    await deleteCoverFiles(storage, key);
    console.error("[covers:update]", error instanceof Error ? error.message : error);
    return jsonError("ذخیره تصویر کاور ناموفق بود.", 500);
  }

  revalidatePath(`/admin/courses/${courseId}`);
  revalidatePath("/admin/courses");
  revalidatePath("/admin");
  revalidatePath("/teacher");
  revalidatePath("/teacher/courses");
  revalidatePath(`/teacher/courses/${courseId}`);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/courses");

  const version = encodeURIComponent(key.slice(-12));
  return Response.json(
    { ok: true, url: `/api/covers/${courseId}?v=${version}` },
    { status: 201 }
  );
}
