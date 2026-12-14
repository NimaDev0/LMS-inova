import type { Metadata } from "next";
import { Award, Lock, Sparkles } from "lucide-react";
import { db } from "@/lib/db";
import { requireStudent } from "@/lib/guards";
import { getStudentOverview } from "@/lib/gamification";
import { formatMonthKeyFa } from "@/lib/validation";
import { BadgeCard, type BadgeCardData } from "@/components/gamification/badge-card";
import { StatCard } from "@/components/shared/stat-card";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "نشان‌های من" };

export default async function StudentBadgesPage() {
  const student = await requireStudent();

  // آپدیت ۱۲ — نشان‌های کسب‌شده، امتیازها و شمار تکالیف موفق از overview همین درخواست
  // خوانده می‌شوند؛ قبلاً سه کوئری یکسان دوباره اجرا می‌شد.
  const [badges, overview] = await Promise.all([
    db.gamificationBadge.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }],
    }),
    getStudentOverview(student.id),
  ]);

  // فقط عنوان دوره‌هایی که یک نشان به آن‌ها اشاره دارد
  const awardCourseIds = Array.from(
    new Set(
      overview.badges
        .map((badge) => badge.courseId)
        .filter((value): value is number => value !== null)
    )
  );
  const awardGroupIds = Array.from(
    new Set(
      overview.badges
        .map((badge) => badge.groupId)
        .filter((value): value is number => value !== null)
    )
  );
  const [courses, groups] = await Promise.all([
    awardCourseIds.length
      ? db.course.findMany({
          where: { id: { in: awardCourseIds } },
          select: { id: true, title: true },
        })
      : Promise.resolve([]),
    // آپدیت ۲۶ — نشان رتبه اول گروه با کد گروه نمایش داده می‌شود
    awardGroupIds.length
      ? db.courseGroup.findMany({
          where: { id: { in: awardGroupIds } },
          select: { id: true, code: true },
        })
      : Promise.resolve([]),
  ]);
  const courseTitleById = new Map(courses.map((course) => [course.id, course.title]));
  const groupCodeById = new Map(groups.map((group) => [group.id, group.code]));
  const successCount = overview.successCount;

  const firstAwardByBadge = new Map<number, (typeof overview.badges)[number]>();
  for (const award of overview.badges) {
    if (!firstAwardByBadge.has(award.badgeId)) {
      firstAwardByBadge.set(award.badgeId, award);
    }
  }

  const cards: BadgeCardData[] = badges.map((badge) => {
    const award = firstAwardByBadge.get(badge.id) ?? null;

    let progressPercent = 0;
    let progressLabel = "";
    if (badge.kind === "SCORE_RANK") {
      progressPercent =
        badge.threshold > 0
          ? Math.min(100, (overview.totalScore / badge.threshold) * 100)
          : 100;
      progressLabel = `${faNumber(overview.totalScore)} از ${faNumber(
        badge.threshold
      )} امتیاز`;
    } else if (badge.kind === "SUCCESS_COUNT") {
      progressPercent =
        badge.threshold > 0 ? Math.min(100, (successCount / badge.threshold) * 100) : 100;
      progressLabel = `${faNumber(successCount)} از ${faNumber(badge.threshold)} تکلیف موفق`;
    } else if (badge.kind === "MONTHLY_TOP") {
      progressPercent = 0;
      progressLabel = "با کسب رتبه اول امتیاز ماه دریافت می‌شود";
    } else {
      progressPercent = 0;
      progressLabel = "با کسب رتبه اول امتیاز یک دوره دریافت می‌شود";
    }

    let context: string | null = null;
    if (award?.monthKey) context = formatMonthKeyFa(award.monthKey);
    else if (award?.courseId) {
      const courseTitle = courseTitleById.get(award.courseId) ?? null;
      const groupCode = award.groupId ? groupCodeById.get(award.groupId) ?? null : null;
      context = courseTitle ? (groupCode ? `${courseTitle} - ${groupCode}` : courseTitle) : null;
    }

    return {
      id: badge.id,
      title: badge.title,
      description: badge.description,
      kind: badge.kind,
      iconName: badge.iconName ?? null,
      iconKey: badge.iconKey ?? null,
      earnedAt: award?.awardedAt ?? null,
      context,
      progressPercent,
      progressLabel,
    };
  });

  const earned = cards.filter((card) => card.earnedAt);
  const locked = cards.filter((card) => !card.earnedAt);

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <Award className="size-6 text-violet-500" />
          نشان‌های من
        </h1>
        <p className="text-sm text-slate-500">
          کلکسیون Badgeهای کسب‌شده و مسیر پیشرفت تا نشان‌های بعدی
        </p>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard icon={Award} value={faNumber(earned.length)} label="نشان کسب‌شده" tone="violet" />
        <StatCard icon={Lock} value={faNumber(locked.length)} label="نشان قفل‌شده" tone="blue" />
        <StatCard
          icon={Sparkles}
          value={faNumber(overview.totalScore)}
          label="امتیاز کل منبع محاسبه"
          tone="emerald"
        />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">کلکسیون نشان‌های کسب‌شده</h2>
          <span className="rounded-full bg-surface-inset px-3 py-1 text-[11px] font-bold text-muted-foreground">
            {faNumber(earned.length)} از {faNumber(cards.length)} نشان
          </span>
        </div>
        {earned.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
            <Award className="mx-auto size-9 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-600">هنوز نشانه‌ای دریافت نکرده‌اید</p>
            <p className="mt-1 text-xs text-slate-400">
              با ارسال تکالیف و کسب امتیاز، نشان‌های ویژه فعال می‌شوند.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {earned.map((badge, index) => (
              <BadgeCard key={badge.id} badge={badge} index={index} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">نشان‌های قفل‌شده</h2>
        <p className="text-xs text-slate-400">
          با ادامه مسیر یادگیری، این نشان‌ها باز می‌شوند. شرایط هر نشان زیر آن مشخص شده است.
        </p>
        {locked.length === 0 ? (
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-6 py-8 text-center text-sm font-semibold text-emerald-700">
            همه نشان‌ها را دریافت کرده‌اید — بی‌نظیر!
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {locked.map((badge, index) => (
              <BadgeCard key={badge.id} badge={badge} index={index} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
