import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";
import { getStorage, buildCompetitionSubmissionKey } from "@/lib/storage";
import { validateUpload, sniffMatchesExtension, inspectZip, isProbablyText } from "@/lib/files";
import { notifyMany, NOTIFICATION_TYPES } from "@/lib/notifications";
import {
  competitionAllowedExtensions,
  isSubmissionOpen,
  studentCompetitionWhere,
  submissionLockReason,
  writeCompetitionAudit,
} from "@/lib/competitions";
import {
  competitionSubmissionNoteSchema,
  firstZodError,
  isSourceExtension,
  getFileExtension,
  MAX_COMPETITION_SUBMISSION_FILES,
  COMPETITION_EXTENSION_LABELS,
} from "@/lib/validation";

export const runtime = "nodejs";

/** محدودیت ارسال فایل در حافظه پردازش (اجرای تک‌نمونه محلی) */
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 6;
const globalForRate = globalThis as unknown as {
  inovaCompetitionSubmits?: Map<number, number[]>;
};
const submitLog = globalForRate.inovaCompetitionSubmits ?? new Map<number, number[]>();
globalForRate.inovaCompetitionSubmits = submitLog;

function rateLimited(userId: number): boolean {
  const now = Date.now();
  const recent = (submitLog.get(userId) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  submitLog.set(userId, recent);
  return recent.length >= RATE_MAX;
}

function recordSubmit(userId: number): void {
  const now = Date.now();
  const recent = submitLog.get(userId) ?? [];
  recent.push(now);
  submitLog.set(userId, recent);
}

/**
 * ارسال یا جایگزینی پاسخ مسابقه.
 * هر ارسال یک نسخه مستقل است؛ نسخه‌های قبلی حفظ می‌شوند.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای ارسال پاسخ باید وارد حساب خود شوید.", 401);
  if (user.role !== "STUDENT") {
    return jsonError("فقط هنرجویان می‌توانند پاسخ ارسال کنند.", 403);
  }
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  const { id } = await params;
  const competitionId = Number(id);
  if (!Number.isInteger(competitionId) || competitionId <= 0) {
    return jsonError("شناسه مسابقه نامعتبر است.", 400);
  }

  if (rateLimited(user.id)) {
    return jsonError("تعداد ارسال‌ها بیش از حد مجاز است؛ چند دقیقه بعد دوباره تلاش کنید.", 429);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const competition = await db.competition.findFirst({
    where: { id: competitionId, ...studentCompetitionWhere(user.id) },
    select: {
      id: true,
      title: true,
      startsAt: true,
      endsAt: true,
      status: true,
      isActive: true,
      isArchived: true,
      endedAt: true,
      maxFileSizeMb: true,
      allowedExtensions: true,
      organizerId: true,
    },
  });
  if (!competition) return jsonError("مسابقه موردنظر پیدا نشد.", 404);

  const now = new Date();
  if (!isSubmissionOpen(competition, now)) {
    return jsonError(
      submissionLockReason(competition, now) ?? "ارسال پاسخ در این زمان مجاز نیست.",
      403
    );
  }

  const files = form
    .getAll("files")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) {
    return jsonError("حداقل یک فایل برای پاسخ انتخاب کنید.", 400);
  }
  if (files.length > MAX_COMPETITION_SUBMISSION_FILES) {
    return jsonError(
      `حداکثر ${MAX_COMPETITION_SUBMISSION_FILES} فایل برای هر پاسخ مجاز است.`,
      400
    );
  }

  const noteParsed = competitionSubmissionNoteSchema.safeParse(
    String(form.get("note") ?? "")
  );
  if (!noteParsed.success) {
    return jsonError(firstZodError(noteParsed.error), 400);
  }

  const allowed = competitionAllowedExtensions(competition.allowedExtensions);
  const maxBytes = Math.min(
    competition.maxFileSizeMb,
    Number(process.env.COMPETITION_MAX_UPLOAD_MB ?? 50) || 50
  ) * 1024 * 1024;

  const prepared: Array<{
    ext: string;
    mimeType: string;
    originalName: string;
    data: Buffer;
  }> = [];

  for (const file of files) {
    const ext = getFileExtension(file.name ?? "");
    if (!allowed.includes(ext)) {
      return jsonError(
        `فرمت «${ext || "ناشناس"}» برای این مسابقه مجاز نیست. فرمت‌های مجاز: ${allowed.join("، ")}`,
        400
      );
    }
    const check = validateUpload(file, allowed);
    if (!check.ok) return jsonError(check.error, 400);
    if (file.size > maxBytes) {
      return jsonError(
        `حجم هر فایل حداکثر ${competition.maxFileSizeMb} مگابایت است؛ فایل «${check.file.originalName}» بزرگ‌تر است.`,
        400
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    if (isSourceExtension(check.file.ext)) {
      // فایل سورس: پسوند کافی نیست؛ محتوای متنی بررسی می‌شود
      if (!isProbablyText(buffer)) {
        return jsonError(
          `فایل «${check.file.originalName}» محتوای متنی معتبر (سورس‌کد) ندارد و پذیرفته نمی‌شود.`,
          400
        );
      }
    } else {
      if (!sniffMatchesExtension(buffer, check.file.ext)) {
        return jsonError(
          `محتوای فایل «${check.file.originalName}» با فرمت اعلام‌شده (${
            COMPETITION_EXTENSION_LABELS[check.file.ext] ?? check.file.ext
          }) هم‌خوانی ندارد.`,
          400
        );
      }
      if (check.file.ext === "zip") {
        const zip = inspectZip(buffer);
        if (!zip.ok) {
          return jsonError(
            `آرشیو «${check.file.originalName}» پذیرفته نشد: ${zip.error ?? "ساختار نامعتبر"}`,
            400
          );
        }
      }
    }

    prepared.push({ ...check.file, data: buffer });
  }

  const storage = getStorage();
  const written: string[] = [];

  try {
    const versionNo = await db.$transaction(async (tx) => {
      // بازبینی زمان سرور در لحظه ثبت نهایی (جلوگیری از دور زدن مهلت)
      const fresh = await tx.competition.findUnique({
        where: { id: competitionId },
        select: {
          startsAt: true,
          endsAt: true,
          status: true,
          isActive: true,
          isArchived: true,
          endedAt: true,
        },
      });
      const finalNow = new Date();
      if (!fresh || !isSubmissionOpen(fresh, finalNow)) {
        throw new SubmitClosedError(
          fresh ? submissionLockReason(fresh, finalNow) ?? "مهلت ارسال پایان یافته است." : "مسابقه پیدا نشد."
        );
      }

      const existing = await tx.competitionSubmission.findUnique({
        where: {
          competitionId_studentId: { competitionId, studentId: user.id },
        },
        include: {
          versions: { orderBy: { versionNo: "desc" }, take: 1, select: { versionNo: true } },
        },
      });

      const nextVersion = (existing?.versions[0]?.versionNo ?? 0) + 1;

      if (existing) {
        await tx.competitionSubmissionVersion.updateMany({
          where: { submissionId: existing.id, isFinal: true },
          data: { isFinal: false },
        });
        await tx.competitionSubmission.update({
          where: { id: existing.id },
          data: { status: "PENDING", lastSubmittedAt: finalNow },
        });
      } else {
        await tx.competitionSubmission.create({
          data: {
            competitionId,
            studentId: user.id,
            status: "PENDING",
            firstSubmittedAt: finalNow,
            lastSubmittedAt: finalNow,
          },
        });
      }

      const submission = await tx.competitionSubmission.findUniqueOrThrow({
        where: { competitionId_studentId: { competitionId, studentId: user.id } },
        select: { id: true },
      });

      const version = await tx.competitionSubmissionVersion.create({
        data: {
          submissionId: submission.id,
          versionNo: nextVersion,
          note: noteParsed.data,
          submittedAt: finalNow,
          isFinal: true,
        },
      });

      return { versionId: version.id, versionNo: nextVersion, submissionId: submission.id };
    });

    // فایل‌ها پس از تأیید زمان و نسخه ذخیره می‌شوند؛ در صورت خطا حذف می‌شوند
    const rows: Array<{
      versionId: number;
      originalName: string;
      storedName: string;
      filePath: string;
      mimeType: string;
      fileSize: number;
    }> = [];

    for (const item of prepared) {
      const key = buildCompetitionSubmissionKey(
        competitionId,
        user.id,
        versionNo.versionNo,
        item.ext
      );
      await storage.put(key, item.data);
      written.push(key);
      rows.push({
        versionId: versionNo.versionId,
        originalName: item.originalName,
        storedName: key.split("/").pop() ?? key,
        filePath: key,
        mimeType: item.mimeType,
        fileSize: item.data.length,
      });
    }

    await db.competitionSubmissionFile.createMany({ data: rows });

    const isReplacement = versionNo.versionNo > 1;
    const organizer = competition.organizerId
      ? [{ id: competition.organizerId }]
      : [];

    await notifyMany(
      organizer.map((o) => o.id),
      {
        type: isReplacement
          ? NOTIFICATION_TYPES.COMPETITION_SUBMISSION_REPLACED
          : NOTIFICATION_TYPES.COMPETITION_SUBMISSION_RECEIVED,
        title: `${isReplacement ? "جایگزینی پاسخ" : "پاسخ جدید"} — ${user.fullName}`,
        body: `مسابقه «${competition.title}» — نسخه ${versionNo.versionNo}`,
        href: `/teacher/competitions/${competitionId}`,
        dedupeBase: `notif:comp-sub:${versionNo.submissionId}:v${versionNo.versionNo}`,
      }
    );

    await writeCompetitionAudit({
      competitionId,
      actor: user,
      action: isReplacement ? "SUBMISSION_REPLACED" : "SUBMISSION_CREATED",
      details: `نسخه ${versionNo.versionNo} — ${rows.length} فایل`,
    });

    recordSubmit(user.id);

    revalidatePath("/dashboard/competitions");
    revalidatePath(`/dashboard/competitions/${competitionId}`);
    revalidatePath("/teacher/competitions");
    revalidatePath(`/teacher/competitions/${competitionId}`);
    revalidatePath("/admin/competitions");
    revalidatePath(`/admin/competitions/${competitionId}`);

    return Response.json(
      { ok: true, versionNo: versionNo.versionNo, submissionId: versionNo.submissionId },
      { status: 201 }
    );
  } catch (error) {
    await Promise.allSettled(written.map((key) => storage.delete(key)));

    if (error instanceof SubmitClosedError) {
      return jsonError(error.message, 403);
    }
    const code = (error as { code?: string }).code;
    if (code === "P2002") {
      return jsonError("درخواست تکراری است؛ لطفاً صفحه را بازخوانی و دوباره ارسال کنید.", 409);
    }
    console.error(
      "[competitions:submit]",
      error instanceof Error ? error.message : error
    );
    return jsonError("ثبت پاسخ ناموفق بود. لطفاً دوباره تلاش کنید.", 500);
  }
}

class SubmitClosedError extends Error {}
