import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { canManageCourse } from "@/lib/assignments";
import { serveStoredFile } from "@/lib/file-response";

export const runtime = "nodejs";

/**
 * دانلود فایل راهنمای تکلیف
 * دسترسی: ادمین، مدرس دوره، یا هنرجوی مجاز به همان تکلیف (منتشرشده و مخاطب)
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

  const attachment = await db.assignmentAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      assignment: {
        select: {
          id: true,
          courseId: true,
          groupId: true,
          isActive: true,
          isArchived: true,
          publishedAt: true,
          audienceAll: true,
        },
      },
    },
  });
  if (!attachment) return jsonError("فایل موردنظر پیدا نشد.", 404);

  if (user.role === "STUDENT") {
    const assignment = attachment.assignment;
    if (!assignment.isActive || assignment.isArchived) {
      return jsonError("این تکلیف در دسترس نیست.", 403);
    }
    if (assignment.publishedAt.getTime() > Date.now()) {
      return jsonError("این تکلیف هنوز منتشر نشده است.", 403);
    }
    const enrolled = await db.courseEnrollment.findUnique({
      where: {
        studentId_courseId: { studentId: user.id, courseId: assignment.courseId },
      },
      select: { id: true },
    });
    if (!enrolled) return jsonError("شما به این فایل دسترسی ندارید.", 403);
    if (!assignment.audienceAll) {
      const recipient = await db.assignmentRecipient.findUnique({
        where: {
          assignmentId_studentId: { assignmentId: assignment.id, studentId: user.id },
        },
        select: { id: true },
      });
      if (!recipient) return jsonError("شما به این فایل دسترسی ندارید.", 403);
    }
  } else if (user.role === "TEACHER") {
    if (!(await canManageCourse(user, attachment.assignment.courseId, attachment.assignment.groupId))) {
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
    `assignment-${attachment.id}`
  );
}
