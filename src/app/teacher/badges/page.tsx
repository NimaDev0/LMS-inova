import type { Metadata } from "next";
import { Award, Sparkles, Users } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { avatarSrc } from "@/lib/avatar-url";
import { Badge } from "@/components/ui/badge";
import { BadgeIcon } from "@/components/gamification/badge-icon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/shared/stat-card";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "نشان‌های هنرجویان" };

/** نمای نشان‌های هنرجویان دوره‌های تخصیص‌یافته به مدرس (فقط خواندن) */
export default async function TeacherBadgesPage() {
  const teacher = await requireTeacher();

  const courses = await db.course.findMany({
    where: { teacherCourses: { some: { teacherId: teacher.id } } },
    select: {
      id: true,
      title: true,
      enrollments: {
        select: { student: { select: { id: true, fullName: true, avatarKey: true } } },
      },
    },
  });

  const studentMap = new Map<number, { id: number; fullName: string; avatarKey: string | null }>();
  for (const course of courses) {
    for (const enrollment of course.enrollments) {
      studentMap.set(enrollment.student.id, enrollment.student);
    }
  }
  const studentIds = Array.from(studentMap.keys());

  const [awards, catalog] = await Promise.all([
    studentIds.length > 0
      ? db.studentBadge.findMany({
          where: { studentId: { in: studentIds } },
          orderBy: { awardedAt: "desc" },
          take: 60,
          include: {
            badge: {
              select: {
                title: true,
                description: true,
                kind: true,
                iconName: true,
                iconKey: true,
              },
            },
          },
        })
      : Promise.resolve([]),
    db.gamificationBadge.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }],
    }),
  ]);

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
        <StatCard icon={Users} value={faNumber(studentIds.length)} label="هنرجوی دوره‌ها" tone="blue" />
        <StatCard icon={Award} value={faNumber(awards.length)} label="نشان اعطاشده" tone="violet" />
        <StatCard icon={Sparkles} value={faNumber(catalog.length)} label="نشان فعال سامانه" tone="emerald" />
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">آخرین نشان‌های کسب‌شده</CardTitle>
        </CardHeader>
        <CardContent>
          {awards.length === 0 ? (
            <p className="rounded-xl bg-surface-inset px-3 py-6 text-center text-xs text-muted-foreground">
              هنوز نشانی برای هنرجویان دوره‌های شما ثبت نشده است.
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {awards.map((award) => {
                const student = studentMap.get(award.studentId);
                const avatar = avatarSrc(award.studentId, student?.avatarKey ?? null);
                return (
                  <li key={award.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <span
                      className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-gradient text-xs font-bold text-white"
                      aria-hidden="true"
                    >
                      {avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatar} alt="" className="size-full object-cover" width={32} height={32} />
                      ) : (
                        (student?.fullName ?? "؟").trim().charAt(0)
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-foreground">
                        {student?.fullName ?? "هنرجو"}
                      </p>
                      <p className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                        <BadgeIcon
                          badgeId={award.badgeId}
                          iconKey={award.badge.iconKey}
                          iconName={award.badge.iconName}
                          kind={award.badge.kind}
                          className="size-3.5 shrink-0"
                        />
                        <span className="truncate">{award.badge.title}</span>
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      {formatJalaliDateTime(award.awardedAt)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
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
