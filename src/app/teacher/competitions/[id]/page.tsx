import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import {
  competitionAudienceIds,
  competitionPhase,
  loadCompetitionForStaff,
} from "@/lib/competitions";
import { ensureCompetitionScoresCurrent } from "@/lib/competition-schedule";
import { CompetitionManageView } from "@/components/competitions/competition-manage-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مدیریت مسابقه" };

export default async function TeacherCompetitionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const teacher = await requireTeacher();
  const { id } = await params;
  const competitionId = Number(id);
  if (!Number.isInteger(competitionId) || competitionId <= 0) notFound();

  // فقط مسابقات خود مدرس؛ مسابقه دیگران → 404
  const competition = await loadCompetitionForStaff(teacher, competitionId);
  if (!competition) notFound();

  // ترمیم امتیاز مسابقه‌ای که داوری جاری دارد ولی ردیف امتیاز ندارد (فقط با اتصال فعال)
  await ensureCompetitionScoresCurrent(competition, teacher);

  const now = new Date();
  const phase = competitionPhase(competition, now);
  const audienceCount = (await competitionAudienceIds(competition)).length;

  return (
    <div className="teacher-page teacher-contests">
      <Link
        href="/teacher/competitions"
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
      >
        <ArrowRight className="size-3.5" />
        بازگشت به مسابقات من
      </Link>

      <CompetitionManageView
        competition={competition}
        phase={phase}
        serverNow={now.toISOString()}
        basePath="/teacher/competitions"
        audienceCount={audienceCount}
      />
    </div>
  );
}
