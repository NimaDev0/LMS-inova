import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { serveStoredFile } from "@/lib/file-response";
import { canManageCompetition, studentCompetitionWhere } from "@/lib/competitions";

export const runtime = "nodejs";

/**
 * دانلود/نمایش کاور، صورت‌مسئله و فایل‌های راهنمای مسابقه.
 * دسترسی: ادمین، برگزارکننده، یا هنرجوی مجاز همان مسابقه — هیچ فایلی عمومی نیست.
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

  const file = await db.competitionFile.findUnique({
    where: { id: fileId },
    include: {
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
  });
  if (!file) return jsonError("فایل موردنظر پیدا نشد.", 404);

  const competition = file.competition;

  if (user.role === "ADMIN") {
    // مجاز
  } else if (user.role === "TEACHER") {
    if (!canManageCompetition(user, competition)) {
      return jsonError("شما به این فایل دسترسی ندارید.", 403);
    }
  } else if (user.role === "STUDENT") {
    const allowed = await db.competition.findFirst({
      where: { id: competition.id, ...studentCompetitionWhere(user.id) },
      select: { id: true },
    });
    if (!allowed) return jsonError("شما به این فایل دسترسی ندارید.", 403);
  } else {
    return jsonError("دسترسی غیرمجاز است.", 403);
  }

  return serveStoredFile(
    request,
    {
      filePath: file.filePath,
      originalName: file.originalName,
      mimeType: file.mimeType,
    },
    `competition-${file.competitionId}-${file.kind.toLowerCase()}`
  );
}
