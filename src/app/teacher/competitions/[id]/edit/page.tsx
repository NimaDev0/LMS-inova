import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Pencil } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import {
  competitionAllowedExtensions,
  competitionFormCourses,
  competitionPhase,
  loadCompetitionForStaff,
} from "@/lib/competitions";
import { CompetitionForm } from "@/components/competitions/competition-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ویرایش مسابقه" };

export default async function TeacherEditCompetitionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const teacher = await requireTeacher();
  const { id } = await params;
  const competitionId = Number(id);
  if (!Number.isInteger(competitionId) || competitionId <= 0) notFound();

  const competition = await loadCompetitionForStaff(teacher, competitionId);
  if (!competition) notFound();

  const courses = await competitionFormCourses(teacher);
  const phase = competitionPhase(competition);
  const scheduleLocked = phase === "ACTIVE" || phase === "COMPLETED";

  return (
    <div className="space-y-5">
      <Link
        href={`/teacher/competitions/${competition.id}`}
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
      >
        <ArrowRight className="size-3.5" />
        بازگشت به مسابقه
      </Link>

      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <Pencil className="size-6 text-primary" aria-hidden="true" />
          ویرایش مسابقه
        </h1>
        {scheduleLocked ? (
          <p className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs leading-relaxed text-amber-800">
            این مسابقه شروع شده است؛ تغییر زمان شروع و پایان فقط توسط مدیر سامانه و با ثبت در تاریخچه
            امکان‌پذیر است. سایر اطلاعات قابل ویرایش است.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            پیش از شروع مسابقه می‌توانید تمام اطلاعات و زمان‌بندی را تغییر دهید.
          </p>
        )}
      </header>

      <CompetitionForm
        mode="edit"
        competitionId={competition.id}
        submitUrl={`/api/competitions/${competition.id}`}
        successRedirect="/teacher/competitions/{id}"
        courses={courses.map((course) => ({
          id: course.id,
          title: course.title,
          students: course.enrollments.map((enrollment) => enrollment.student),
          groups: course.groups.map((group) => ({
            id: group.id,
            code: group.code,
            students: group.enrollments.map((enrollment) => enrollment.student),
          })),
        }))}
        initial={{
          title: competition.title,
          description: competition.description,
          rules: competition.rules,
          audienceType: competition.audienceType,
          courseId: competition.courseId,
          groupId: competition.groupId,
          startsAt: competition.startsAt.toISOString(),
          endsAt: competition.endsAt.toISOString(),
          resultsAt: competition.resultsAt?.toISOString() ?? null,
          maxFileSizeMb: competition.maxFileSizeMb,
          allowedExtensions: competitionAllowedExtensions(competition.allowedExtensions),
          maxScore: competition.maxScore,
          gamificationEnabled: competition.gamificationEnabled,
          isActive: competition.isActive,
          studentIds: competition.participants.map((p) => p.student.id),
        }}
      />
    </div>
  );
}
