import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { isTeacherOfGroup } from "@/lib/course-groups";
import { getMaxUploadBytes } from "@/lib/validation";
import type { MaterialItem } from "@/components/course-management/materials-ui";
import { SessionContentPanel } from "@/components/course-management/session-content-panel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "محتوای جلسه" };

export default async function TeacherSessionMaterialsPage({
  params,
}: {
  params: Promise<{ id: string; sessionId: string }>;
}) {
  const teacher = await requireTeacher();
  const { id, sessionId: rawSessionId } = await params;
  const courseId = Number(id);
  const sessionId = Number(rawSessionId);
  if (!Number.isInteger(courseId) || !Number.isInteger(sessionId) || courseId <= 0 || sessionId <= 0) {
    notFound();
  }

  // کنترل دسترسی زنجیره‌ای: جلسه ← دوره ← تخصیص به این مدرس
  const [course, session] = await Promise.all([
    db.course.findFirst({
      where: {
        id: courseId,
        teacherCourses: { some: { teacherId: teacher.id } },
      },
      select: { id: true, title: true },
    }),
    db.session.findUnique({
      where: { id: sessionId },
      include: { materials: { orderBy: { createdAt: "asc" } } },
    }),
  ]);

  if (!course || !session || session.courseId !== courseId) notFound();
  if (session.groupId && !(await isTeacherOfGroup(teacher.id, courseId, session.groupId))) notFound();

  const maxMb = Math.floor(getMaxUploadBytes() / (1024 * 1024));
  const materials: MaterialItem[] = session.materials.map((m) => ({
    id: m.id,
    title: m.title,
    description: m.description,
    category: m.category,
    type: m.type,
    originalFileName: m.originalFileName,
    externalUrl: m.externalUrl,
    fileSize: m.fileSize,
    mimeType: m.mimeType,
    createdAt: m.createdAt.toISOString(),
  }));

  return (
    <div className="teacher-page teacher-courses">
      <nav className="panel-crumbs" aria-label="مسیر صفحه">
        <Link href="/teacher/courses">دوره‌های من</Link>
        <Link href={`/teacher/courses/${course.id}`}>
          <ChevronLeft aria-hidden="true" />
          {course.title}
        </Link>
        <Link href={`/teacher/courses/${course.id}/sessions`}>
          <ChevronLeft aria-hidden="true" />
          جلسات
        </Link>
        <span aria-current="page">
          <ChevronLeft aria-hidden="true" />
          {session.title}
        </span>
      </nav>

      <header className="teacher-heading space-y-2">
        <h1>{session.title}</h1>
        {session.description ? (
          <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {session.description}
          </p>
        ) : null}
      </header>

      <SessionContentPanel sessionId={session.id} maxMb={maxMb} materials={materials} />
    </div>
  );
}
