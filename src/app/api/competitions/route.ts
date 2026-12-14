import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";
import { canManageCourse } from "@/lib/assignments";
import {
  parseCompetitionForm,
  prepareCompetitionFiles,
  storeCompetitionFiles,
} from "@/lib/competition-form-server";
import { getStorage } from "@/lib/storage";
import { storedCompetitionStatus } from "@/lib/competition-time";
import {
  notifyCompetitionPublished,
  writeCompetitionAudit,
} from "@/lib/competitions";

export const runtime = "nodejs";

/**
 * ایجاد مسابقه جدید (ادمین یا مدرس).
 * multipart/form-data + فایل‌های کاور/صورت‌مسئله/راهنما
 */
export async function POST(request: Request) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای ایجاد مسابقه باید وارد حساب خود شوید.", 401);
  if (user.role !== "ADMIN" && user.role !== "TEACHER") {
    return jsonError("فقط مدیر یا مدرس می‌تواند مسابقه ایجاد کند.", 403);
  }
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const parsed = parseCompetitionForm(form);
  if (!parsed.ok) return jsonError(parsed.error, 400);
  const data = parsed.data;

  // ---------- کنترل دسترسی برگزارکننده (دوره + گروه) ----------
  if (data.audienceType === "COURSE") {
    if (!data.courseId || !data.groupId) {
      return jsonError("گروه مسابقه را انتخاب کنید.", 400);
    }
    const group = await db.courseGroup.findFirst({
      where: { id: data.groupId, courseId: data.courseId },
      select: { id: true },
    });
    if (!group) return jsonError("گروه انتخاب‌شده برای این دوره معتبر نیست.", 400);
    if (!(await canManageCourse(user, data.courseId, data.groupId))) {
      return jsonError("شما اجازه ایجاد مسابقه برای این گروه را ندارید.", 403);
    }
  }

  // مخاطبان انتخابی باید واقعی و در محدوده مجاز باشند
  let recipientIds: number[] = [];
  if (data.audienceType === "SELECTED") {
    const candidates = await db.user.findMany({
      where: { id: { in: data.studentIds }, role: "STUDENT" },
      select: { id: true },
    });
    const candidateIds = candidates.map((c) => c.id);

    if (user.role === "ADMIN") {
      recipientIds = candidateIds;
    } else {
      const groupIds = (
        await db.teacherCourse.findMany({
          where: { teacherId: user.id, groupId: { not: null } },
          select: { groupId: true },
        })
      ).map((r) => r.groupId!);

      if (groupIds.length === 0) {
        return jsonError(
          "برای انتخاب هنرجو، ابتدا باید گروهی به شما اختصاص یافته باشد.",
          403
        );
      }
      const enrolled = await db.courseEnrollment.findMany({
        where: { groupId: { in: groupIds }, studentId: { in: candidateIds } },
        select: { studentId: true },
      });
      recipientIds = Array.from(new Set(enrolled.map((e) => e.studentId)));
      if (recipientIds.length !== candidateIds.length) {
        return jsonError("برخی هنرجویان انتخاب‌شده در محدوده مجاز شما نیستند.", 403);
      }
    }

    if (recipientIds.length === 0) {
      return jsonError("هیچ هنرجوی معتبری برای این مسابقه انتخاب نشده است.", 400);
    }
  }

  const fileResult = await prepareCompetitionFiles(form);
  if (!fileResult.ok) return jsonError(fileResult.error, 400);

  const storage = getStorage();
  const written: string[] = [];

  try {
    // وضعیت ذخیره‌شده با وضعیت مؤثر هم‌گام است: مسابقه‌ای که همین حالا داخل بازه
    // برگزاری‌اش است از همان لحظه ACTIVE ثبت می‌شود و پیش از شروع SCHEDULED می‌ماند.
    const status = storedCompetitionStatus({
      isActive: data.isActive,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
    });

    const competition = await db.$transaction(async (tx) => {
      const created = await tx.competition.create({
        data: {
          title: data.title,
          description: data.description,
          rules: data.rules,
          organizerId: user.id,
          organizerName: user.fullName,
          organizerRole: user.role,
          audienceType: data.audienceType,
          courseId: data.audienceType === "COURSE" ? data.courseId : null,
          groupId: data.groupId,
          startsAt: data.startsAt,
          endsAt: data.endsAt,
          status,
          isActive: data.isActive,
          publishedAt: data.isActive ? new Date() : null,
          maxFileSizeMb: data.maxFileSizeMb,
          allowedExtensions: data.allowedExtensions.join(","),
          maxScore: data.maxScore,
          gamificationEnabled: data.gamificationEnabled,
          resultsAt: data.resultsAt,
          createdById: user.id,
        },
      });

      if (data.audienceType === "SELECTED") {
        await tx.competitionParticipant.createMany({
          data: recipientIds.map((studentId) => ({
            competitionId: created.id,
            studentId,
          })),
        });
      }

      return created;
    });

    const stored = await storeCompetitionFiles(
      competition.id,
      fileResult.files,
      user.id
    );
    written.push(...stored.keys);

    if (stored.rows.length > 0) {
      await db.competitionFile.createMany({ data: stored.rows });
    }
    if (stored.coverKey) {
      await db.competition.update({
        where: { id: competition.id },
        data: { coverKey: stored.coverKey },
      });
    }

    if (data.isActive) {
      await notifyCompetitionPublished({
        id: competition.id,
        title: competition.title,
        startsAt: competition.startsAt,
        endsAt: competition.endsAt,
        audienceType: competition.audienceType,
        courseId: competition.courseId,
        groupId: competition.groupId,
      });
    }

    await writeCompetitionAudit({
      competitionId: competition.id,
      actor: user,
      action: data.isActive ? "COMPETITION_CREATED" : "COMPETITION_DRAFT_CREATED",
      details: `عنوان: ${data.title} — مخاطب: ${data.audienceType}`,
    });

    revalidatePath("/admin/competitions");
    revalidatePath("/teacher/competitions");
    revalidatePath("/dashboard/competitions");

    return Response.json({ ok: true, id: competition.id }, { status: 201 });
  } catch (error) {
    console.error(
      "[competitions:create]",
      error instanceof Error ? error.message : error
    );
    await Promise.allSettled(written.map((key) => storage.delete(key)));
    return jsonError("ثبت مسابقه ناموفق بود. لطفاً دوباره تلاش کنید.", 500);
  }
}
