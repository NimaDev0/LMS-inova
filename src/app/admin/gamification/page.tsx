import type { Metadata } from "next";
import {
  Award,
  History,
  ListOrdered,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { db } from "@/lib/db";
import {
  ensureGamificationDefaults,
  getMonthlyLeaderboard,
  getOverallLeaderboard,
  getPassPercent,
  getRanks,
} from "@/lib/gamification";
import { monthKeyOf } from "@/lib/validation";
import { clampAuditLogPage, parseAuditLogPage } from "@/lib/audit-log";
import { AUDIT_LOG_PAGE_SIZE, auditLogTotalPages } from "@/lib/audit-log-shared";
import { AuditLogPanel } from "@/components/gamification/audit-log-panel";
import { LeaderboardCard } from "@/components/gamification/leaderboard";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  RanksManager,
  BadgesManager,
  GamificationSettingsForm,
  RecalculateButton,
} from "@/app/admin/gamification/gamification-managers";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تنظیمات گیمیفیکیشن" };

const AUDIT_LABELS: Record<string, string> = {
  ASSIGNMENT_CREATED: "ایجاد تکلیف",
  ASSIGNMENT_UPDATED: "ویرایش تکلیف",
  ASSIGNMENT_ACTIVATED: "فعال‌سازی تکلیف",
  ASSIGNMENT_DEACTIVATED: "غیرفعال‌سازی تکلیف",
  ASSIGNMENT_ARCHIVED: "آرشیو تکلیف",
  ASSIGNMENT_RESTORED: "بازیابی تکلیف",
  ASSIGNMENT_SCORES_EXCLUDED: "خروج امتیازهای تکلیف",
  ASSIGNMENT_SCORES_RESTORED: "بازگشت امتیازهای تکلیف",
  ASSIGNMENT_ATTACHMENT_DELETED: "حذف فایل تکلیف",
  EVALUATION_RECORDED: "ثبت ارزیابی",
  REVISION_REQUESTED: "درخواست اصلاح",
  SCORE_ADJUSTED: "اصلاح نمره",
  SCORES_RECALCULATED: "بازمحاسبه امتیازها",
  SUBMISSION_CREATED: "ثبت پاسخ هنرجو",
  SUBMISSION_RESUBMITTED: "ارسال مجدد پاسخ",
  RANK_CREATED: "ایجاد مقام",
  RANK_UPDATED: "ویرایش مقام",
  RANK_DELETED: "حذف مقام",
  BADGE_CREATED: "ایجاد Badge",
  BADGE_UPDATED: "ویرایش Badge",
  BADGE_ENABLED: "فعال‌سازی Badge",
  BADGE_DISABLED: "غیرفعال‌سازی Badge",
  GAMIFICATION_SETTINGS_UPDATED: "تغییر تنظیمات گیمیفیکیشن",
};

/** برچسب فارسی حوزه هر رکورد سابقه (فقط نمایشی) */
const ENTITY_LABELS: Record<string, string> = {
  Assignment: "تکلیف",
  Submission: "پاسخ هنرجو",
  StudentScore: "امتیاز هنرجو",
  GamificationRank: "مقام",
  GamificationBadge: "Badge",
  AppSetting: "تنظیمات",
  Competition: "مسابقه",
  ScheduleSlot: "برنامه هفتگی",
  Notification: "اعلان",
  User: "کاربر",
};

export default async function AdminGamificationPage({
  searchParams,
}: {
  searchParams: Promise<{ auditPage?: string }>;
}) {
  await requireAdmin();
  await ensureGamificationDefaults();

  const currentMonth = monthKeyOf(new Date());
  const params = await searchParams;

  // صفحه‌بندی سمت سرور: تعداد کل با count، سپس فقط ۱۰ رکورد همان صفحه
  const auditTotal = await db.auditLog.count();
  const auditTotalPages = auditLogTotalPages(auditTotal);
  const auditPage = clampAuditLogPage(parseAuditLogPage(params.auditPage), auditTotalPages);

  const [ranks, badges, passPercent, overall, monthly, scoredStudents, auditLogs] =
    await Promise.all([
      db.gamificationRank.findMany({ orderBy: [{ minScore: "asc" }] }),
      db.gamificationBadge.findMany({ orderBy: [{ sortOrder: "asc" }] }),
      getPassPercent(),
      getOverallLeaderboard(5),
      getMonthlyLeaderboard("GLOBAL", null, currentMonth, 5),
      db.studentScore.findMany({
        where: { isActive: true },
        select: { studentId: true },
        distinct: ["studentId"],
      }),
      db.auditLog.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (auditPage - 1) * AUDIT_LOG_PAGE_SIZE,
        take: AUDIT_LOG_PAGE_SIZE,
        select: { id: true, action: true, actorName: true, entityType: true, createdAt: true },
      }),
    ]);

  const rankInfo = await getRanks();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <Sparkles className="size-6 text-violet-500" />
            تنظیمات گیمیفیکیشن
          </h1>
          <p className="text-sm text-slate-500">
            مدیریت مقام‌ها، Badgeها، قوانین امتیازدهی و بازسازی داده‌های امتیازی
          </p>
        </div>
        <RecalculateButton />
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Users}
          value={faNumber(scoredStudents.length)}
          label="هنرجوی دارای امتیاز"
          tone="violet"
        />
        <StatCard icon={ListOrdered} value={faNumber(rankInfo.length)} label="مقام فعال" tone="blue" />
        <StatCard icon={Award} value={faNumber(badges.length)} label="Badge تعریف‌شده" tone="amber" />
        <StatCard
          icon={Trophy}
          value={monthly[0]?.studentName ?? "—"}
          label="برتر ماه جاری"
          tone="emerald"
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <ListOrdered className="size-4 text-violet-500" />
            مقام‌ها و آستانه‌ها
          </CardTitle>
        </CardHeader>
        <CardContent>
          <RanksManager
            ranks={ranks.map((rank) => ({
              id: rank.id,
              title: rank.title,
              minScore: rank.minScore,
              color: rank.color,
              isActive: rank.isActive,
            }))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Award className="size-4 text-amber-500" />
            Badgeها و شرایط دریافت
          </CardTitle>
        </CardHeader>
        <CardContent>
          <BadgesManager
            badges={badges.map((badge) => ({
              id: badge.id,
              code: badge.code,
              title: badge.title,
              description: badge.description,
              kind: badge.kind,
              threshold: badge.threshold,
              repeatable: badge.repeatable,
              isActive: badge.isActive,
              iconName: badge.iconName,
              iconKey: badge.iconKey,
            }))}
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">قوانین امتیازدهی</CardTitle>
          </CardHeader>
          <CardContent>
            <GamificationSettingsForm passPercent={passPercent} />
          </CardContent>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          <LeaderboardCard
            title="برترین‌های کل سامانه"
            subtitle="مجموع امتیاز قطعی هنرجویان"
            rows={overall}
          />
          <LeaderboardCard
            title="برترین‌های ماه"
            subtitle={currentMonth}
            rows={monthly}
          />
        </div>
      </div>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <History className="size-4 text-slate-400" />
            آخرین تغییرات مدیریتی (Audit Log)
          </CardTitle>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold tabular-nums text-slate-600">
            {faNumber(auditTotal)} رکورد
          </span>
        </CardHeader>
        <CardContent>
          <AuditLogPanel
            items={auditLogs.map((log) => ({
              id: log.id,
              actionLabel: AUDIT_LABELS[log.action] ?? log.action,
              actorName: log.actorName,
              entityLabel: ENTITY_LABELS[log.entityType] ?? log.entityType,
              createdAtLabel: formatJalaliDateTime(log.createdAt),
            }))}
            page={auditPage}
            totalPages={auditTotalPages}
            total={auditTotal}
            pageSize={AUDIT_LOG_PAGE_SIZE}
            basePath="/admin/gamification"
          />
        </CardContent>
      </Card>
    </div>
  );
}
