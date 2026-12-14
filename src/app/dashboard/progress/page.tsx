import type { Metadata } from "next";
import Link from "next/link";
import {
  Award,
  BookOpen,
  ClipboardCheck,
  Trophy,
  TrendingUp,
  Users,
} from "lucide-react";
import { requireStudent } from "@/lib/guards";
import {
  getCourseLeaderboards,
  getGroupLeaderboards,
  getMonthlyGroupLeaderboards,
  getMonthlyLeaderboards,
  getOverallLeaderboard,
  getRanks,
  getStudentOverview,
} from "@/lib/gamification";
import { db } from "@/lib/db";
import { monthKeyOf, formatMonthKeyFa } from "@/lib/validation";
import { ScoreTrendChart } from "@/components/gamification/score-chart";
import { LeaderboardCard } from "@/components/gamification/leaderboard";
import { RankBadge } from "@/components/gamification/rank-badge";
import { ProgressBar } from "@/components/gamification/progress-bar";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "پیشرفت من" };

export default async function StudentProgressPage() {
  const student = await requireStudent();
  const overview = await getStudentOverview(student.id);
  const ranks = await getRanks();
  const colorByTitle = new Map(ranks.map((rank) => [rank.title, rank.color]));

  const currentMonth = monthKeyOf(new Date());
  const topCourses = overview.courses.slice(0, 6);
  const monthlyCourses = overview.courses.slice(0, 4);

  // آپدیت ۱۲ — رتبه‌بندی‌ها دسته‌ای خوانده می‌شوند:
  // یک کوئری snapshot ماهانه برای همه دامنه‌ها + یک تجمیع برای همه دوره‌ها
  // (قبلاً برای هر جدول یک کوئری جدا اجرا می‌شد)
  // آپدیت ۲۵ — جدول‌ها در سطح گروه: رتبه هر هنرجو فقط بین هم‌گروهی‌هایش
  const enrollments = await db.courseEnrollment.findMany({
    where: { studentId: student.id },
    select: { courseId: true, groupId: true, group: { select: { code: true } } },
  });
  const groupByCourse = new Map(
    enrollments
      .filter((row) => row.groupId !== null)
      .map((row) => [row.courseId, { groupId: row.groupId!, code: row.group?.code ?? "" }])
  );

  const scopedGroupIds = topCourses
    .map((course) => groupByCourse.get(course.courseId)?.groupId)
    .filter((value): value is number => typeof value === "number");
  const monthlyGroupIds = monthlyCourses
    .map((course) => groupByCourse.get(course.courseId)?.groupId)
    .filter((value): value is number => typeof value === "number");

  const [overallBoard, monthlyBoards, courseBoardsMap, groupBoardsMap, monthlyGroupBoardsMap] =
    await Promise.all([
      getOverallLeaderboard(5),
      getMonthlyLeaderboards([{ scope: "GLOBAL", courseId: null }], currentMonth, 5),
      getCourseLeaderboards(
        topCourses
          .filter((course) => !groupByCourse.has(course.courseId))
          .map((course) => course.courseId),
        5
      ),
      getGroupLeaderboards(scopedGroupIds, 5),
      getMonthlyGroupLeaderboards(monthlyGroupIds, currentMonth, 5),
    ]);

  const monthlyBoard = monthlyBoards.get("GLOBAL:0") ?? [];

  const courseBoards = topCourses.map((course) => {
    const group = groupByCourse.get(course.courseId);
    return {
      courseId: course.courseId,
      courseTitle: group
        ? `${course.courseTitle} - ${group.code}`
        : course.courseTitle,
      rows: group
        ? groupBoardsMap.get(group.groupId) ?? []
        : courseBoardsMap.get(course.courseId) ?? [],
    };
  });

  // برترین‌های ماه در هر گروه (حداکثر ۴ دوره با امتیاز)
  const monthlyCourseBoards = monthlyCourses.map((course) => {
    const group = groupByCourse.get(course.courseId);
    return {
      courseId: course.courseId,
      courseTitle: group
        ? `${course.courseTitle} - ${group.code}`
        : course.courseTitle,
      rows: group ? monthlyGroupBoardsMap.get(group.groupId) ?? [] : [],
    };
  });

  const monthLabel = formatMonthKeyFa(currentMonth);

  return (
    <div className="space-y-8">
      {/* هدر پیشرفت */}
      <section className="relative overflow-hidden rounded-2xl bg-brand-gradient p-6 text-white shadow-soft-lg sm:p-8">
        <div className="absolute inset-0 bg-dots" aria-hidden="true" />
        <div
          className="absolute -bottom-20 -start-10 size-56 rounded-full bg-white/10 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-3">
            <p className="flex items-center gap-1.5 text-xs font-bold text-violet-100/90">
              <TrendingUp className="size-3.5" />
              کارنامه پیشرفت
            </p>
            <h1 className="text-2xl font-extrabold sm:text-3xl">{student.fullName}</h1>
            <div className="flex items-end gap-2">
              <span className="text-4xl font-black tabular-nums sm:text-5xl">
                {faNumber(overview.totalScore)}
              </span>
              <span className="pb-1 text-xs font-semibold text-violet-100/90">امتیاز کل</span>
            </div>
            <RankBadge
              title={overview.rankTitle}
              color={colorByTitle.get(overview.rankTitle) ?? "violet"}
              size="lg"
              className="border-white/25 bg-white/15 text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-white/10 px-4 py-3 text-center backdrop-blur">
              <p className="text-[10px] font-semibold text-violet-100/80">رتبه کلی</p>
              <p className="mt-0.5 text-xl font-extrabold">
                {overview.overallRank ? faNumber(overview.overallRank) : "—"}
              </p>
              <p className="text-[10px] text-violet-100/70">
                از {faNumber(overview.overallTotalStudents)} نفر
              </p>
            </div>
            <div className="rounded-xl bg-white/10 px-4 py-3 text-center backdrop-blur">
              <p className="text-[10px] font-semibold text-violet-100/80">رتبه {monthLabel}</p>
              <p className="mt-0.5 text-xl font-extrabold">
                {overview.monthlyRank ? faNumber(overview.monthlyRank) : "—"}
              </p>
              <p className="text-[10px] text-violet-100/70">
                {faNumber(overview.monthlyScore)} امتیاز ماه
              </p>
            </div>
            <div className="col-span-2 rounded-xl bg-white/10 px-4 py-3 text-center backdrop-blur sm:col-span-1">
              <p className="text-[10px] font-semibold text-violet-100/80">Badgeها</p>
              <p className="mt-0.5 text-xl font-extrabold">{faNumber(overview.badges.length)}</p>
              <Link href="/dashboard/badges" className="text-[10px] text-violet-100/80 underline">
                مشاهده کلکسیون
              </Link>
            </div>
          </div>
        </div>

        <div className="relative mt-6 space-y-2 rounded-xl bg-white/10 p-4 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <span>
              پیشرفت تا مقام بعدی
              {overview.nextRankTitle ? `: ${overview.nextRankTitle}` : " — بالاترین مقام"}
            </span>
            <span className="text-violet-100/90">
              {overview.nextRankTitle
                ? `${faNumber(overview.remainingToNext)} امتیاز باقی مانده`
                : "شما در بالاترین مقام هستید"}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-white/90 transition-all"
              style={{ width: `${Math.round(overview.progressPercent)}%` }}
            />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={ClipboardCheck}
          value={faNumber(overview.evaluatedCount)}
          label="تکلیف ارزیابی‌شده"
          tone="emerald"
        />
        <StatCard
          icon={Award}
          value={faNumber(overview.successCount)}
          label="تکلیف موفق"
          tone="violet"
        />
        <StatCard
          icon={TrendingUp}
          value={faNumber(overview.averageScore)}
          label="میانگین امتیاز هر تکلیف"
          tone="blue"
        />
        <StatCard
          icon={BookOpen}
          value={faNumber(overview.courses.length)}
          label="دوره دارای امتیاز"
          tone="amber"
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <TrendingUp className="size-4 text-violet-500" />
            روند امتیازات ماهانه
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ScoreTrendChart points={overview.months} />
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">پیشرفت در هر دوره</h2>
        {overview.courses.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
              <BookOpen className="size-9 text-slate-300" />
              <p className="text-sm font-bold text-slate-700">هنوز امتیازی ثبت نشده است</p>
              <p className="text-xs text-slate-400">
                پس از ارزیابی اولین تکلیف، پیشرفت هر دوره این‌جا نمایش داده می‌شود.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {overview.courses.map((course) => (
              <Card key={course.courseId} className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {course.groupCode
                        ? `${course.courseTitle} - ${course.groupCode}`
                        : course.courseTitle}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      رتبه {course.rank ? faNumber(course.rank) : "—"} از{" "}
                      {faNumber(course.totalStudents)} هنرجو
                    </p>
                  </div>
                  <span className="text-lg font-extrabold tabular-nums text-violet-600">
                    {faNumber(course.score)}
                  </span>
                </div>

                <div className="mt-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-500">مقام دوره</span>
                    <RankBadge
                      title={course.rankTitle}
                      color={colorByTitle.get(course.rankTitle) ?? "violet"}
                      size="sm"
                    />
                  </div>
                  <ProgressBar percent={course.progressPercent} />
                  <p className="text-[10px] text-slate-400">
                    {course.nextRankTitle
                      ? `تا مقام ${course.nextRankTitle}`
                      : "بالاترین مقام این دوره"}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">جدول برترین‌ها</h2>
          <span className="text-[10px] text-slate-400">فقط پنج نفر برتر به‌صورت عمومی نمایش داده می‌شوند</span>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <LeaderboardCard
            title="برترین‌های کل سامانه"
            subtitle="مجموع امتیاز قطعی همه دوره‌ها"
            rows={overallBoard}
            currentStudentId={student.id}
          />
          <LeaderboardCard
            title={`برترین‌های ${monthLabel}`}
            subtitle="امتیاز تکالیف ارسال‌شده در این ماه"
            rows={monthlyBoard}
            currentStudentId={student.id}
          />
        </div>

        {courseBoards.length > 0 ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {courseBoards.map((board) => (
              <LeaderboardCard
                key={board.courseId}
                title={`برترین‌های گروه ${board.courseTitle}`}
                rows={board.rows}
                currentStudentId={student.id}
              />
            ))}
          </div>
        ) : null}

        {monthlyCourseBoards.length > 0 ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {monthlyCourseBoards.map((board) => (
              <LeaderboardCard
                key={`monthly-${board.courseId}`}
                title={`برترین‌های ${monthLabel} — ${board.courseTitle}`}
                subtitle="امتیاز تکالیف ارسال‌شده در همین ماه"
                rows={board.rows}
                currentStudentId={student.id}
                emptyText="در این ماه هنوز امتیازی برای این دوره ثبت نشده است."
              />
            ))}
          </div>
        ) : null}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Trophy className="size-4 text-amber-500" />
            آخرین نشان‌ها
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/badges">
              مشاهده همه
              <Users className="size-3.5" />
            </Link>
          </Button>
        </div>
        {overview.badges.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-center text-xs text-slate-400">
              هنوز نشانه‌ای دریافت نکرده‌اید.
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-wrap gap-2">
            {overview.badges.slice(0, 8).map((badge) => (
              <span
                key={badge.id}
                className="flex items-center gap-1.5 rounded-full border border-violet-100 bg-violet-50/70 px-3 py-1.5 text-[11px] font-bold text-violet-700"
              >
                <Award className="size-3.5" />
                {badge.title}
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
