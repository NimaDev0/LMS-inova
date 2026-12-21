import type { Metadata } from "next";
import { GraduationCap } from "lucide-react";
import { requireStudent } from "@/lib/guards";
import { getReportCard } from "@/lib/report-card";
import { isPdfEngineAvailable } from "@/lib/pdf-browser";
import { EmptyState } from "@/components/shared/empty-state";
import { ReportSummaryPanel, AchievementsCard } from "@/components/report-card/summary";
import { ReportCourseCard } from "@/components/report-card/course-card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "کارنامه" };

export default async function StudentReportCardPage() {
  const student = await requireStudent();
  const report = await getReportCard(student.id);
  const pdfReady = isPdfEngineAvailable();

  if (!report) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="کارنامه در دسترس نیست"
        description="حساب شما یافت نشد. لطفاً دوباره وارد شوید."
      />
    );
  }

  return (
    <div className="space-y-7">
      <ReportSummaryPanel
        report={report}
        pdfHref={pdfReady ? "/api/report-card/pdf" : null}
      />

      {report.courses.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="هنوز در دوره‌ای ثبت‌نام نکرده‌اید"
          description="پس از تخصیص دوره توسط مدیریت، کارنامه اختصاصی هر دوره این‌جا ساخته می‌شود. کارنامه شما در هر مرحله قابل مشاهده باقی می‌ماند."
        />
      ) : (
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-1.5 sm:gap-2">
            <h2 className="text-base font-bold text-foreground sm:text-lg">
              کارنامه اختصاصی هر دوره
            </h2>
            <p className="min-w-0 text-[11px] leading-relaxed text-muted-foreground">
              خلاصه هر دوره این‌جاست؛ جزئیات نمرات و بازخوردها در صفحه همان دوره بارگذاری
              می‌شود.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
            {report.courses.map((course) => (
              <ReportCourseCard
                key={course.id}
                course={course}
                detailsHref={`/dashboard/report-card/${course.id}`}
                pdfHref={pdfReady ? `/api/report-card/pdf?courseId=${course.id}` : null}
              />
            ))}
          </div>
        </section>
      )}

      <AchievementsCard report={report} />
    </div>
  );
}
