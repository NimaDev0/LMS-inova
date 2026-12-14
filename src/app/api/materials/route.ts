import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireCourseManager } from "@/lib/access";
import { isSameOrigin, jsonError } from "@/lib/http";
import { getStorage, buildMaterialKey } from "@/lib/storage";
import { validateUpload, sniffMatchesExtension } from "@/lib/files";
import { normalizeContentCategory } from "@/lib/content-categories";
import {
  ALLOWED_MATERIAL_EXTENSIONS,
  materialMetaSchema,
  EXTENSION_LABELS,
} from "@/lib/validation";

export const runtime = "nodejs";

/**
 * آپلود فایل آموزشی جلسه — ادمین یا مدرسِ اختصاص‌یافته به دوره
 * POST /api/materials — multipart/form-data
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const sessionId = Number(form.get("sessionId"));
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return jsonError("شناسه جلسه نامعتبر است.", 400);
  }

  const session = await db.session.findUnique({
    where: { id: sessionId },
    select: { id: true, courseId: true, groupId: true },
  });
  if (!session) return jsonError("جلسه موردنظر پیدا نشد.", 404);

  // کنترل دسترسی سمت سرور: ادمین یا مدرسِ همین دوره
  const user = await requireCourseManager(session.courseId, session.groupId);
  if (!user) return jsonError("شما اجازه بارگذاری فایل در این دوره را ندارید.", 403);

  const meta = materialMetaSchema.safeParse({
    title: String(form.get("title") ?? "").trim(),
    description: String(form.get("description") ?? "").trim(),
    category: String(form.get("category") ?? "").trim(),
  });
  if (!meta.success) {
    return jsonError(meta.error.issues[0]?.message ?? "اطلاعات عنوان معتبر نیست.", 400);
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return jsonError("فایلی برای بارگذازی انتخاب نشده است.", 400);
  }

  const check = validateUpload(file, ALLOWED_MATERIAL_EXTENSIONS);
  if (!check.ok) return jsonError(check.error, 400);

  const data = Buffer.from(await file.arrayBuffer());

  // بررسی امضای باینری واقعی فایل (نه صرفاً پسوند اعلام‌شده)
  if (!sniffMatchesExtension(data, check.file.ext)) {
    return jsonError(
      `محتوای فایل با فرمت اعلام‌شده (${EXTENSION_LABELS[check.file.ext] ?? check.file.ext}) هم‌خوانی ندارد.`,
      400
    );
  }

  const key = buildMaterialKey(session.courseId, session.id, check.file.ext);
  await getStorage().put(key, data);

  const material = await db.material.create({
    data: {
      sessionId: session.id,
      title: meta.data.title,
      description: meta.data.description ?? "",
      category: normalizeContentCategory(meta.data.category),
      type: "FILE",
      filePath: key,
      originalFileName: check.file.originalName,
      fileSize: data.length,
      mimeType: check.file.mimeType,
      createdById: user.id,
    },
  });

  revalidatePath(`/admin/courses/${session.courseId}/sessions/${session.id}`);
  revalidatePath(`/teacher/courses/${session.courseId}/sessions/${session.id}`);
  revalidatePath(`/teacher/sessions`);
  revalidatePath(`/dashboard/sessions/${session.id}`);

  return Response.json({ ok: true, id: material.id }, { status: 201 });
}
