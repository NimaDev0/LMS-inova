import type { Metadata } from "next";
import { requireTeacher } from "@/lib/guards";
import { loadTeacherCoursesChunk } from "@/lib/course-listing";
import { faNumber } from "@/lib/utils";
import { TeacherCoursesList } from "./courses-list";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "دوره‌های من" };

/**
 * آپدیت ۲۰ — بارگذاری تدریجی دوره‌های مدرس
 *
 * بار اول فقط ۶ دوره از دیتابیس خوانده می‌شود؛ هر کلیک «بارگذاری بیشتر» ۶ دوره
 * بعدی را اضافه می‌کند. دامنه «دوره‌های همین مدرس» در لودر سمت سرور اعمال
 * می‌شود (رابطه `teacherCourses`)، بنابراین دسترسی در سرور کنترل می‌شود.
 */
export default async function TeacherCoursesPage() {
  const teacher = await requireTeacher();
  const initialCourses = await loadTeacherCoursesChunk({ teacherId: teacher.id });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-foreground">دوره‌های من</h1>
        <p className="text-sm text-muted-foreground">
          دوره‌هایی که مدیریت مرکز به شما تخصیص داده است
          {initialCourses.total > 0 ? ` (${faNumber(initialCourses.total)} دوره)` : ""}
        </p>
      </header>

      <TeacherCoursesList initial={initialCourses} />
    </div>
  );
}
