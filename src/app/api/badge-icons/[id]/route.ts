import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { getStorage } from "@/lib/storage";
import { BADGE_ICON_MIME, type BadgeIconExt } from "@/lib/badge-icon";

export const runtime = "nodejs";

/**
 * ارائه آیکون اختصاصی Badge از فضای امن (خارج از public)
 * GET /api/badge-icons/[id]
 *
 * - فقط کاربران واردشده و فعال (آیکون بخشی از رابط آموزشی است).
 * - مسیر فایل هرگز از ورودی کاربر گرفته نمی‌شود؛ فقط از رکورد Badge.
 * - همیشه inline و از نوع تصویر با nosniff ارائه می‌شود.
 * - آدرس شامل نسخه است، بنابراین کش طولانی امن است (بدون درخواست تکراری).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const viewer = await requireUserApi();
  if (!viewer) return jsonError("دسترسی غیرمجاز است.", 401);

  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonError("شناسه Badge نامعتبر است.", 400);
  }

  const badge = await db.gamificationBadge.findUnique({
    where: { id },
    select: { iconKey: true },
  });
  if (!badge?.iconKey) return jsonError("آیکونی برای این Badge ثبت نشده است.", 404);

  const data = await getStorage().get(badge.iconKey);
  if (!data) return jsonError("فایل آیکون یافت نشد.", 404);

  const ext = badge.iconKey.split(".").pop()?.toLowerCase() as BadgeIconExt | undefined;
  const mime = ext ? BADGE_ICON_MIME[ext] : undefined;
  if (!mime) return jsonError("نوع فایل مجاز نیست.", 415);

  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Length": String(data.length),
      "Cache-Control": "private, max-age=604800, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
