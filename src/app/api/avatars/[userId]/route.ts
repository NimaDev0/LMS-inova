import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

const MIME_BY_IMAGE_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/**
 * نمایش تصویر پروفایل از فضای امن
 * GET /api/avatars/[userId]
 *
 * دسترسی: خود کاربر یا مدیر سامانه.
 * مدرس و هنرجو به تصویر کاربران دیگر دسترسی ندارند.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const viewer = await requireUserApi();
  if (!viewer) return jsonError("دسترسی غیرمجاز است.", 401);

  const { userId: rawId } = await params;
  const userId = Number(rawId);
  if (!Number.isInteger(userId) || userId <= 0) {
    return jsonError("شناسه کاربر نامعتبر است.", 400);
  }

  if (viewer.id !== userId && viewer.role !== "ADMIN") {
    return jsonError("شما به این تصویر دسترسی ندارید.", 403);
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { avatarKey: true },
  });
  if (!user?.avatarKey) return jsonError("تصویر پروفایلی ثبت نشده است.", 404);

  const data = await getStorage().get(user.avatarKey);
  if (!data) return jsonError("تصویر یافت نشد.", 404);

  const ext = user.avatarKey.split(".").pop()?.toLowerCase() ?? "";
  const mime = MIME_BY_IMAGE_EXT[ext] ?? "application/octet-stream";
  if (!mime.startsWith("image/")) return jsonError("نوع فایل مجاز نیست.", 415);

  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Length": String(data.length),
      "Cache-Control": "private, max-age=60",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
