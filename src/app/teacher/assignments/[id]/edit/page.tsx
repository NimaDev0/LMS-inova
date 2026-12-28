import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Pencil } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import {
  getCoursesWithStudents,
  getManagedCourseIds,
  loadAssignmentForStaff,
} from "@/lib/assignments";
import { AssignmentForm } from "@/components/assignments/assignment-form";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ویرایش تکلیف" };

export default async function EditAssignmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const teacher = await requireTeacher();
  const { id } = await params;
  const assignmentId = Number(id);
  if (!Number.isInteger(assignmentId) || assignmentId <= 0) notFound();

  const assignment = await loadAssignmentForStaff(teacher, assignmentId);
  if (!assignment) notFound();

  if (assignment.isArchived) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm font-bold text-secondary-foreground">تکلیف آرشیوشده قابل ویرایش نیست.</p>
        <p className="mt-1 text-xs text-muted-foreground">
          ابتدا از صفحه جزئیات، تکلیف را بازیابی کنید.
        </p>
        <Link
          href={`/teacher/assignments/${assignment.id}`}
          className="mt-4 inline-block text-xs font-semibold text-primary hover:underline"
        >
          بازگشت به جزئیات تکلیف
        </Link>
      </Card>
    );
  }

  const courseIds = await getManagedCourseIds(teacher);
  const courses = await getCoursesWithStudents(courseIds, teacher.id);

  return (
    <div className="teacher-page teacher-work">
      <header className="teacher-heading space-y-2">
        <Link
          href={`/teacher/assignments/${assignment.id}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
        >
          <ArrowRight className="size-3.5" />
          بازگشت به جزئیات تکلیف
        </Link>
        <h1>
          <Pencil aria-hidden="true" />
          ویرایش تکلیف
        </h1>
        <p className="text-sm text-muted-foreground">{assignment.title}</p>
      </header>

      <AssignmentForm
        mode="edit"
        basePath="/teacher/assignments"
        courses={courses.map((course) => ({
          id: course.id,
          title: course.title,
          groups: course.groups.map((group) => ({
            id: group.id,
            code: group.code,
            isActive: group.isActive,
          })),
          students: course.enrollments.map((enrollment) => ({
            id: enrollment.student.id,
            fullName: enrollment.student.fullName,
            groupId: enrollment.groupId,
          })),
        }))}
        initial={{
          id: assignment.id,
          title: assignment.title,
          description: assignment.description,
          courseId: assignment.courseId,
          groupId: assignment.groupId,
          maxScore: assignment.maxScore,
          publishedAt: assignment.publishedAt.toISOString(),
          dueAt: assignment.dueAt.toISOString(),
          allowLate: assignment.allowLate,
          audienceAll: assignment.audienceAll,
          isActive: assignment.isActive,
          recipientIds: assignment.recipients.map((r) => r.studentId),
        }}
      />
    </div>
  );
}
