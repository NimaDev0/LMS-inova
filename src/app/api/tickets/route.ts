import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getStorage, randomName } from "@/lib/storage";
import { isSameOrigin, jsonError } from "@/lib/http";
import { requireUserApi } from "@/lib/guards";
import { teacherTicketGroupAccess } from "@/lib/access";
import { notifyTicketMessage } from "@/lib/notifications";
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
 *   courseId, teacherId, subject, messageBody, files (چندتایی)
 *
 * اعتبارسنجی سمت سرور:
 *   - هنرجو باید در دوره ثبت‌نام کرده باشد
 *   - مدرس باید به همان دوره اختصاص یافته باشد (و فعال باشد)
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

  const parsed = ticketCreateSchema.safeParse({
    courseId: Number(form.get("courseId")),
    teacherId: Number(form.get("teacherId")),
    subject: String(form.get("subject") ?? "").trim(),
    messageBody: String(form.get("messageBody") ?? "").trim(),
  });
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "اطلاعات پیام معتبر نیست.", 400);
  }

  const { courseId, teacherId, subject, messageBody } = parsed.data;

  // دوره باید فعال و به این هنرجو تخصیص یافته باشد
  const course = await db.course.findFirst({
    where: {
      id: courseId,
      isActive: true,
      enrollments: { some: { studentId: user.id } },
    },
    select: { id: true, title: true },
  });
  if (!course) return jsonError("دوره انتخاب‌شده معتبر نیست یا به شما تخصیص نیافته است.", 403);

  // مدرس باید مدرسِ همین دوره باشد و حساب فعال داشته باشد
  const teacher = await db.user.findFirst({
    where: {
      id: teacherId,
      role: "TEACHER",
      isActive: true,
      teacherCourses: { some: { courseId } },
    },
    select: { id: true, fullName: true },
  });
  if (!teacher) {
    return jsonError("مدرس انتخاب‌شده به این دوره تخصیص نیافته است.", 403);
  }

  // گروه‌محور: مدرس باید مدرسِ گروه هنرجو باشد
  const groupOk = await teacherTicketGroupAccess(teacher.id, {
    studentId: user.id,
    courseId,
  });
  if (!groupOk) {
    return jsonError("مدرس انتخاب‌شده به گروه شما تخصیص نیافته است.", 403);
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
