import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";
import { canManageCourse } from "@/lib/assignments";
import { getStorage, buildFeedbackKey } from "@/lib/storage";
import { validateUpload, sniffMatchesExtension } from "@/lib/files";
import { applyEvaluation, afterEvaluationEffects } from "@/lib/scoring";
import { writeAudit } from "@/lib/audit";
import {
  evaluationInputSchema,
  firstZodError,
  ALLOWED_FEEDBACK_EXTENSIONS,
  MAX_EVALUATION_ATTACHMENTS,
  getAssignmentMaxUploadBytes,
  getAssignmentMaxUploadMb,
  EXTENSION_LABELS,
} from "@/lib/validation";

export const runtime = "nodejs";

/** ارزیابی دستی پاسخ هنرجو — فقط مدرسِ دوره یا ادمین */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای ثبت ارزیابی باید وارد حساب خود شوید.", 401);
  if (user.role !== "ADMIN" && user.role !== "TEACHER") {
    return jsonError("فقط مدرس یا مدیر می‌تواند ارزیابی ثبت کند.", 403);
  }
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  const { id } = await params;
  const submissionId = Number(id);
  if (!Number.isInteger(submissionId) || submissionId <= 0) {
    return jsonError("شناسه پاسخ نامعتبر است.", 400);
  }

  const submission = await db.submission.findUnique({
    where: { id: submissionId },
    include: {
      assignment: {
        select: {
          id: true,
          title: true,
          courseId: true,
          groupId: true,
          maxScore: true,
          isArchived: true,
        },
      },
      student: { select: { fullName: true } },
    },
  });
  if (!submission) return jsonError("پاسخ موردنظر پیدا نشد.", 404);
  if (!(await canManageCourse(user, submission.assignment.courseId, submission.assignment.groupId))) {
    return jsonError("شما اجازه ارزیابی این پاسخ را ندارید.", 403);
  }
  if (submission.assignment.isArchived) {
    return jsonError("این تکلیف آرشیو شده است و ارزیابی مجاز نیست.", 400);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const parsed = evaluationInputSchema.safeParse({
    score: Number(form.get("score")),
    feedback: String(form.get("feedback") ?? "").trim(),
    decision: String(form.get("decision") ?? "").trim(),
    reason: String(form.get("reason") ?? "").trim(),
  });
  if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);

  if (parsed.data.score > submission.assignment.maxScore) {
    return jsonError(
      `امتیاز نمی‌تواند بیشتر از سقف تکلیف (${submission.assignment.maxScore}) باشد.`,
      400
    );
  }

  const files = form
    .getAll("files")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_EVALUATION_ATTACHMENTS) {
    return jsonError(`حداکثر ${MAX_EVALUATION_ATTACHMENTS} فایل بازخورد مجاز است.`, 400);
  }

  const maxBytes = getAssignmentMaxUploadBytes();
  const storage = getStorage();
  const written: string[] = [];
  const prepared: Array<{
    originalName: string;
    storedName: string;
    filePath: string;
    mimeType: string;
    fileSize: number;
  }> = [];

  try {
    for (const file of files) {
      const check = validateUpload(file, ALLOWED_FEEDBACK_EXTENSIONS);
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
      const key = buildFeedbackKey(submissionId, check.file.ext);
      await storage.put(key, buffer);
      written.push(key);
      prepared.push({
        originalName: check.file.originalName,
        storedName: key.split("/").pop() ?? key,
        filePath: key,
        mimeType: check.file.mimeType,
        fileSize: buffer.length,
      });
    }

    const result = await applyEvaluation({
      submissionId,
      score: parsed.data.score,
      feedback: parsed.data.feedback ?? "",
      decision: parsed.data.decision,
      reason: parsed.data.reason ?? "",
      evaluator: { id: user.id, fullName: user.fullName },
      attachments: prepared,
    });

    if (!result.ok) {
      await Promise.allSettled(written.map((key) => storage.delete(key)));
      return jsonError(result.error, result.status);
    }

    await afterEvaluationEffects({
      studentId: result.studentId,
      courseId: result.courseId,
      monthKey: result.monthKey,
    });

    await writeAudit({
      actor: user,
      action: parsed.data.decision === "APPROVED" ? "EVALUATION_RECORDED" : "REVISION_REQUESTED",
      entityType: "Submission",
      entityId: submissionId,
      details: {
        assignment: submission.assignment.title,
        student: submission.student.fullName,
        score: parsed.data.score,
        maxScore: submission.assignment.maxScore,
        decision: parsed.data.decision,
        reason: parsed.data.reason ?? "",
      },
    });

    revalidatePath(`/teacher/assignments/${submission.assignment.id}`);
    revalidatePath(
      `/teacher/assignments/${submission.assignment.id}/submissions/${submissionId}`
    );
    revalidatePath(`/admin/assignments/${submission.assignment.id}`);
    revalidatePath("/teacher/assignments");
    revalidatePath("/admin/assignments");
    revalidatePath("/dashboard/assignments");
    revalidatePath(`/dashboard/assignments/${submission.assignment.id}`);
    revalidatePath("/dashboard/progress");
    revalidatePath("/dashboard/badges");

    return Response.json({ ok: true, evaluationId: result.evaluationId });
  } catch (error) {
    console.error("[evaluation:create]", error instanceof Error ? error.message : error);
    await Promise.allSettled(written.map((key) => storage.delete(key)));
    return jsonError("ثبت ارزیابی ناموفق بود. لطفاً دوباره تلاش کنید.", 500);
  }
}
