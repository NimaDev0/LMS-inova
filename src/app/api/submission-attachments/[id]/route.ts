import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { canManageCourse } from "@/lib/assignments";
import { serveStoredFile } from "@/lib/file-response";

export const runtime = "nodejs";

/**
 * دانلود فایل پاسخ هنرجو
 * دسترسی: صاحب پاسخ، مدرسِ دوره (فقط دوره‌های مجاز) یا ادمین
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

  const attachment = await db.submissionAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      version: {
        include: {
          submission: {
            select: {
              studentId: true,
              assignment: { select: { courseId: true, groupId: true } },
            },
          },
        },
      },
    },
  });
  if (!attachment) return jsonError("فایل موردنظر پیدا نشد.", 404);

  const submission = attachment.version.submission;
  if (user.role === "STUDENT") {
    if (submission.studentId !== user.id) {
      return jsonError("شما به این فایل دسترسی ندارید.", 403);
    }
  } else if (user.role === "TEACHER") {
    if (!(await canManageCourse(user, submission.assignment.courseId, submission.assignment.groupId))) {
      return jsonError("شما به این فایل دسترسی ندارید.", 403);
    }
  } else if (user.role !== "ADMIN") {
    return jsonError("دسترسی غیرمجاز است.", 403);
  }

  return serveStoredFile(
    request,
    {
      filePath: attachment.filePath,
      originalName: attachment.originalName,
      mimeType: attachment.mimeType,
    },
    `submission-${attachment.id}`
  );
}
