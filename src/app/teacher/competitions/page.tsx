import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Trophy } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { getTeacherGroupPairs } from "@/lib/course-groups";
import {
  competitionPhase,
  competitionPageFromParam,
  listStaffCompetitionsPage,
  syncCompetitionNotifications,
} from "@/lib/competitions";
import { refreshCompetitionStatuses } from "@/lib/competition-schedule";
import { CompetitionFilterBar } from "@/components/competitions/filter-bar";
import {
  CompetitionStaffList,
  type StaffCompetitionRow,
} from "@/components/competitions/staff-list";
import { CompetitionPagination } from "@/components/competitions/pagination";
import { Button } from "@/components/ui/button";
import {
  endOfTehranDay,
  parseDateFilterValue,
  storageDateToJalaliString,
} from "@/lib/jalali";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مسابقات من" };

function single(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function TeacherCompetitionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const teacher = await requireTeacher();
  const params = await searchParams;

  const status = single(params.status) || "ALL";
  const courseIdRaw = single(params.courseId);
  const fromRaw = single(params.from);
  const toRaw = single(params.to);
  const archived = single(params.archived) === "1";
  const requestedPage = competitionPageFromParam(params.page);

  const courseId = Number(courseIdRaw) || undefined;
  const groupIdRaw = single(params.groupId);
  const groupIdCandidate = Number(groupIdRaw) || undefined;
  const fromDate = fromRaw ? parseDateFilterValue(fromRaw) : null;
  const toDate = toRaw ? parseDateFilterValue(toRaw) : null;
  const from = fromDate ?? undefined;
  const to = toDate ? endOfTehranDay(toDate) : undefined;

  // اصلاح وضعیت مسابقات عقب‌مانده و مستقل از بازبودن صفحه کاربر
  await refreshCompetitionStatuses();

  const groupPairs = await getTeacherGroupPairs(teacher.id);
  // گروه خارج از دامنه مدرس نادیده گرفته می‌شود (کنترل سمت سرور)
  const groupId =
    groupIdCandidate && groupPairs.some((pair) => pair.groupId === groupIdCandidate)
      ? groupIdCandidate
      : undefined;

  const [competitionPageResult, courses, studentCount] = await Promise.all([
    listStaffCompetitionsPage(
      teacher,
      {
      status,
      courseId,
      groupId,
      from,
      to,
        includeArchived: archived,
      },
      { page: requestedPage }
    ),
    db.course.findMany({
      where: { id: { in: [...new Set(groupPairs.map((pair) => pair.courseId))] } },
      orderBy: { title: "asc" },
      select: { id: true, title: true },
    }),
    db.user.count({ where: { role: "STUDENT", isActive: true } }),
  ]);
  const competitions = competitionPageResult.items;

  const now = new Date();

  await syncCompetitionNotifications(
    competitions
      .filter((competition) => !competition.isArchived)
      .slice(0, 10)
      .map((competition) => ({
        id: competition.id,
        title: competition.title,
        startsAt: competition.startsAt,
        endsAt: competition.endsAt,
        status: competition.status,
        isActive: competition.isActive,
        isArchived: competition.isArchived,
        endedAt: competition.endedAt,
        audienceType: competition.audienceType,
        courseId: competition.courseId,
      })),
    { now }
  );

  const rows: StaffCompetitionRow[] = competitions.map((competition) => ({
    id: competition.id,
    title: competition.title,
    description: competition.description,
    audienceType: competition.audienceType,
    status: competition.status,
    isActive: competition.isActive,
    isArchived: competition.isArchived,
    startsAt: competition.startsAt.toISOString(),
    endsAt: competition.endsAt.toISOString(),
    phase: competitionPhase(competition, now),
    organizerName: competition.organizer?.fullName ?? competition.organizerName,
    courseTitle: competition.course
      ? competition.group
        ? `${competition.course.title} - ${competition.group.code}`
        : competition.course.title
      : null,
    submissionsCount: competition._count.submissions,
    participantsCount:
      competition.audienceType === "SELECTED"
        ? competition._count.participants
        : competition.audienceType === "COURSE"
          ? competition.course?._count.enrollments ?? 0
          : studentCount,
  }));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
            <Trophy className="size-6 text-primary" aria-hidden="true" />
            مسابقات من
          </h1>
          <p className="text-sm text-muted-foreground">
            مسابقات دوره‌های تخصیص‌یافته، مسابقات انتخابی و مسابقات سراسری ساخته‌شده توسط شما. داوری و
            مشاهده پاسخ‌ها فقط برای همین مسابقات مجاز است.
          </p>
        </div>
        <Button asChild variant="gradient">
          <Link href="/teacher/competitions/new">
            <Plus />
            ایجاد مسابقه
          </Link>
        </Button>
      </header>

      <CompetitionFilterBar
        courses={courses}
        groups={groupPairs.map((pair) => ({
          id: pair.groupId,
          label: `${pair.courseTitle} - ${pair.code}`,
        }))}
        values={{
          status,
          courseId: courseIdRaw,
          groupId: groupId ? String(groupId) : "",
          from: fromDate ? storageDateToJalaliString(fromDate) : "",
          to: toDate ? storageDateToJalaliString(toDate) : "",
          archived: archived ? "1" : "",
        }}
      />

      <CompetitionStaffList rows={rows} basePath="/teacher/competitions" showOrganizer={false} />

      <CompetitionPagination
        basePath="/teacher/competitions"
        page={competitionPageResult.page}
        totalPages={competitionPageResult.totalPages}
        total={competitionPageResult.total}
        pageSize={competitionPageResult.pageSize}
        query={{
          status: status === "ALL" ? "" : status,
          courseId: courseIdRaw,
          groupId: groupId ? String(groupId) : "",
          from: fromDate ? storageDateToJalaliString(fromDate) : "",
          to: toDate ? storageDateToJalaliString(toDate) : "",
          archived: archived ? "1" : "",
        }}
      />
    </div>
  );
}
