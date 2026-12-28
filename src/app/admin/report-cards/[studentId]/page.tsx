import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { findReportCardStudent, getReportCard } from "@/lib/report-card";
import { isPdfEngineAvailable } from "@/lib/pdf-browser";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ReportSummaryPanel, AchievementsCard } from "@/components/report-card/summary";
import { ReportCourseCard } from "@/components/report-card/course-card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "کارنامه هنرجو" };

export default async function AdminStudentReportCardPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  await requireAdmin();
  const { studentId } = await params;
  const id = Number(studentId);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const target = await findReportCardStudent(id);
  if (!target) notFound();

  const report = await getReportCard(id);
  if (!report) notFound();

  const pdfReady = isPdfEngineAvailable();

  return (
    <div className="admin-page admin-grades">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm" className="-ms-2">
          <Link href="/admin/report-cards">
            <GraduationCap />
            فهرست هنرجویان
          </Link>
        </Button>
        {!target.isActive ? (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-500">
            حساب این هنرجو غیرفعال است
          </span>
        ) : null}
      </div>

      <ReportSummaryPanel
        report={report}
        pdfHref={pdfReady ? `/api/report-card/pdf?studentId=${report.student.id}` : null}
      />

      {report.courses.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="این هنرجو در هیچ دوره‌ای ثبت‌نام نکرده است"
          description="پس از تخصیص دوره، کارنامه اختصاصی هر دوره در همین صفحه ساخته می‌شود."
        />
      ) : (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-foreground sm:text-lg">
            کارنامه اختصاصی هر دوره
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
            {report.courses.map((course) => (
              <ReportCourseCard
                key={course.id}
                course={course}
                detailsHref={`/admin/report-cards/${report.student.id}/${course.id}`}
                pdfHref={
                  pdfReady
                    ? `/api/report-card/pdf?studentId=${report.student.id}&courseId=${course.id}`
                    : null
                }
              />
            ))}
          </div>
        </section>
      )}

      <AchievementsCard report={report} />
    </div>
  );
}
