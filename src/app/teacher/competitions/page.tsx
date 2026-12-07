import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Trophy } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import {
  competitionPhase,
  listStaffCompetitions,
  syncCompetitionNotifications,
} from "@/lib/competitions";
import { CompetitionFilterBar } from "@/components/competitions/filter-bar";
import {
  CompetitionStaffList,
  type StaffCompetitionRow,
} from "@/components/competitions/staff-list";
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

  const courseId = Number(courseIdRaw) || undefined;
  const fromDate = fromRaw ? parseDateFilterValue(fromRaw) : null;
  const toDate = toRaw ? parseDateFilterValue(toRaw) : null;
  const from = fromDate ?? undefined;
  const to = toDate ? endOfTehranDay(toDate) : undefined;

  const [competitions, courses, studentCount] = await Promise.all([
    listStaffCompetitions(teacher, {
      status,
      courseId,
      from,
      to,
      includeArchived: archived,
    }),
    db.course.findMany({
      where: { teacherCourses: { some: { teacherId: teacher.id } } },
      orderBy: { title: "asc" },
      select: { id: true, title: true },
    }),
    db.user.count({ where: { role: "STUDENT", isActive: true } }),
  ]);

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
    courseTitle: competition.course?.title ?? null,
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
        values={{
          status,
          courseId: courseIdRaw,
          from: fromDate ? storageDateToJalaliString(fromDate) : "",
          to: toDate ? storageDateToJalaliString(toDate) : "",
          archived: archived ? "1" : "",
        }}
      />

      <CompetitionStaffList rows={rows} basePath="/teacher/competitions" showOrganizer={false} />
    </div>
  );
}
