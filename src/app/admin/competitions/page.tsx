import type { Metadata } from "next";
import Link from "next/link";
import { Crown, Plus, Trophy } from "lucide-react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/guards";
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
export const metadata: Metadata = { title: "مدیریت مسابقات" };

function single(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function AdminCompetitionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAdmin();
  const params = await searchParams;

  const status = single(params.status) || "ALL";
  const courseIdRaw = single(params.courseId);
  const organizerIdRaw = single(params.organizerId);
  const fromRaw = single(params.from);
  const toRaw = single(params.to);
  const archived = single(params.archived) === "1";
  const requestedPage = competitionPageFromParam(params.page);

  const courseId = Number(courseIdRaw) || undefined;
  const groupIdRaw = single(params.groupId);
  const groupIdCandidate = Number(groupIdRaw) || undefined;
  const organizerId = Number(organizerIdRaw) || undefined;
  // فیلتر تاریخ با تقویم شمسی؛ مقدار ورودی هم شمسی و هم میلادی پذیرفته می‌شود
  const fromDate = fromRaw ? parseDateFilterValue(fromRaw) : null;
  const toDate = toRaw ? parseDateFilterValue(toRaw) : null;
  const from = fromDate ?? undefined;
  const to = toDate ? endOfTehranDay(toDate) : undefined;

  // اصلاح وضعیت مسابقاتی که زمان پایانشان گذشته ولی هنوز نهایی نشده‌اند (حداکثر هر ۱۰ ثانیه)
  await refreshCompetitionStatuses();

  const groupRows = await db.courseGroup.findMany({
    where: courseId ? { courseId } : {},
    orderBy: [{ courseId: "asc" }, { letter: "asc" }, { term: "asc" }],
    select: { id: true, code: true, course: { select: { title: true } } },
  });
  const groupId =
    groupIdCandidate && groupRows.some((group) => group.id === groupIdCandidate)
      ? groupIdCandidate
      : undefined;

  const [competitionPageResult, courses, teachers, studentCount] = await Promise.all([
    listStaffCompetitionsPage(
      user,
      {
      status,
      courseId,
      groupId,
      organizerId,
      from,
      to,
        includeArchived: archived,
      },
      { page: requestedPage }
    ),
    db.course.findMany({ orderBy: { title: "asc" }, select: { id: true, title: true } }),
    db.user.findMany({
      where: { role: { in: ["TEACHER", "ADMIN"] } },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
    db.user.count({ where: { role: "STUDENT", isActive: true } }),
  ]);
  const competitions = competitionPageResult.items;

  const now = new Date();

  // اعلان‌های زمان‌محور برای مخاطبان مجاز (فقط چند مسابقه نزدیک)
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
            مدیریت مسابقات
          </h1>
          <p className="text-sm text-muted-foreground">
            مشاهده، ایجاد، داوری و مدیریت تمام مسابقات سامانه — شامل مسابقات ساخته‌شده توسط
            مدرس‌ها.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/admin/competitions/leaderboard">
              <Crown />
              لیدربورد و تاریخچه
            </Link>
          </Button>
          <Button asChild variant="gradient">
            <Link href="/admin/competitions/new">
              <Plus />
              ایجاد مسابقه
            </Link>
          </Button>
        </div>
      </header>

      <CompetitionFilterBar
        courses={courses}
        groups={groupRows.map((group) => ({
          id: group.id,
          label: `${group.course.title} - ${group.code}`,
        }))}
        organizers={teachers.map((t) => ({ id: t.id, title: t.fullName }))}
        values={{
          status,
          courseId: courseIdRaw,
          groupId: groupId ? String(groupId) : "",
          organizerId: organizerIdRaw,
          from: fromDate ? storageDateToJalaliString(fromDate) : "",
          to: toDate ? storageDateToJalaliString(toDate) : "",
          archived: archived ? "1" : "",
        }}
      />

      <CompetitionStaffList rows={rows} basePath="/admin/competitions" showOrganizer />

      <CompetitionPagination
        basePath="/admin/competitions"
        page={competitionPageResult.page}
        totalPages={competitionPageResult.totalPages}
        total={competitionPageResult.total}
        pageSize={competitionPageResult.pageSize}
        query={{
          status: status === "ALL" ? "" : status,
          courseId: courseIdRaw,
          groupId: groupId ? String(groupId) : "",
          organizerId: organizerIdRaw,
          from: fromDate ? storageDateToJalaliString(fromDate) : "",
          to: toDate ? storageDateToJalaliString(toDate) : "",
          archived: archived ? "1" : "",
        }}
      />
    </div>
  );
}
