import type { Metadata } from "next";
import { BookOpen } from "lucide-react";
import { db } from "@/lib/db";
import { requireStudent } from "@/lib/guards";
import { EmptyState } from "@/components/shared/empty-state";
import { StudentCourseCard } from "@/components/student/course-card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "دوره‌های من" };

export default async function StudentCoursesPage() {
  const student = await requireStudent();

  const courses = await db.course.findMany({
    where: {
      isActive: true,
      enrollments: { some: { studentId: student.id } },
    },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { sessions: true } } },
  });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-slate-900">دوره‌های من</h1>
        <p className="text-sm text-slate-500">
          فهرست دوره‌هایی که مدیریت مرکز به شما تخصیص داده است
        </p>
      </header>

      {courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="هنوز دوره‌ای به شما تخصیص نیافته است"
          description="به‌محض ثبت‌نام شما در دوره‌ها، این‌جا نمایش داده می‌شوند."
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <StudentCourseCard
              key={course.id}
              course={{
                id: course.id,
                title: course.title,
                description: course.description,
                coverImage: course.coverImage,
                sessionsCount: course._count.sessions,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
