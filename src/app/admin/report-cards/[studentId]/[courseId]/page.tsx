import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/guards";
import { getReportCard } from "@/lib/report-card";
import { isPdfEngineAvailable } from "@/lib/pdf-browser";
import { CourseReportDetail } from "@/components/report-card/course-detail";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "کارنامه دوره هنرجو" };

export default async function AdminStudentCourseReportCardPage({
  params,
}: {
  params: Promise<{ studentId: string; courseId: string }>;
}) {
  await requireAdmin();
  const { studentId, courseId } = await params;
  const id = Number(studentId);
  const course = Number(courseId);
  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(course) || course <= 0) {
    notFound();
  }

  const report = await getReportCard(id, { courseId: course, withGrades: true });
  const row = report?.courses[0];
  if (!report || !row) notFound();

  return (
    <div className="admin-page admin-grades">
      <CourseReportDetail
        course={row}
        backHref={`/admin/report-cards/${report.student.id}`}
        pdfHref={
          isPdfEngineAvailable()
            ? `/api/report-card/pdf?studentId=${report.student.id}&courseId=${row.id}`
            : null
        }
      />
    </div>
  );
}
