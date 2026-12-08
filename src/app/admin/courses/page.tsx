import type { Metadata } from "next";
import { loadAdminCoursesChunk } from "@/lib/course-listing";
import { CreateCourseDialog } from "./course-dialogs";
import { AdminCoursesGrid } from "./courses-grid";

export const metadata: Metadata = { title: "مدیریت دوره‌ها" };
export const dynamic = "force-dynamic";

/**
 * آپدیت ۲۰ — بارگذاری اولیه فقط ۶ دوره
 *
 * پیش‌تر همه دوره‌ها با شمارش جلسه/هنرجو یک‌جا خوانده می‌شد؛ اکنون صفحهٔ نخست با
 * `skip/take` می‌آید و بقیه با دکمه «بارگذاری بیشتر» یا جست‌وجوی سمت سرور.
 */
export default async function AdminCoursesPage() {
  const initialCourses = await loadAdminCoursesChunk();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-slate-900">مدیریت دوره‌ها</h1>
          <p className="text-sm text-slate-500">
            ساخت دوره‌ها، تنظیم جلسات و اختصاص آن‌ها به هنرجویان
          </p>
        </div>
        <CreateCourseDialog />
      </header>

      <AdminCoursesGrid initial={initialCourses} />
    </div>
  );
}
