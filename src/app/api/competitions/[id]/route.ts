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
  canManageCompetition,
  notifyCompetitionPublished,
  syncCompetitionScoresForCompetition,
  writeCompetitionAudit,
} from "@/lib/competitions";
import { notifyMany, NOTIFICATION_TYPES } from "@/lib/notifications";
import { competitionPhase } from "@/lib/competitions";
import { invalidateCompetitionLeaderboardCache } from "@/lib/competition-leaderboard";
import { endCompetitionManually } from "@/lib/competition-schedule";
import { formatTehranJalaliDateTime } from "@/lib/jalali";

export const runtime = "nodejs";

/** بارگذاری مسابقه با کنترل مجوز (ادمین یا برگزارکننده) */
async function loadManaged(competitionId: number) {
  const user = await requireUserApi();
  if (!user) return { error: jsonError("برای این عملیات باید وارد حساب شوید.", 401) };
  const competition = await db.competition.findUnique({
    where: { id: competitionId },
    include: { files: true },
  });
  if (!competition) return { error: jsonError("مسابقه پیدا نشد.", 404) };
  if (!canManageCompetition(user, competition)) {
    return { error: jsonError("شما به این مسابقه دسترسی ندارید.", 403) };
  }
  return { user, competition };
}

/**
 * ویرایش کامل مسابقه (multipart) —
 * تغییر زمان پس از شروع فقط برای ادمین مجاز است.
 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const competitionId = Number(id);
  if (!Number.isInteger(competitionId) || competitionId <= 0) {
    return jsonError("شناسه مسابقه نامعتبر است.", 400);
  }
  if (!isSameOrigin(request)) return jsonError("درخواست مجاز نیست.", 403);

  const loaded = await loadManaged(competitionId);
  if ("error" in loaded) return loaded.error;
  const { user, competition } = loaded;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const parsed = parseCompetitionForm(form);
  if (!parsed.ok) return jsonError(parsed.error, 400);
  const data = parsed.data;

  const phase = competitionPhase(competition);
  const scheduleChanged =
    competition.startsAt.getTime() !== data.startsAt.getTime() ||
    competition.endsAt.getTime() !== data.endsAt.getTime();
  if (scheduleChanged && phase !== "SCHEDULED" && phase !== "DRAFT" && user.role !== "ADMIN") {
    return jsonError("تغییر زمان مسابقه پس از شروع فقط توسط مدیر سامانه امکان‌پذیر است.", 403);
  }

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
      return jsonError("شما اجازه برگزاری مسابقه برای این گروه را ندارید.", 403);
    }
  }

  if (data.audienceType === "SELECTED") {
    const candidates = await db.user.findMany({
      where: { id: { in: data.studentIds }, role: "STUDENT" },
      select: { id: true },
    });
    if (candidates.length === 0) {
      return jsonError("حداقل یک هنرجوی معتبر انتخاب کنید.", 400);
    }
    if (user.role !== "ADMIN") {
      const groupIds = (
        await db.teacherCourse.findMany({
          where: { teacherId: user.id, groupId: { not: null } },
          select: { groupId: true },
        })
      ).map((r) => r.groupId!);
      const enrolled = await db.courseEnrollment.findMany({
        where: {
          groupId: { in: groupIds },
          studentId: { in: candidates.map((c) => c.id) },
        },
        select: { studentId: true },
      });
      const allowed = new Set(enrolled.map((e) => e.studentId));
      if (candidates.some((c) => !allowed.has(c.id))) {
        return jsonError("برخی هنرجویان انتخاب‌شده در محدوده مجاز شما نیستند.", 403);
      }
    }
  }

  const fileResult = await prepareCompetitionFiles(form);
  if (!fileResult.ok) return jsonError(fileResult.error, 400);

  const storage = getStorage();
  const written: string[] = [];

  try {
    // پایان (خودکار یا دستی) با ویرایش مسابقه بازنویسی نمی‌شود
    // وضعیت ذخیره‌شده بر پایه وضعیت مؤثر: لغو و پایان حفظ می‌شود و مسابقه
    // فعال‌شده پس از ویرایش زمان، به SCHEDULED برنمی‌گردد.
    const status = storedCompetitionStatus({
      isActive: data.isActive,
      cancelled: competition.status === "CANCELLED",
      endedAt: competition.endedAt,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
    });

    await db.$transaction(async (tx) => {
      await tx.competition.update({
        where: { id: competitionId },
        data: {
          title: data.title,
          description: data.description,
          rules: data.rules,
          audienceType: data.audienceType,
          courseId: data.audienceType === "COURSE" ? data.courseId : null,
          groupId: data.groupId,
          startsAt: data.startsAt,
          endsAt: data.endsAt,
          status,
          isActive: data.isActive,
          maxFileSizeMb: data.maxFileSizeMb,
          allowedExtensions: data.allowedExtensions.join(","),
          maxScore: data.maxScore,
          gamificationEnabled: data.gamificationEnabled,
          resultsAt: data.resultsAt,
          publishedAt:
            competition.publishedAt ?? (data.isActive ? new Date() : null),
        },
      });

      if (data.audienceType === "SELECTED") {
        await tx.competitionParticipant.deleteMany({
          where: { competitionId, studentId: { notIn: data.studentIds } },
        });
        const existing = await tx.competitionParticipant.findMany({
          where: { competitionId },
          select: { studentId: true },
        });
        const have = new Set(existing.map((e) => e.studentId));
        const missing = data.studentIds.filter((sid) => !have.has(sid));
        if (missing.length > 0) {
          await tx.competitionParticipant.createMany({
            data: missing.map((studentId) => ({ competitionId, studentId })),
          });
        }
      } else {
        await tx.competitionParticipant.deleteMany({ where: { competitionId } });
      }
    });

    // کاور جدید جایگزین کاور قبلی می‌شود (فایل قبلی حذف می‌شود)
    const newCover = fileResult.files.find((f) => f.kind === "COVER");
    if (newCover) {
      const oldCover = competition.files.find((f) => f.kind === "COVER");
      const stored = await storeCompetitionFiles(competitionId, [newCover], user.id);
      written.push(...stored.keys);
      if (stored.rows.length > 0) {
        await db.competitionFile.createMany({ data: stored.rows });
      }
      await db.competition.update({
        where: { id: competitionId },
        data: { coverKey: stored.coverKey },
      });
      if (oldCover) {
        await db.competitionFile.delete({ where: { id: oldCover.id } });
        await storage.delete(oldCover.filePath);
      }
    }

    const otherFiles = fileResult.files.filter((f) => f.kind !== "COVER");
    if (otherFiles.length > 0) {
      const stored = await storeCompetitionFiles(competitionId, otherFiles, user.id);
      written.push(...stored.keys);
      if (stored.rows.length > 0) {
        await db.competitionFile.createMany({ data: stored.rows });
      }
    }

    if (scheduleChanged) {
      const audience = await db.competition.findUnique({
        where: { id: competitionId },
        select: {
          id: true,
          title: true,
          startsAt: true,
          audienceType: true,
          courseId: true,
          groupId: true,
        },
      });
      if (audience) {
        const ids =
          audience.audienceType === "GLOBAL"
            ? (
                await db.user.findMany({
                  where: { role: "STUDENT", isActive: true },
                  select: { id: true },
                })
              ).map((r) => r.id)
            : audience.audienceType === "COURSE" && audience.courseId
              ? (
                  await db.courseEnrollment.findMany({
                    where: {
                      courseId: audience.courseId,
                      ...(audience.groupId ? { groupId: audience.groupId } : {}),
                      student: { isActive: true },
                    },
                    select: { studentId: true },
                  })
                ).map((r) => r.studentId)
              : (
                  await db.competitionParticipant.findMany({
                    where: { competitionId, student: { isActive: true } },
                    select: { studentId: true },
                  })
                ).map((r) => r.studentId);

        await notifyMany(ids, {
          type: NOTIFICATION_TYPES.COMPETITION_SCHEDULE_CHANGED,
          title: `زمان مسابقه «${audience.title}» تغییر کرد`,
          // زمان‌های جدید به وقت تهران؛ پایان همان پایان برنامه‌ریزی‌شده است
          body: `زمان جدید — شروع: ${formatTehranJalaliDateTime(
            data.startsAt
          )} — پایان برنامه‌ریزی‌شده: ${formatTehranJalaliDateTime(data.endsAt)}`,
          href: `/dashboard/competitions/${competitionId}`,
          // تغییر شروع یا پایان، اعلان تازه می‌سازد
          dedupeBase: `notif:comp-schedule:${competitionId}:${data.startsAt.getTime()}:${data.endsAt.getTime()}`,
        });
      }
    }

    if (data.isActive && !competition.isActive) {
      await notifyCompetitionPublished({
        id: competitionId,
        title: data.title,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
        audienceType: data.audienceType,
        courseId: data.courseId ?? null,
        groupId: data.groupId,
      });
    }

    // همگام‌سازی امتیاز گیمیفیکیشن در صورت تغییر اتصال یا سقف امتیاز
    if (
      competition.gamificationEnabled !== data.gamificationEnabled ||
      competition.maxScore !== data.maxScore
    ) {
      await syncCompetitionScoresForCompetition(competitionId, user);
    }

    await writeCompetitionAudit({
      competitionId,
      actor: user,
      action: "COMPETITION_UPDATED",
      details: `عنوان: ${data.title}${scheduleChanged ? " — تغییر زمان" : ""}${
        data.gamificationEnabled ? " — اتصال گیمیفیکیشن" : ""
      }`,
    });

    revalidatePath("/admin/competitions");
    revalidatePath(`/admin/competitions/${competitionId}`);
    revalidatePath("/teacher/competitions");
    revalidatePath(`/teacher/competitions/${competitionId}`);
    revalidatePath("/dashboard/competitions");
    revalidatePath(`/dashboard/competitions/${competitionId}`);

    return Response.json({ ok: true });
  } catch (error) {
    console.error(
      "[competitions:update]",
      error instanceof Error ? error.message : error
    );
    await Promise.allSettled(written.map((key) => storage.delete(key)));
    return jsonError("به‌روزرسانی مسابقه ناموفق بود.", 500);
  }
}

/**
 * عملیات مدیریتی سبک (JSON):
 *  - end (پایان دستی مسابقه)
 *  - cancel / reactivate
 *  - archive / unarchive
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const competitionId = Number(id);
  if (!Number.isInteger(competitionId) || competitionId <= 0) {
    return jsonError("شناسه مسابقه نامعتبر است.", 400);
  }
  if (!isSameOrigin(request)) return jsonError("درخواست مجاز نیست.", 403);

  const loaded = await loadManaged(competitionId);
  if ("error" in loaded) return loaded.error;
  const { user, competition } = loaded;

  let body: { action?: string; reason?: string };
  try {
    body = (await request.json()) as { action?: string; reason?: string };
  } catch {
    return jsonError("داده درخواست معتبر نیست.", 400);
  }

  const action = String(body.action ?? "");
  const reason = String(body.reason ?? "").trim().slice(0, 500);

  try {
    if (action === "end") {
      // پایان دستی: کنترل دسترسی، جلوگیری از پایان دوباره و ثبت سابقه همه سمت سرور
      const outcome = await endCompetitionManually({
        competitionId,
        actor: user,
        reason,
        knownCompetition: competition,
      });
      if (!outcome.ok) {
        return jsonError(outcome.error ?? "پایان مسابقه انجام نشد.", outcome.status);
      }
    } else if (action === "cancel") {
      if (competition.isArchived) {
        return jsonError("مسابقه آرشیو شده است و قابل لغو نیست.", 400);
      }
      await db.competition.update({
        where: { id: competitionId },
        data: { status: "CANCELLED", cancelReason: reason },
      });
      const ids = await db.competitionParticipant.findMany({
        where: { competitionId },
        select: { studentId: true },
      });
      const audience =
        competition.audienceType === "GLOBAL"
          ? (
              await db.user.findMany({
                where: { role: "STUDENT", isActive: true },
                select: { id: true },
              })
            ).map((r) => r.id)
          : competition.audienceType === "COURSE" && competition.courseId
            ? (
                await db.courseEnrollment.findMany({
                  where: {
                    courseId: competition.courseId,
                    ...(competition.groupId ? { groupId: competition.groupId } : {}),
                    student: { isActive: true },
                  },
                  select: { studentId: true },
                })
              ).map((r) => r.studentId)
            : ids.map((r) => r.studentId);

      await notifyMany(audience, {
        type: NOTIFICATION_TYPES.COMPETITION_CANCELLED,
        title: `مسابقه «${competition.title}» لغو شد`,
        body: reason || "این مسابقه توسط برگزارکننده لغو شد.",
        href: `/dashboard/competitions/${competitionId}`,
        dedupeBase: `notif:comp-cancel:${competitionId}`,
      });
      await writeCompetitionAudit({
        competitionId,
        actor: user,
        action: "COMPETITION_CANCELLED",
        details: reason,
      });
    } else if (action === "reactivate") {
      await db.competition.update({
        where: { id: competitionId },
        data: {
          status: storedCompetitionStatus({
            isActive: competition.isActive,
            endedAt: competition.endedAt,
            startsAt: competition.startsAt,
            endsAt: competition.endsAt,
          }),
          cancelReason: "",
        },
      });
      await writeCompetitionAudit({
        competitionId,
        actor: user,
        action: "COMPETITION_REACTIVATED",
        details: reason,
      });
    } else if (action === "archive") {
      await db.competition.update({
        where: { id: competitionId },
        data: {
          isArchived: true,
          archivedAt: new Date(),
          archivedById: user.id,
        },
      });
      await writeCompetitionAudit({
        competitionId,
        actor: user,
        action: "COMPETITION_ARCHIVED",
        details: reason,
      });
    } else if (action === "unarchive") {
      await db.competition.update({
        where: { id: competitionId },
        data: { isArchived: false, archivedAt: null, archivedById: null },
      });
      await writeCompetitionAudit({
        competitionId,
        actor: user,
        action: "COMPETITION_UNARCHIVED",
        details: reason,
      });
    } else {
      return jsonError("عملیات درخواستی نامعتبر است.", 400);
    }

    // آپدیت ۱۳ — وضعیت/آرشیو مسابقه تغییر کرد؛ snapshot لیدربورد فوراً باطل می‌شود
    invalidateCompetitionLeaderboardCache();

    revalidatePath("/admin/competitions");
    revalidatePath(`/admin/competitions/${competitionId}`);
    revalidatePath("/teacher/competitions");
    revalidatePath(`/teacher/competitions/${competitionId}`);
    revalidatePath("/dashboard/competitions");
    revalidatePath(`/dashboard/competitions/${competitionId}`);

    return Response.json({ ok: true });
  } catch (error) {
    console.error(
      "[competitions:status]",
      error instanceof Error ? error.message : error
    );
    return jsonError("تغییر وضعیت مسابقه ناموفق بود.", 500);
  }
}
