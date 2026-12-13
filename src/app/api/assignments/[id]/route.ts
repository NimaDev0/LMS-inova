import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";
import { canManageCourse } from "@/lib/assignments";
import { getStorage, buildAssignmentKey } from "@/lib/storage";
import { validateUpload, sniffMatchesExtension } from "@/lib/files";
import { notifyMany, NOTIFICATION_TYPES } from "@/lib/notifications";
import { writeAudit } from "@/lib/audit";
import {
  assignmentInputSchema,
  parseDateTime,
  firstZodError,
  ALLOWED_ASSIGNMENT_EXTENSIONS,
  MAX_ASSIGNMENT_ATTACHMENTS,
  getAssignmentMaxUploadBytes,
  getAssignmentMaxUploadMb,
  EXTENSION_LABELS,
} from "@/lib/validation";

export const runtime = "nodejs";

function flag(form: FormData, key: string): boolean {
  const value = form.get(key);
  return value === "on" || value === "true" || value === "1";
}

/** ویرایش تکلیف (متادیتا، مخاطبان و افزودن فایل راهنما) */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای ویرایش تکلیف باید وارد حساب خود شوید.", 401);
  if (user.role !== "ADMIN" && user.role !== "TEACHER") {
    return jsonError("فقط مدیر یا مدرس می‌تواند تکلیف را ویرایش کند.", 403);
  }
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  const { id } = await params;
  const assignmentId = Number(id);
  if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
    return jsonError("شناسه تکلیف نامعتبر است.", 400);
  }

  const existing = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: {
      id: true,
      courseId: true,
      groupId: true,
      title: true,
      maxScore: true,
      audienceAll: true,
      isArchived: true,
    },
  });
  if (!existing) return jsonError("تکلیف موردنظر پیدا نشد.", 404);
  if (!(await canManageCourse(user, existing.courseId, existing.groupId))) {
    return jsonError("شما اجازه ویرایش این تکلیف را ندارید.", 403);
  }

  if (existing.isArchived) {
    return jsonError("تکلیف آرشیوشده قابل ویرایش نیست؛ ابتدا آن را بازیابی کنید.", 400);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const parsed = assignmentInputSchema.safeParse({
    title: String(form.get("title") ?? "").trim(),
    description: String(form.get("description") ?? "").trim(),
    maxScore: Number(form.get("maxScore")),
    publishedAt: parseDateTime(String(form.get("publishedAt") ?? "")),
    dueAt: parseDateTime(String(form.get("dueAt") ?? "")),
    allowLate: flag(form, "allowLate"),
    audienceAll: flag(form, "audienceAll"),
    studentIds: form
      .getAll("studentIds")
      .map((v) => Number(v))
      .filter((n) => Number.isInteger(n) && n > 0),
    isActive: flag(form, "isActive"),
  });
  if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
  const data = parsed.data;

  // گروه (در صورت ارسال) باید معتبر و در دسترس باشد
  const rawGroupId = form.get("groupId");
  let groupId = existing.groupId;
  if (rawGroupId !== null && String(rawGroupId).trim() !== "") {
    const newGroupId = Number(rawGroupId);
    if (!Number.isInteger(newGroupId) || newGroupId <= 0) {
      return jsonError("گروه انتخاب‌شده برای این دوره معتبر نیست.", 400);
    }
    const group = await db.courseGroup.findFirst({
      where: { id: newGroupId, courseId: existing.courseId },
      select: { id: true },
    });
    if (!group) return jsonError("گروه انتخاب‌شده برای این دوره معتبر نیست.", 400);
    if (!(await canManageCourse(user, existing.courseId, group.id))) {
      return jsonError("شما اجازه ویرایش این تکلیف برای این گروه را ندارید.", 403);
    }
    groupId = group.id;
  }

  // کاهش سقف امتیاز نباید امتیاز ثبت‌شده‌ای را نامعتبر کند
  if (data.maxScore < existing.maxScore) {
    const highest = await db.studentScore.findFirst({
      where: { assignmentId },
      orderBy: { score: "desc" },
      select: { score: true },
    });
    if (highest && highest.score > data.maxScore) {
      return jsonError(
        `سقف امتیاز نمی‌تواند کمتر از بالاترین امتیاز ثبت‌شده (${highest.score}) باشد.`,
        400
      );
    }
  }

  const enrolled =
    data.studentIds.length > 0
      ? await db.courseEnrollment.findMany({
          where: {
            courseId: existing.courseId,
            ...(groupId ? { groupId } : {}),
            studentId: { in: data.studentIds },
          },
          select: { studentId: true },
        })
      : [];
  const recipientIds = enrolled.map((e) => e.studentId);
  if (!data.audienceAll && recipientIds.length === 0) {
    return jsonError("برای انتشار اختصاصی، حداقل یک هنرجوی این دوره را انتخاب کنید.", 400);
  }

  const files = form
    .getAll("files")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_ASSIGNMENT_ATTACHMENTS) {
    return jsonError(`حداکثر ${MAX_ASSIGNMENT_ATTACHMENTS} فایل راهنما مجاز است.`, 400);
  }

  const maxBytes = getAssignmentMaxUploadBytes();
  const prepared: Array<{ ext: string; mimeType: string; originalName: string; data: Buffer }> = [];
  for (const file of files) {
    const check = validateUpload(file, ALLOWED_ASSIGNMENT_EXTENSIONS);
    if (!check.ok) return jsonError(check.error, 400);
    if (file.size > maxBytes) {
      return jsonError(
        `حجم هر فایل حداکثر ${getAssignmentMaxUploadMb()} مگابایت است؛ فایل «${check.file.originalName}» بزرگ‌تر است.`,
        400
      );
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    if (!sniffMatchesExtension(buffer, check.file.ext)) {
      return jsonError(
        `محتوای فایل «${check.file.originalName}» با فرمت اعلام‌شده (${EXTENSION_LABELS[check.file.ext] ?? check.file.ext}) هم‌خوانی ندارد.`,
        400
      );
    }
    prepared.push({ ...check.file, data: buffer });
  }

  const storage = getStorage();
  const written: string[] = [];

  try {
    await db.$transaction(async (tx) => {
      await tx.assignment.update({
        where: { id: assignmentId },
        data: {
          title: data.title,
          description: data.description ?? "",
          groupId,
          maxScore: data.maxScore,
          publishedAt: data.publishedAt,
          dueAt: data.dueAt,
          allowLate: data.allowLate,
          audienceAll: data.audienceAll,
          isActive: data.isActive,
        },
      });

      await tx.assignmentRecipient.deleteMany({ where: { assignmentId } });
      if (!data.audienceAll) {
        await tx.assignmentRecipient.createMany({
          data: recipientIds.map((studentId) => ({ assignmentId, studentId })),
        });
      }
    });

    if (prepared.length > 0) {
      const attachments: Array<{
        assignmentId: number;
        originalName: string;
        storedName: string;
        filePath: string;
        mimeType: string;
        fileSize: number;
        uploadedById: number;
      }> = [];
      for (const item of prepared) {
        const key = buildAssignmentKey(assignmentId, item.ext);
        await storage.put(key, item.data);
        written.push(key);
        attachments.push({
          assignmentId,
          originalName: item.originalName,
          storedName: key.split("/").pop() ?? key,
          filePath: key,
          mimeType: item.mimeType,
          fileSize: item.data.length,
          uploadedById: user.id,
        });
      }
      await db.assignmentAttachment.createMany({ data: attachments });
    }

    // اعلان برای مخاطبانی که تازه اضافه شده‌اند (انتشار همین حالا)
    if (data.isActive && data.publishedAt.getTime() <= Date.now()) {
      const targets = data.audienceAll
        ? (
            await db.courseEnrollment.findMany({
              where: {
                courseId: existing.courseId,
                ...(groupId ? { groupId } : {}),
                student: { isActive: true },
              },
              select: { studentId: true },
            })
          ).map((e) => e.studentId)
        : recipientIds;

      await notifyMany(targets, {
        type: NOTIFICATION_TYPES.ASSIGNMENT_PUBLISHED,
        title: `تکلیف «${data.title}» به‌روزرسانی شد`,
        href: `/dashboard/assignments/${assignmentId}`,
        dedupeBase: `notif:publish:${assignmentId}`,
      });
    }

    await writeAudit({
      actor: user,
      action: "ASSIGNMENT_UPDATED",
      entityType: "Assignment",
      entityId: assignmentId,
      details: {
        previousTitle: existing.title,
        title: data.title,
        maxScore: data.maxScore,
        audienceAll: data.audienceAll,
      },
    });

    revalidatePath("/admin/assignments");
    revalidatePath(`/admin/assignments/${assignmentId}`);
    revalidatePath("/teacher/assignments");
    revalidatePath(`/teacher/assignments/${assignmentId}`);
    revalidatePath("/dashboard/assignments");
    revalidatePath(`/dashboard/assignments/${assignmentId}`);

    return Response.json({ ok: true, id: assignmentId });
  } catch (error) {
    console.error("[assignments:update]", error instanceof Error ? error.message : error);
    await Promise.allSettled(written.map((key) => storage.delete(key)));
    return jsonError("ویرایش تکلیف ناموفق بود. لطفاً دوباره تلاش کنید.", 500);
  }
}
