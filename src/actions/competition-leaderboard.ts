"use server";

/**
 * آپدیت ۰۹ — عملیات مدیریتی لیدربورد و تاریخچه مسابقات (فقط ADMIN)
 *
 * قواعد:
 *  - حذف نتایج انتخابی فقط رکوردهای نتایج مسابقه را حذف می‌کند؛ حساب هنرجو،
 *    دوره، تکلیف، حضور و غیاب و سایر سوابق آموزشی دست‌نخورده می‌مانند.
 *  - پس از هر حذف، امتیاز گیمیفیکیشن، نشان‌ها و جدول‌های ماهانه از داده‌های
 *    باقی‌مانده دوباره محاسبه می‌شوند (لیدربورد همیشه زنده محاسبه می‌شود).
 *  - هر عملیات در Audit Log عمومی و تاریخچه مسابقه ثبت می‌شود.
 */
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/guards";
import { writeAudit } from "@/lib/audit";
import { awardEligibleBadges, rebuildMonthlyLeaderboards } from "@/lib/gamification";
import { writeCompetitionAudit } from "@/lib/competitions";
import { invalidateCompetitionLeaderboardCache } from "@/lib/competition-leaderboard";
import { getStorage } from "@/lib/storage";
import { monthKeyOf } from "@/lib/validation";

export interface LeaderboardActionState {
  ok?: boolean;
  error?: string;
  message?: string;
}

const CONFIRM_WORD = "حذف";

function parseIdList(value: string): number[] {
  return Array.from(
    new Set(
      value
        .split(/[,\s]+/)
        .map((part) => Number(part))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  );
}

function refreshLeaderboardViews(competitionIds: number[]): void {
  revalidatePath("/admin/competitions/leaderboard");
  revalidatePath("/admin/competitions");
  revalidatePath("/dashboard/competitions/leaderboard");
  revalidatePath("/dashboard/competitions");
  revalidatePath("/dashboard/progress");
  revalidatePath("/dashboard/badges");
  revalidatePath("/admin/gamification");
  for (const id of competitionIds) {
    revalidatePath(`/admin/competitions/${id}`);
    revalidatePath(`/dashboard/competitions/${id}`);
  }
}

/** حذف نتایج انتخابی یک یا چند مسابقه با محاسبه مجدد امتیازها */
export async function deleteCompetitionResultsAction(
  _prev: LeaderboardActionState | null,
  formData: FormData
): Promise<LeaderboardActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "این عملیات فقط برای مدیر سامانه مجاز است." };

  const confirm = String(formData.get("confirm") ?? "").trim();
  if (confirm !== CONFIRM_WORD) {
    return { error: `برای تأیید حذف، عبارت «${CONFIRM_WORD}» را وارد کنید.` };
  }

  const judgmentIds = parseIdList(String(formData.get("judgmentIds") ?? ""));
  if (judgmentIds.length === 0) {
    return { error: "هیچ نتیجه‌ای برای حذف انتخاب نشده است." };
  }

  const rows = await db.competitionJudgment.findMany({
    where: { id: { in: judgmentIds }, isCurrent: true },
    select: {
      id: true,
      competitionId: true,
      studentId: true,
      submissionId: true,
      score: true,
      version: { select: { submittedAt: true } },
    },
  });

  if (rows.length === 0) {
    return { error: "نتیجه جاری برای حذف پیدا نشد (ممکن است قبلاً حذف شده باشد)." };
  }

  const studentIds = Array.from(new Set(rows.map((row) => row.studentId)));
  const competitionIds = Array.from(new Set(rows.map((row) => row.competitionId)));
  const monthKeys = Array.from(
    new Set(rows.map((row) => monthKeyOf(row.version.submittedAt)))
  );
  const totalScore = rows.reduce((sum, row) => sum + row.score, 0);
  const submissionIds = Array.from(new Set(rows.map((row) => row.submissionId)));

  try {
    await db.$transaction(async (tx) => {
      await tx.competitionScore.deleteMany({
        where: { judgmentId: { in: rows.map((row) => row.id) } },
      });
      await tx.competitionJudgment.deleteMany({
        where: { id: { in: rows.map((row) => row.id) } },
      });
      for (const submissionId of submissionIds) {
        const remaining = await tx.competitionJudgment.count({
          where: { submissionId, isCurrent: true },
        });
        if (remaining === 0) {
          await tx.competitionSubmission.update({
            where: { id: submissionId },
            data: { status: "PENDING" },
          });
        }
      }
    });
  } catch (error) {
    console.error(
      "[leaderboard:delete-results]",
      error instanceof Error ? error.message : error
    );
    return { error: "حذف نتایج ناموفق بود؛ هیچ تغییری ثبت نشد." };
  }

  // آپدیت ۱۳ — نتایج حذف شد؛ snapshot لیدربورد فوراً باطل می‌شود
  invalidateCompetitionLeaderboardCache();

  // محاسبه مجدد امتیاز گیمیفیکیشن و جدول‌های ماهانه بر پایه داده باقی‌مانده
  try {
    for (const studentId of studentIds) await awardEligibleBadges(studentId);
    for (const monthKey of monthKeys) await rebuildMonthlyLeaderboards(monthKey);
  } catch (error) {
    console.error(
      "[leaderboard:recompute]",
      error instanceof Error ? error.message : error
    );
  }

  await writeAudit({
    actor: admin,
    action: "COMPETITION_RESULTS_DELETED",
    entityType: "Competition",
    entityId: competitionIds[0] ?? null,
    details: {
      judgments: rows.map((row) => row.id),
      competitions: competitionIds,
      students: studentIds,
      totalScore,
    },
  });
  for (const competitionId of competitionIds) {
    await writeCompetitionAudit({
      competitionId,
      actor: admin,
      action: "RESULTS_DELETED",
      details: `حذف ${rows.filter((row) => row.competitionId === competitionId).length} نتیجه — ${
        rows.filter((row) => row.competitionId === competitionId).length
      } رکورد با مجموع امتیاز ${totalScore}`,
    });
  }

  refreshLeaderboardViews(competitionIds);

  return {
    ok: true,
    message: `${rows.length} نتیجه حذف شد و رتبه‌بندی از داده‌های باقی‌مانده دوباره محاسبه شد.`,
  };
}

/** حذف دائمی تاریخچه یک مسابقه (پاسخ‌ها، نسخه‌ها، فایل‌ها، داوری‌ها و امتیازها) */
export async function deleteCompetitionHistoryAction(
  _prev: LeaderboardActionState | null,
  formData: FormData
): Promise<LeaderboardActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "این عملیات فقط برای مدیر سامانه مجاز است." };

  const competitionId = Number(formData.get("competitionId"));
  if (!Number.isInteger(competitionId) || competitionId <= 0) {
    return { error: "مسابقه انتخاب‌شده معتبر نیست." };
  }

  const confirm = String(formData.get("confirm") ?? "").trim();
  if (confirm !== CONFIRM_WORD) {
    return { error: `برای تأیید حذف دائمی، عبارت «${CONFIRM_WORD}» را وارد کنید.` };
  }

  const competition = await db.competition.findUnique({
    where: { id: competitionId },
    select: { id: true, title: true },
  });
  if (!competition) return { error: "مسابقه پیدا نشد." };

  const submissions = await db.competitionSubmission.findMany({
    where: { competitionId },
    select: {
      studentId: true,
      versions: {
        select: {
          submittedAt: true,
          files: { select: { filePath: true } },
        },
      },
    },
  });
  const scores = await db.competitionScore.findMany({
    where: { competitionId },
    select: { studentId: true, monthKey: true },
  });

  const studentIds = Array.from(
    new Set([...submissions.map((row) => row.studentId), ...scores.map((row) => row.studentId)])
  );
  const monthKeys = Array.from(
    new Set([
      ...submissions.flatMap((row) => row.versions.map((v) => monthKeyOf(v.submittedAt))),
      ...scores.map((row) => row.monthKey),
    ])
  );
  const fileKeys = submissions.flatMap((row) =>
    row.versions.flatMap((version) => version.files.map((file) => file.filePath))
  );

  try {
    // حذف تراکنشی سوابق مسابقه؛ کاسکید نسخه‌ها و فایل‌ها را پاک می‌کند
    await db.$transaction(async (tx) => {
      await tx.competitionScore.deleteMany({ where: { competitionId } });
      await tx.competitionJudgment.deleteMany({ where: { competitionId } });
      await tx.competitionSubmission.deleteMany({ where: { competitionId } });
    });
  } catch (error) {
    console.error(
      "[leaderboard:purge]",
      error instanceof Error ? error.message : error
    );
    return { error: "حذف تاریخچه ناموفق بود؛ هیچ تغییری ثبت نشد." };
  }

  // آپدیت ۱۳ — تاریخچه حذف شد؛ snapshot لیدربورد فوراً باطل می‌شود
  invalidateCompetitionLeaderboardCache();

  // حذف فایل‌های پاسخ از فضای ذخیره‌سازی (به‌صورت بهترین‌تلاش)
  const storage = getStorage();
  for (const key of fileKeys) {
    try {
      await storage.delete(key);
    } catch {
      // فایل از قبل حذف شده یا دسترسی ندارد؛ رکورد دیتابیس پاک شده است
    }
  }

  try {
    for (const studentId of studentIds) await awardEligibleBadges(studentId);
    for (const monthKey of monthKeys) await rebuildMonthlyLeaderboards(monthKey);
  } catch (error) {
    console.error(
      "[leaderboard:recompute]",
      error instanceof Error ? error.message : error
    );
  }

  await writeAudit({
    actor: admin,
    action: "COMPETITION_HISTORY_PURGED",
    entityType: "Competition",
    entityId: competitionId,
    details: {
      title: competition.title,
      submissions: submissions.length,
      files: fileKeys.length,
      students: studentIds,
    },
  });
  await writeCompetitionAudit({
    competitionId,
    actor: admin,
    action: "HISTORY_PURGED",
    details: `حذف دائمی تاریخچه: ${submissions.length} پاسخ، ${fileKeys.length} فایل — حساب هنرجویان و سایر سوابق آموزشی حذف نشد`,
  });

  refreshLeaderboardViews([competitionId]);

  return {
    ok: true,
    message: `تاریخچه مسابقه «${competition.title}» حذف شد و امتیازها دوباره محاسبه شدند.`,
  };
}
