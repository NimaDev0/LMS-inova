import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";
import { getStorage } from "@/lib/storage";
import { sniffMatchesExtension } from "@/lib/files";
import { getFileExtension, MIME_BY_EXTENSION } from "@/lib/validation";
import {
  AVATAR_ALLOWED_EXTENSIONS,
  buildAvatarKey,
  getAvatarMaxUploadMb,
  getAvatarMaxUploadBytes,
  stripJpegMetadata,
} from "@/lib/avatar";

export const runtime = "nodejs";

function refreshAvatarViews() {
  revalidatePath("/account");
  revalidatePath("/dashboard");
  revalidatePath("/teacher");
  revalidatePath("/teacher/account");
  revalidatePath("/admin");
  revalidatePath("/admin/students");
  revalidatePath("/admin/teachers");
}

/**
 * بارگذاری/تغییر تصویر پروفایل — فقط برای حساب خودِ کاربر
 * POST /api/account/avatar — multipart/form-data با فیلد file
 */
export async function POST(request: Request) {
  const user = await requireUserApi();
  if (!user) return jsonError("دسترسی غیرمجاز است.", 401);
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const file = form.get("file");
  if (!(file instanceof File)) return jsonError("تصویری انتخاب نشده است.", 400);

  // پسوند تنها ملاک نیست؛ حجم و امضای باینری واقعی فایل هم بررسی می‌شود
  const rawName = (file.name ?? "").replace(/[\r\n"/\\]+/g, " ").trim();
  const ext = getFileExtension(rawName);
  if (!ext || !AVATAR_ALLOWED_EXTENSIONS.includes(ext as (typeof AVATAR_ALLOWED_EXTENSIONS)[number])) {
    return jsonError("فقط تصاویر JPG، JPEG، PNG و WebP مجاز هستند.", 400);
  }

  if (file.size <= 0) return jsonError("فایل انتخاب‌شده خالی است.", 400);
  const maxBytes = getAvatarMaxUploadBytes();
  if (file.size > maxBytes) {
    return jsonError(
      `حجم تصویر باید کمتر از ${getAvatarMaxUploadMb()} مگابایت باشد.`,
      400
    );
  }

  // MIME ادعایی مرورگر پذیرفته نمی‌شود؛ تنها MIME متناظر پسوند و امضای واقعی فایل
  const declaredMime = file.type;
  const expectedMime = MIME_BY_EXTENSION[ext] ?? "";
  if (declaredMime && declaredMime !== expectedMime) {
    return jsonError("نوع فایل با پسوند آن هم‌خوانی ندارد.", 400);
  }

  let data: Buffer = Buffer.from(await file.arrayBuffer());
  if (!sniffMatchesExtension(data, ext)) {
    return jsonError("محتوای فایل تصویری معتبر نیست.", 400);
  }

  // حذف متادیتای غیرضروری JPEG در صورت امکان
  if (ext === "jpg" || ext === "jpeg") {
    data = stripJpegMetadata(data);
  }

  const previous = await db.user.findUnique({
    where: { id: user.id },
    select: { avatarKey: true },
  });

  const key = buildAvatarKey(user.id, ext);
  await getStorage().put(key, data);

  try {
    await db.user.update({ where: { id: user.id }, data: { avatarKey: key } });
  } catch (error) {
    // ذخیره در دیتابیس ناموفق بود → فایل جدید پاک می‌شود و تصویر قبلی دست‌نخورده می‌ماند
    await getStorage().delete(key);
    console.error("[avatar:update]", error instanceof Error ? error.message : error);
    return jsonError("ذخیره تصویر پروفایل ناموفق بود.", 500);
  }

  // فایل قبلی فقط پس از ذخیره موفق تصویر جدید حذف می‌شود
  if (previous?.avatarKey && previous.avatarKey !== key) {
    await getStorage().delete(previous.avatarKey).catch(() => undefined);
  }

  refreshAvatarViews();
  return Response.json({ ok: true }, { status: 201 });
}

/**
 * حذف تصویر پروفایل — فقط تصویر همین کاربر و بدون اثر بر سایر فایل‌ها
 * DELETE /api/account/avatar
 */
export async function DELETE(request: Request) {
  const user = await requireUserApi();
  if (!user) return jsonError("دسترسی غیرمجاز است.", 401);
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  const row = await db.user.findUnique({
    where: { id: user.id },
    select: { avatarKey: true },
  });
  if (!row?.avatarKey) return Response.json({ ok: true });

  await db.user.update({ where: { id: user.id }, data: { avatarKey: null } });
  await getStorage().delete(row.avatarKey).catch(() => undefined);

  refreshAvatarViews();
  return Response.json({ ok: true });
}
