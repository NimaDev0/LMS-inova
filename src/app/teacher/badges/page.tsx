import type { Metadata } from "next";
import { Award, Sparkles, Users } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { avatarSrc } from "@/lib/avatar-url";
import { Badge } from "@/components/ui/badge";
import { BadgeIcon } from "@/components/gamification/badge-icon";
import {
  TeacherBadgeAwards,
  type TeacherBadgeAwardItem,
} from "@/components/gamification/teacher-badge-awards";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ServerPagination } from "@/components/shared/server-pagination";
import { StatCard } from "@/components/shared/stat-card";
import { parseServerPage } from "@/lib/pagination";
import { TEACHER_BADGE_PAGE_SIZE, loadTeacherBadgeAwards } from "@/lib/teacher-badges";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "نشان‌های هنرجویان" };

/**
 * نمای نشان‌های هنرجویان دوره‌های تخصیص‌یافته به مدرس
 *
 * صفحه‌بندی کاملاً سمت سرور است: تعداد کل با `count` و فقط همان ۱۰ رکورد صفحه
 * با `skip/take` (همراه با اطلاعات هنرجو و نشان در همان کوئری) خوانده می‌شود.
 */
export default async function TeacherBadgesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const teacher = await requireTeacher();
  const params = await searchParams;

  const [awardsPage, catalog] = await Promise.all([
    loadTeacherBadgeAwards({ teacherId: teacher.id, page: parseServerPage(params.page) }),
    db.gamificationBadge.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }],
    }),
  ]);

  const { total, studentCount, page, totalPages } = awardsPage;

  const items: TeacherBadgeAwardItem[] = awardsPage.rows.map((award) => ({
    id: award.id,
    studentName: award.studentName,
    avatar: avatarSrc(award.studentId, award.avatarKey),
    initial: award.studentName.trim().charAt(0) || "؟",
    badgeId: award.badgeId,
    badgeTitle: award.badgeTitle,
    badgeKind: award.badgeKind,
    iconName: award.iconName,
    iconKey: award.iconKey,
    awardedLabel: formatJalaliDateTime(award.awardedAt),
  }));

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <Award className="size-6 text-primary" aria-hidden="true" />
          نشان‌های هنرجویان
        </h1>
        <p className="text-sm text-muted-foreground">
          نشان‌های کسب‌شده توسط هنرجویان دوره‌های شما و فهرست نشان‌های فعال سامانه.
        </p>
      </header>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard icon={Users} value={faNumber(studentCount)} label="هنرجوی دوره‌ها" tone="blue" />
        <StatCard icon={Award} value={faNumber(total)} label="نشان اعطاشده" tone="violet" />
        <StatCard icon={Sparkles} value={faNumber(catalog.length)} label="نشان فعال سامانه" tone="emerald" />
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">آخرین نشان‌های کسب‌شده</CardTitle>
        </CardHeader>
        <CardContent>
          {total === 0 ? (
            <p className="rounded-xl bg-surface-inset px-3 py-6 text-center text-xs text-muted-foreground">
              هنوز نشانی برای هنرجویان دوره‌های شما ثبت نشده است.
            </p>
          ) : (
            <TeacherBadgeAwards
              items={items}
              basePath="/teacher/badges"
              page={page}
              total={total}
              pageSize={TEACHER_BADGE_PAGE_SIZE}
            />
          )}
        </CardContent>
        {total > 0 ? (
          <ServerPagination
            basePath="/teacher/badges"
            params={{}}
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={TEACHER_BADGE_PAGE_SIZE}
            itemLabel="نشان"
            ariaLabel="صفحه‌بندی نشان‌های کسب‌شده"
          />
        ) : null}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">نشان‌های فعال سامانه</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {catalog.map((badge) => (
            <Badge key={badge.id} variant="outline" className="gap-1.5 px-3 py-1.5">
              <BadgeIcon
                badgeId={badge.id}
                iconKey={badge.iconKey}
                iconName={badge.iconName}
                kind={badge.kind}
                className="size-3.5"
              />
              {badge.title}
            </Badge>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
