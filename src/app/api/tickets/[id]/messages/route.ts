import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getStorage, randomName } from "@/lib/storage";
import { isSameOrigin, jsonError } from "@/lib/http";
import { requireUserApi } from "@/lib/guards";
import { ticketAccessForAsync } from "@/lib/access";
import { notifyTicketMessage } from "@/lib/notifications";
import { validateUpload, sniffMatchesExtension } from "@/lib/files";
import {
  ticketReplySchema,
  ALLOWED_TICKET_EXTENSIONS,
  MIME_BY_EXTENSION,
  EXTENSION_LABELS,
  MAX_TICKET_ATTACHMENTS,
  getTicketMaxUploadBytes,
  getTicketMaxUploadMb,
} from "@/lib/validation";

export const runtime = "nodejs";

/**
 * ارسال پیام جدید در تیکت — هنرجوی صاحب تیکت، مدرس اختصاص‌یافته یا ادمین
 * POST /api/tickets/[id]/messages — multipart/form-data:
 *   messageBody, files (چندتایی، اختیاری)
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای ارسال پیام باید وارد حساب خود شوید.", 401);
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  const { id } = await params;
  const ticketId = Number(id);
  if (!Number.isInteger(ticketId) || ticketId <= 0) {
    return jsonError("شناسه پیام نامعتبر است.", 400);
  }

  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    select: { id: true, studentId: true, teacherId: true, courseId: true },
  });
  if (!ticket) return jsonError("پیام موردنظر پیدا نشد.", 404);

  // کنترل دسترسی سمت سرور: فقط اشتراک‌کنندگان تیکت
  const access = await ticketAccessForAsync(user, ticket);
  if (!access.canReply) {
    return jsonError("شما به این پیام دسترسی ندارید.", 403);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const parsed = ticketReplySchema.safeParse({
    messageBody: String(form.get("messageBody") ?? "").trim(),
  });
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "متن پیام معتبر نیست.", 400);
  }

  // ---------- اعتبارسنجی پیوست‌ها ----------
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_TICKET_ATTACHMENTS) {
    return jsonError(`حداکثر ${MAX_TICKET_ATTACHMENTS} فایل را می‌توانید پیوست کنید.`, 400);
  }

  const maxBytes = getTicketMaxUploadBytes();
  const validated: {
    originalName: string;
    storedName: string;
    key: string;
    mimeType: string;
    data: Buffer;
  }[] = [];

  for (const file of files) {
    const check = validateUpload(file, ALLOWED_TICKET_EXTENSIONS);
    if (!check.ok) return jsonError(check.error, 400);

    if (file.size > maxBytes) {
      return jsonError(
        `حجم هر پیوست حداکثر ${getTicketMaxUploadMb()} مگابایت است؛ فایل «${check.file.originalName}» بزرگ‌تر است.`,
        400
      );
    }

    const data = Buffer.from(await file.arrayBuffer());
    if (!sniffMatchesExtension(data, check.file.ext)) {
      return jsonError(
        `محتوای فایل «${check.file.originalName}» با فرمت اعلام‌شده (${EXTENSION_LABELS[check.file.ext] ?? check.file.ext}) هم‌خوانی ندارد.`,
        400
      );
    }

    const storedName = `${randomName()}.${check.file.ext}`;
    validated.push({
      originalName: check.file.originalName,
      storedName,
      key: `uploads/tickets/${storedName}`,
      mimeType: MIME_BY_EXTENSION[check.file.ext] ?? "application/octet-stream",
      data,
    });
  }

  const storage = getStorage();
  for (const v of validated) {
    await storage.put(v.key, v.data);
  }

  try {
    await db.$transaction(async (tx) => {
      const message = await tx.ticketMessage.create({
        data: {
          ticketId,
          senderId: user.id,
          senderName: user.fullName,
          senderRole: user.role,
          messageBody: parsed.data.messageBody,
        },
      });

      if (validated.length > 0) {
        await tx.ticketAttachment.createMany({
          data: validated.map((v) => ({
            ticketMessageId: message.id,
            originalName: v.originalName,
            storedName: v.storedName,
            filePath: v.key,
            mimeType: v.mimeType,
            fileSize: v.data.length,
          })),
        });
      }

      // آپدیت ۱۴: پیام جدید، مکالمه را از حالت «حذف از صندوق» خارج می‌کند
      // تا پاسخ تازه در صندوق همهٔ طرف‌ها دوباره دیده شود.
      await tx.ticketInboxDeletion.deleteMany({ where: { ticketId } });

      // وضعیت تیکت بر اساس نقش فرستنده به‌روز می‌شود:
      // پیام هنرجو ← باز (نیازمند پاسخ) / پاسخ مدرس یا ادمین ← پاسخ داده شده
      const nextStatus = user.role === "STUDENT" ? "OPEN" : "ANSWERED";
      await tx.ticket.update({
        where: { id: ticketId },
        data: { status: nextStatus, closedAt: null },
      });
    });

    await notifyTicketMessage({
      ticketId,
      studentId: ticket.studentId,
      teacherId: ticket.teacherId,
      courseId: ticket.courseId,
      sender: user,
    });

    revalidatePath(`/dashboard/tickets/${ticketId}`);
    revalidatePath(`/teacher/tickets/${ticketId}`);
    revalidatePath(`/admin/tickets/${ticketId}`);
    revalidatePath("/admin/tickets");
    revalidatePath("/teacher/tickets");
    revalidatePath("/dashboard/tickets");

    return Response.json({ ok: true }, { status: 201 });
  } catch (e) {
    console.error("[tickets:reply]", e instanceof Error ? e.message : e);
    await Promise.allSettled(validated.map((v) => storage.delete(v.key)));
    return jsonError("ارسال پیام ناموفق بود. لطفاً دوباره تلاش کنید.", 500);
  }
}
