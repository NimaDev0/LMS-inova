import type { Metadata } from "next";
import { requireStudent } from "@/lib/guards";
import { loadStudentCoursesChunk } from "@/lib/course-listing";
import { StudentCoursesGrid } from "./courses-grid";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "دوره‌های من" };

/**
 * آپدیت ۲۰ — بارگذاری تدریجی «دوره‌های من»
 *
 * بار اول فقط ۶ دوره و هر کلیک ۶ دوره بعدی. شرط «هنرجو در دوره ثبت‌نام شده و
 * دوره فعال است» در لودر سمت سرور اعمال می‌شود؛ هنرجو دوره دیگران را نمی‌بیند.
 */
export default async function StudentCoursesPage() {
  const student = await requireStudent();
  const initialCourses = await loadStudentCoursesChunk({ studentId: student.id });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-slate-900">دوره‌های من</h1>
        <p className="text-sm text-slate-500">
          فهرست دوره‌هایی که مدیریت مرکز به شما تخصیص داده است
        </p>
      </header>

      <StudentCoursesGrid initial={initialCourses} />
    </div>
  );
}
