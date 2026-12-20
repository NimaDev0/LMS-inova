import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getStorage, randomName } from "@/lib/storage";
import { isSameOrigin, jsonError } from "@/lib/http";
import { requireUserApi } from "@/lib/guards";
import { notifyTicketMessage } from "@/lib/notifications";
import {
  resolveManagementRecipient,
  verifyStudentTeacherRecipient,
} from "@/lib/ticket-recipients";
import { validateUpload, sniffMatchesExtension } from "@/lib/files";
import {
  ticketCreateSchema,
  ALLOWED_TICKET_EXTENSIONS,
  MIME_BY_EXTENSION,
  EXTENSION_LABELS,
  MAX_TICKET_ATTACHMENTS,
  getTicketMaxUploadBytes,
  getTicketMaxUploadMb,
} from "@/lib/validation";

export const runtime = "nodejs";

/**
 * ثبت تیکت جدید توسط هنرجو — همراه با پیام اول و پیوست‌های اختیاری
 * POST /api/tickets — multipart/form-data:
 *   recipientType (TEACHER | MANAGEMENT), courseId, teacherId, subject, messageBody, files
 *
 * اعتبارسنجی سمت سرور:
 *   - هویت فرستنده فقط از Session
 *   - گیرنده مدرس: ثبت‌نام فعال هنرجو + تخصیص دقیق مدرس به همان دوره و گروه
 *   - گیرنده مدیریت: حساب ADMIN فعال موجود در سامانه
 */
export async function POST(request: Request) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای ارسال پیام باید وارد حساب خود شوید.", 401);
  if (user.role !== "STUDENT") return jsonError("فقط هنرجویان می‌توانند پیام ارسال کنند.", 403);
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const recipientTypeRaw = String(form.get("recipientType") ?? "TEACHER").trim().toUpperCase();
  const courseIdRaw = String(form.get("courseId") ?? "").trim();
  const teacherIdRaw = String(form.get("teacherId") ?? "").trim();
  const parsed = ticketCreateSchema.safeParse({
    recipientType: recipientTypeRaw,
    courseId: courseIdRaw ? Number(courseIdRaw) : null,
    teacherId: teacherIdRaw ? Number(teacherIdRaw) : null,
    subject: String(form.get("subject") ?? "").trim(),
    messageBody: String(form.get("messageBody") ?? "").trim(),
  });
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "اطلاعات پیام معتبر نیست.", 400);
  }

  const { recipientType, subject, messageBody } = parsed.data;
  let courseId: number | null = null;
  let teacher: { id: number; fullName: string };

  if (recipientType === "MANAGEMENT") {
    // گیرنده مدیریت: نقش ADMIN و فعال بودن حساب مقصد در سرور بررسی می‌شود.
    // شناسه ارسالی از کلاینت برای مدیریت نادیده گرفته می‌شود.
    const admin = await resolveManagementRecipient();
    if (!admin) {
      return jsonError("حساب مدیریت فعالی برای دریافت پیام یافت نشد.", 403);
    }
    courseId = null;
    teacher = admin;
  } else {
    if (!parsed.data.courseId || !parsed.data.teacherId) {
      return jsonError("دوره و مدرس را انتخاب کنید.", 400);
    }
    // ثبت‌نام هنرجو و تخصیص دقیق مدرس به همان دوره و گروه هنرجو
    const verified = await verifyStudentTeacherRecipient(
      user.id,
      parsed.data.courseId,
      parsed.data.teacherId
    );
    if (!verified.ok) return jsonError(verified.error, verified.status);
    courseId = verified.courseId;
    teacher = verified.teacher;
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

  // ---------- ذخیره فایل‌ها سپس ثبت تراکنشی ----------
  const storage = getStorage();
  for (const v of validated) {
    await storage.put(v.key, v.data);
  }

  try {
    const ticket = await db.$transaction(async (tx) => {
      const ticket = await tx.ticket.create({
        data: {
          studentId: user.id,
          courseId,
          teacherId: teacher.id,
          subject,
          status: "OPEN",
        },
      });

      const message = await tx.ticketMessage.create({
        data: {
          ticketId: ticket.id,
          senderId: user.id,
          senderName: user.fullName,
          senderRole: user.role,
          messageBody,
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

      return ticket;
    });

    await notifyTicketMessage({
      ticketId: ticket.id,
      studentId: user.id,
      teacherId: teacher.id,
      courseId,
      sender: user,
    });

    revalidatePath("/dashboard/tickets");
    revalidatePath("/teacher/tickets");
    revalidatePath("/admin/tickets");
    revalidatePath("/admin");

    return Response.json({ ok: true, ticketId: ticket.id }, { status: 201 });
  } catch (e) {
    // در صورت خطای دیتابیس، فایل‌های نوشته‌شده را پاک می‌کنیم
    console.error("[tickets:create]", e instanceof Error ? e.message : e);
    await Promise.allSettled(validated.map((v) => storage.delete(v.key)));
    return jsonError("ارسال پیام ناموفق بود. لطفاً دوباره تلاش کنید.", 500);
  }
}
