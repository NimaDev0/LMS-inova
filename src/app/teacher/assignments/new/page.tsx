import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardList } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { getCoursesWithStudents, getManagedCourseIds } from "@/lib/assignments";
import { AssignmentForm } from "@/components/assignments/assignment-form";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تکلیف جدید" };

export default async function NewAssignmentPage() {
  const teacher = await requireTeacher();
  const courseIds = await getManagedCourseIds(teacher);
  const courses = await getCoursesWithStudents(courseIds, teacher.id);

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Link
          href="/teacher/assignments"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-violet-600"
        >
          <ArrowRight className="size-3.5" />
          بازگشت به فهرست تکالیف
        </Link>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <ClipboardList className="size-6 text-violet-500" />
          ایجاد تکلیف جدید
        </h1>
        <p className="text-sm text-slate-500">
          زمان‌بندی انتشار، سقف امتیاز، مخاطبان و فایل‌های راهنما را تعیین کنید.
        </p>
      </header>

      {courses.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-bold text-slate-700">هنوز دوره‌ای به شما تخصیص نیافته است.</p>
          <p className="mt-1 text-xs text-slate-400">
            برای ایجاد تکلیف، مدیریت مرکز باید حداقل یک دوره به شما اختصاص دهد.
          </p>
        </Card>
      ) : (
        <AssignmentForm
          mode="create"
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
        />
      )}
    </div>
  );
}
