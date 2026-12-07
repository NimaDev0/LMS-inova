"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/guards";
import {
  badgeInputSchema,
  rankInputSchema,
  firstZodError,
  fdString,
  fdBool,
} from "@/lib/validation";
import { writeAudit } from "@/lib/audit";
import { awardEligibleBadges, ensureGamificationDefaults, SETTINGS_PASS_PERCENT } from "@/lib/gamification";
import {
  deleteBadgeIconIfUnused,
  readBadgeIconUpload,
  storeBadgeIcon,
  type ValidBadgeIconUpload,
} from "@/lib/badge-icon";
import { isBadgeIconPreset } from "@/lib/badge-icon-shared";
import type { ActionState } from "@/actions/students";

function refreshGamificationPages() {
  revalidatePath("/admin/gamification");
  revalidatePath("/admin");
  revalidatePath("/dashboard/progress");
  revalidatePath("/dashboard/badges");
  revalidatePath("/teacher/badges");
  revalidatePath("/admin/reports");
}

async function refreshAllBadges(): Promise<void> {
  const rows = await db.studentScore.findMany({
    where: { isActive: true },
    select: { studentId: true },
    distinct: ["studentId"],
  });
  for (const row of rows) await awardEligibleBadges(row.studentId);
}

/** همگام‌سازی آستانه/عنوان Badgeهای امتیازی با جدول مقام‌ها */
async function syncRankBadges(): Promise<void> {
  const [ranks, badges] = await Promise.all([
    db.gamificationRank.findMany({ orderBy: [{ minScore: "asc" }, { sortOrder: "asc" }] }),
    db.gamificationBadge.findMany({
      where: { kind: "SCORE_RANK" },
      orderBy: { sortOrder: "asc" },
    }),
  ]);
  const count = Math.min(ranks.length, badges.length);
  for (let i = 0; i < count; i += 1) {
    const rank = ranks[i];
    const badge = badges[i];
    await db.gamificationBadge.update({
      where: { id: badge.id },
      data: {
        title: rank.title,
        threshold: rank.minScore,
        description: `کسب ${rank.minScore} امتیاز`,
      },
    });
  }
}

// ---------- مقام‌ها ----------

export async function saveRankAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };
  await ensureGamificationDefaults();

  const idRaw = fdString(formData, "id");
  const parsed = rankInputSchema.safeParse({
    title: fdString(formData, "title"),
    minScore: Number(fdString(formData, "minScore")),
    color: fdString(formData, "color") || "violet",
    isActive: fdBool(formData, "isActive"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const data = parsed.data;

  if (idRaw) {
    const id = Number(idRaw);
    if (!Number.isInteger(id) || id <= 0) return { error: "شناسه مقام نامعتبر است." };
    const existing = await db.gamificationRank.findUnique({ where: { id } });
    if (!existing) return { error: "مقام موردنظر پیدا نشد." };

    await db.gamificationRank.update({
      where: { id },
      data: { title: data.title, minScore: data.minScore, color: data.color, isActive: data.isActive },
    });
    await writeAudit({
      actor: admin,
      action: "RANK_UPDATED",
      entityType: "GamificationRank",
      entityId: id,
      details: { previous: existing.title, next: data.title, minScore: data.minScore },
    });
  } else {
    const max = await db.gamificationRank.aggregate({ _max: { sortOrder: true } });
    const created = await db.gamificationRank.create({
      data: {
        title: data.title,
        minScore: data.minScore,
        color: data.color,
        isActive: data.isActive,
        sortOrder: (max._max.sortOrder ?? 0) + 1,
      },
    });
    await writeAudit({
      actor: admin,
      action: "RANK_CREATED",
      entityType: "GamificationRank",
      entityId: created.id,
      details: { title: data.title, minScore: data.minScore },
    });
  }

  await syncRankBadges();
  await refreshAllBadges();
  refreshGamificationPages();
  return { success: "تنظیمات مقام ذخیره شد و اطلاعات وابسته بازمحاسبه گردید." };
}

export async function deleteRankAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const activeCount = await db.gamificationRank.count({ where: { isActive: true } });
  const rank = await db.gamificationRank.findUnique({ where: { id } });
  if (!rank) return { error: "مقام موردنظر پیدا نشد." };
  if (rank.isActive && activeCount <= 1) {
    return { error: "حداقل یک مقام فعال باید باقی بماند." };
  }

  await db.gamificationRank.delete({ where: { id } });
  await writeAudit({
    actor: admin,
    action: "RANK_DELETED",
    entityType: "GamificationRank",
    entityId: id,
    details: { title: rank.title },
  });

  await refreshAllBadges();
  refreshGamificationPages();
  return { success: "مقام حذف شد." };
}

// ---------- Badgeها ----------

export async function saveBadgeAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };
  await ensureGamificationDefaults();

  const idRaw = fdString(formData, "id");
  const parsed = badgeInputSchema.safeParse({
    title: fdString(formData, "title"),
    description: fdString(formData, "description"),
    kind: fdString(formData, "kind"),
    threshold: Number(fdString(formData, "threshold")),
    repeatable: fdBool(formData, "repeatable"),
    isActive: fdBool(formData, "isActive"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const data = parsed.data;

  // ---------- آپدیت ۱۷: آیکون اختصاصی Badge ----------
  // آیکون preset فقط از فهرست مجاز سیستم پذیرفته می‌شود.
  const iconNameRaw = fdString(formData, "iconName").trim();
  if (iconNameRaw && !isBadgeIconPreset(iconNameRaw)) {
    return { error: "آیکون انتخابی از فهرست آیکون‌های سیستم معتبر نیست." };
  }
  const iconName = iconNameRaw || null;
  const removeIcon = fdString(formData, "removeIcon") === "on";

  const iconFile = formData.get("icon");
  const hasNewIcon = iconFile instanceof File && iconFile.size > 0;
  let upload: ValidBadgeIconUpload | null = null;
  if (hasNewIcon) {
    // اعتبارسنجی فایل پیش از هر نوشتن در دیتابیس/حافظه انجام می‌شود.
    const checked = await readBadgeIconUpload(iconFile as File);
    if (!checked.ok) return { error: checked.error };
    upload = checked;
  }

  if (idRaw) {
    const id = Number(idRaw);
    if (!Number.isInteger(id) || id <= 0) return { error: "شناسه Badge نامعتبر است." };
    const existing = await db.gamificationBadge.findUnique({ where: { id } });
    if (!existing) return { error: "Badge موردنظر پیدا نشد." };

    let nextIconKey = existing.iconKey;
    let storedKey: string | null = null;
    if (upload) {
      storedKey = await storeBadgeIcon(id, upload);
      nextIconKey = storedKey;
    } else if (removeIcon) {
      nextIconKey = null;
    }

    try {
      await db.gamificationBadge.update({
        where: { id },
        data: {
          title: data.title,
          description: data.description,
          kind: data.kind,
          threshold: data.threshold,
          repeatable: data.repeatable,
          isActive: data.isActive,
          iconName,
          iconKey: nextIconKey,
        },
      });
    } catch (error) {
      // فایل تازه اگر دیتابیس به‌روزرسانی نشد، در حافظه باقی نمی‌ماند
      if (storedKey) await deleteBadgeIconIfUnused(storedKey);
      console.error(
        "[badge-icon-update]",
        error instanceof Error ? error.message : error
      );
      return { error: "ذخیره Badge ناموفق بود؛ تغییری ثبت نشد." };
    }

    // فایل قبلی فقط وقتی پاک می‌شود که هیچ Badge دیگری از آن استفاده نکند
    if (existing.iconKey && existing.iconKey !== nextIconKey) {
      await deleteBadgeIconIfUnused(existing.iconKey);
    }

    await writeAudit({
      actor: admin,
      action: "BADGE_UPDATED",
      entityType: "GamificationBadge",
      entityId: id,
      details: {
        code: existing.code,
        title: data.title,
        threshold: data.threshold,
        icon: upload ? "custom-upload" : iconName ?? (removeIcon ? "removed" : "unchanged"),
      },
    });
  } else {
    const max = await db.gamificationBadge.aggregate({ _max: { sortOrder: true } });
    const code = `CUSTOM_${Date.now().toString(36).toUpperCase()}`;
    const created = await db.gamificationBadge.create({
      data: {
        code,
        title: data.title,
        description: data.description,
        kind: data.kind,
        threshold: data.threshold,
        repeatable: data.repeatable,
        isActive: data.isActive,
        sortOrder: (max._max.sortOrder ?? 0) + 1,
        iconName,
      },
    });

    if (upload) {
      try {
        const key = await storeBadgeIcon(created.id, upload);
        await db.gamificationBadge.update({
          where: { id: created.id },
          data: { iconKey: key },
        });
      } catch (error) {
        // ساخت Badge و آپلود یک عملیات واحد است؛ در صورت خطا هیچ‌کدام باقی نمی‌ماند
        await db.gamificationBadge.delete({ where: { id: created.id } });
        console.error(
          "[badge-icon-create]",
          error instanceof Error ? error.message : error
        );
        return { error: "ذخیره آیکون Badge ناموفق بود؛ Badge ایجاد نشد." };
      }
    }

    await writeAudit({
      actor: admin,
      action: "BADGE_CREATED",
      entityType: "GamificationBadge",
      entityId: created.id,
      details: { code, title: data.title, icon: upload ? "custom-upload" : iconName ?? "default" },
    });
  }

  await refreshAllBadges();
  refreshGamificationPages();
  return { success: "Badge ذخیره شد و شرایط دریافت بازمحاسبه گردید." };
}

export async function toggleBadgeActiveAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const badge = await db.gamificationBadge.findUnique({ where: { id } });
  if (!badge) return { error: "Badge موردنظر پیدا نشد." };

  await db.gamificationBadge.update({
    where: { id },
    data: { isActive: !badge.isActive },
  });
  await writeAudit({
    actor: admin,
    action: badge.isActive ? "BADGE_DISABLED" : "BADGE_ENABLED",
    entityType: "GamificationBadge",
    entityId: id,
    details: { title: badge.title },
  });

  refreshGamificationPages();
  return { success: badge.isActive ? "Badge غیرفعال شد." : "Badge فعال شد." };
}

// ---------- تنظیمات امتیازدهی ----------

export async function saveGamificationSettingsAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const passPercent = Number(fdString(formData, "passPercent"));
  if (!Number.isFinite(passPercent) || passPercent < 0 || passPercent > 100) {
    return { error: "درصد قبولی باید عددی بین ۰ تا ۱۰۰ باشد." };
  }

  const previous = await db.appSetting.findUnique({ where: { key: SETTINGS_PASS_PERCENT } });
  await db.appSetting.upsert({
    where: { key: SETTINGS_PASS_PERCENT },
    create: { key: SETTINGS_PASS_PERCENT, value: String(passPercent) },
    update: { value: String(passPercent) },
  });

  await writeAudit({
    actor: admin,
    action: "GAMIFICATION_SETTINGS_UPDATED",
    entityType: "AppSetting",
    details: { passPercent, previous: previous?.value ?? null },
  });

  await refreshAllBadges();
  refreshGamificationPages();
  return { success: "تنظیمات گیمیفیکیشن ذخیره و اعمال شد." };
}
