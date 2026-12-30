import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/guards";
import { getReportCard } from "@/lib/report-card";
import { isPdfEngineAvailable } from "@/lib/pdf-browser";
import { CourseReportDetail } from "@/components/report-card/course-detail";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "کارنامه دوره" };

export default async function StudentCourseReportCardPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const student = await requireStudent();
  const { courseId } = await params;
  const id = Number(courseId);
  if (!Number.isInteger(id) || id <= 0) notFound();

  // کنترل دسترسی در همان کوئری: دوره باید متعلق به همین هنرجو باشد
  const report = await getReportCard(student.id, {
    courseId: id,
    withGrades: true,
    studentGroupOnly: true,
  });
  const course = report?.courses[0];
  if (!report || !course) notFound();

  return (
    <div className="student-page student-reports">
      <CourseReportDetail
        course={course}
        backHref="/dashboard/report-card"
        pdfHref={
          isPdfEngineAvailable() ? `/api/report-card/pdf?courseId=${course.id}` : null
        }
      />
    </div>
  );
}
