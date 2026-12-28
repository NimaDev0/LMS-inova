import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import {
  competitionAudienceIds,
  competitionPhase,
  loadCompetitionForStaff,
} from "@/lib/competitions";
import { ensureCompetitionScoresCurrent } from "@/lib/competition-schedule";
import { CompetitionManageView } from "@/components/competitions/competition-manage-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مدیریت مسابقه" };

export default async function AdminCompetitionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const admin = await requireAdmin();
  const { id } = await params;
  const competitionId = Number(id);
  if (!Number.isInteger(competitionId) || competitionId <= 0) notFound();

  const competition = await loadCompetitionForStaff(admin, competitionId);
  if (!competition) notFound();

  // ترمیم امتیاز مسابقه‌ای که داوری جاری دارد ولی ردیف امتیاز ندارد (فقط با اتصال فعال)
  await ensureCompetitionScoresCurrent(competition, admin);

  const now = new Date();
  const phase = competitionPhase(competition, now);
  const audienceCount = (await competitionAudienceIds(competition)).length;

  return (
    <div className="admin-page admin-contests">
      <Link
        href="/admin/competitions"
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
      >
        <ArrowRight className="size-3.5" />
        بازگشت به مدیریت مسابقات
      </Link>

      <CompetitionManageView
        competition={competition}
        phase={phase}
        serverNow={now.toISOString()}
        basePath="/admin/competitions"
        audienceCount={audienceCount}
      />
    </div>
  );
}
