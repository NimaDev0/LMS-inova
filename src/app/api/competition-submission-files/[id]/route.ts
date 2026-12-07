import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { serveStoredFile } from "@/lib/file-response";
import { canManageCompetition } from "@/lib/competitions";

export const runtime = "nodejs";

/**
 * دانلود فایل پاسخ مسابقه.
 * دسترسی: صاحب پاسخ، برگزارکننده همان مسابقه یا ادمین.
 * هنرجوی دیگر هرگز به این فایل دسترسی ندارد.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای دریافت فایل باید وارد حساب خود شوید.", 401);

  const { id } = await params;
  const fileId = Number(id);
  if (!Number.isInteger(fileId) || fileId <= 0) {
    return jsonError("شناسه فایل نامعتبر است.", 400);
  }

  const file = await db.competitionSubmissionFile.findUnique({
    where: { id: fileId },
    include: {
      version: {
        include: {
          submission: {
            select: {
              studentId: true,
              competitionId: true,
              competition: {
                select: {
                  id: true,
                  organizerId: true,
                  createdById: true,
                  audienceType: true,
                  courseId: true,
                },
              },
            },
          },
        },
      },
    },
  });
  if (!file) return jsonError("فایل موردنظر پیدا نشد.", 404);

  const submission = file.version.submission;

  if (user.role === "STUDENT") {
    if (submission.studentId !== user.id) {
      return jsonError("شما به این فایل دسترسی ندارید.", 403);
    }
  } else if (user.role === "TEACHER") {
    if (!canManageCompetition(user, submission.competition)) {
      return jsonError("شما به این فایل دسترسی ندارید.", 403);
    }
  } else if (user.role !== "ADMIN") {
    return jsonError("دسترسی غیرمجاز است.", 403);
  }

  return serveStoredFile(
    request,
    {
      filePath: file.filePath,
      originalName: file.originalName,
      mimeType: file.mimeType,
    },
    `competition-submission-${file.id}`
  );
}
