import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardList } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { getCoursesWithStudents, getManagedCourseIds } from "@/lib/assignments";
import { AssignmentForm } from "@/components/assignments/assignment-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تکلیف جدید" };

export default async function AdminNewAssignmentPage() {
  const admin = await requireAdmin();
  const courseIds = await getManagedCourseIds(admin);
  const courses = await getCoursesWithStudents(courseIds);

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Link
          href="/admin/assignments"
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
          ایجاد تکلیف توسط مدیر برای هر دوره — با همان قواعد و کنترل‌های دسترسی مدرس
        </p>
      </header>

      <AssignmentForm
        mode="create"
        basePath="/admin/assignments"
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
    </div>
  );
}
