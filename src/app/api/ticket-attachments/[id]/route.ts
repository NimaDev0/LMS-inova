import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { ticketAccessForAsync } from "@/lib/access";
import { jsonError } from "@/lib/http";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

/**
 * دریافت پیوست تیکت از مسیر امن سمت سرور
 * GET /api/ticket-attachments/[id]?mode=inline|attachment
 *
 * دسترسی: فقط هنرجوی صاحب تیکت، مدرسِ اختصاص‌یافته همان تیکت یا ادمین
 * (هنرجوی دیگر یا مدرس دیگر به هیچ عنوان امکان دریافت ندارد)
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای دریافت فایل باید وارد حساب خود شوید.", 401);

  const { id } = await params;
  const attachmentId = Number(id);
  if (!Number.isInteger(attachmentId) || attachmentId <= 0) {
    return jsonError("شناسه فایل نامعتبر است.", 400);
  }

  const attachment = await db.ticketAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      ticketMessage: {
        select: {
          ticket: { select: { id: true, studentId: true, teacherId: true, courseId: true } },
        },
      },
    },
  });
  if (!attachment) return jsonError("فایل موردنظر پیدا نشد.", 404);

  // کنترل دسترسی سمت سرور به تیکتِ صاحب فایل
  const access = await ticketAccessForAsync(user, attachment.ticketMessage.ticket);
  if (!access.canView) return jsonError("شما به این فایل دسترسی ندارید.", 403);

  const data = await getStorage().get(attachment.filePath);
  if (!data) return jsonError("فایل در حافظه ذخیره‌سازی یافت نشد.", 404);

  const url = new URL(request.url);
  const isImage = attachment.mimeType.startsWith("image/");
  const inline = url.searchParams.get("mode") === "inline" && isImage;

  const fileName = attachment.originalName;
  // نام فارسی مطابق RFC 5987 + جایگزین ASCII برای مرورگرهای قدیمی
  const asciiFallback =
    fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") ||
    `inova-attachment-${attachment.id}`;

  const disposition = `${inline ? "inline" : "attachment"}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;

  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": attachment.mimeType,
      "Content-Length": String(data.length),
      "Content-Disposition": disposition,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
