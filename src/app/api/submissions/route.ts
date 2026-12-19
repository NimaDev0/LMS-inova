import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";
import {
  canStudentSubmit,
  STUDENT_ASSIGNMENT_WHERE,
} from "@/lib/assignments";
import { getStorage, buildSubmissionKey } from "@/lib/storage";
import { validateUpload, sniffMatchesExtension } from "@/lib/files";
import { notifyMany, NOTIFICATION_TYPES } from "@/lib/notifications";
import { resolveSubmissionRecipientTeacherIds } from "@/lib/assignment-notifications";
import { writeAudit } from "@/lib/audit";
import {
  submissionNoteSchema,
  ALLOWED_SUBMISSION_EXTENSIONS,
  MAX_SUBMISSION_ATTACHMENTS,
  getAssignmentMaxUploadBytes,
  getAssignmentMaxUploadMb,
  EXTENSION_LABELS,
} from "@/lib/validation";

export const runtime = "nodejs";

/**
 * ارسال پاسخ هنرجو (نسخه جدید).
 * هر ارسال یک SubmissionVersion مستقل می‌سازد و هیچ نسخه قبلی حذف نمی‌شود.
 */
export async function POST(request: Request) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای ارسال پاسخ باید وارد حساب خود شوید.", 401);
  if (user.role !== "STUDENT") return jsonError("فقط هنرجویان می‌توانند پاسخ ارسال کنند.", 403);
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const assignmentId = Number(form.get("assignmentId"));
  if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
    return jsonError("شناسه تکلیف نامعتبر است.", 400);
  }

  // کنترل دسترسی کامل: ثبت‌نام، انتشار، مخاطب اختصاصی، فعال بودن
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, ...STUDENT_ASSIGNMENT_WHERE(user.id) },
    select: {
      id: true,
      title: true,
      courseId: true,
      groupId: true,
      isActive: true,
      isArchived: true,
      publishedAt: true,
      dueAt: true,
      allowLate: true,
    },
  });
  if (!assignment) return jsonError("تکلیف موردنظر پیدا نشد.", 404);

  const submission = await db.submission.findUnique({
    where: { assignmentId_studentId: { assignmentId, studentId: user.id } },
    select: {
      id: true,
      status: true,
      versions: { orderBy: { versionNo: "desc" }, take: 1, select: { versionNo: true } },
    },
  });

  const allowed = canStudentSubmit({
    assignment,
    submissionStatus: submission?.status ?? null,
  });
  if (!allowed.allowed) {
    return jsonError(allowed.reason ?? "ارسال پاسخ در حال حاضر مجاز نیست.", 403);
  }

  const files = form
    .getAll("files")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) {
    return jsonError("حداقل یک فایل برای پاسخ انتخاب کنید.", 400);
  }
  if (files.length > MAX_SUBMISSION_ATTACHMENTS) {
    return jsonError(`حداکثر ${MAX_SUBMISSION_ATTACHMENTS} فایل برای هر پاسخ مجاز است.`, 400);
  }

  const noteParsed = submissionNoteSchema.safeParse(String(form.get("note") ?? ""));
  if (!noteParsed.success) {
    return jsonError(noteParsed.error.issues[0]?.message ?? "توضیح پاسخ معتبر نیست.", 400);
  }

  const maxBytes = getAssignmentMaxUploadBytes();
  const prepared: Array<{ ext: string; mimeType: string; originalName: string; data: Buffer }> = [];
  for (const file of files) {
    const check = validateUpload(file, ALLOWED_SUBMISSION_EXTENSIONS);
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

  const versionNo = (submission?.versions[0]?.versionNo ?? 0) + 1;
  const now = new Date();
  const storage = getStorage();
  const written: string[] = [];

  try {
    const attachments: Array<{
      originalName: string;
      storedName: string;
      filePath: string;
      mimeType: string;
      fileSize: number;
    }> = [];

    for (const item of prepared) {
      const key = buildSubmissionKey(assignment.id, user.id, versionNo, item.ext);
      await storage.put(key, item.data);
      written.push(key);
      attachments.push({
        originalName: item.originalName,
        storedName: key.split("/").pop() ?? key,
        filePath: key,
        mimeType: item.mimeType,
        fileSize: item.data.length,
      });
    }

    const submissionId = await db.$transaction(async (tx) => {
      let targetId: number;
      if (submission) {
        await tx.submission.update({
          where: { id: submission.id },
          data: { status: "SUBMITTED", lastSubmittedAt: now },
        });
        targetId = submission.id;
      } else {
        const created = await tx.submission.create({
          data: {
            assignmentId: assignment.id,
            studentId: user.id,
            status: "SUBMITTED",
            firstSubmittedAt: now,
            lastSubmittedAt: now,
            firstVersionAt: now,
          },
        });
        targetId = created.id;
      }

      const version = await tx.submissionVersion.create({
        data: {
          submissionId: targetId,
          versionNo,
          note: noteParsed.data,
          submittedAt: now,
          isLate: allowed.isLate,
          submittedById: user.id,
        },
      });

      await tx.submissionAttachment.createMany({
        data: attachments.map((a) => ({ versionId: version.id, ...a })),
      });

      return targetId;
    });

    // اعلان فقط به مدرس(های) مجاز همان گروه تکلیف و هنرجو (گروه از دیتابیس)
    const teacherIds = await resolveSubmissionRecipientTeacherIds({
      courseId: assignment.courseId,
      assignmentGroupId: assignment.groupId,
      studentId: user.id,
    });
    await notifyMany(
      teacherIds,
      {
        type: submission
          ? NOTIFICATION_TYPES.SUBMISSION_RESUBMITTED
          : NOTIFICATION_TYPES.SUBMISSION_RECEIVED,
        title: `${submission ? "ارسال مجدد" : "پاسخ جدید"} — ${user.fullName}`,
        body: `تکلیف «${assignment.title}»${allowed.isLate ? " (ارسال دیرهنگام)" : ""}`,
        href: `/teacher/assignments/${assignment.id}`,
        dedupeBase: `notif:submission:${submissionId}:v${versionNo}`,
      }
    );

    await writeAudit({
      actor: user,
      action: submission ? "SUBMISSION_RESUBMITTED" : "SUBMISSION_CREATED",
      entityType: "Submission",
      entityId: submissionId,
      details: {
        assignment: assignment.title,
        version: versionNo,
        isLate: allowed.isLate,
        files: attachments.length,
      },
    });

    revalidatePath("/dashboard/assignments");
    revalidatePath(`/dashboard/assignments/${assignment.id}`);
    revalidatePath("/teacher/assignments");
    revalidatePath(`/teacher/assignments/${assignment.id}`);
    revalidatePath("/admin/assignments");
    revalidatePath(`/admin/assignments/${assignment.id}`);
    revalidatePath("/dashboard/progress");

    return Response.json({ ok: true, submissionId, versionNo }, { status: 201 });
  } catch (error) {
    console.error("[submissions:create]", error instanceof Error ? error.message : error);
    await Promise.allSettled(written.map((key) => storage.delete(key)));
    return jsonError("ثبت پاسخ ناموفق بود. لطفاً دوباره تلاش کنید.", 500);
  }
}
