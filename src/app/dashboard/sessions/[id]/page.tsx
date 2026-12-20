import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronLeft,
  FileText,
  Video,
  Download,
  Eye,
  ExternalLink,
  FolderOpen,
  FileQuestion,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireStudent } from "@/lib/guards";
import { EmptyState } from "@/components/shared/empty-state";
import { SessionMaterialCard } from "@/components/shared/session-material-card";
import { Button } from "@/components/ui/button";
import { formatFileSize, formatJalaliDate } from "@/lib/utils";
import { EXTENSION_LABELS, getFileExtension } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const sessionId = Number(id);
  if (!Number.isInteger(sessionId)) return { title: "جلسه" };
  const student = await requireStudent();
  const session = await db.session.findFirst({
    where: {
      id: sessionId,
      // فقط جلسه گروه خود هنرجو (جلسه بدون گروه برای سازگاری با داده قدیمی)
      OR: [
        { groupId: null },
        { group: { enrollments: { some: { studentId: student.id } } } },
      ],
      course: {
        isActive: true,
        enrollments: { some: { studentId: student.id } },
      },
    },
    select: { title: true },
  });
  return { title: session?.title ?? "جلسه" };
}

export default async function StudentSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const student = await requireStudent();
  const { id } = await params;
  const sessionId = Number(id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) notFound();

  // کنترل دسترسی زنجیره‌ای: جلسه ← دوره فعال ← ثبت‌نام هنرجو
  const session = await db.session.findFirst({
    where: {
      id: sessionId,
      OR: [
        { groupId: null },
        { group: { enrollments: { some: { studentId: student.id } } } },
      ],
      course: {
        isActive: true,
        enrollments: { some: { studentId: student.id } },
      },
    },
    include: {
      course: { select: { id: true, title: true } },
      materials: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!session) notFound();

  const files = session.materials.filter((m) => m.type === "FILE");
  const videos = session.materials.filter((m) => m.type === "VIDEO_LINK");

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-400">
        <Link href="/dashboard/courses" className="transition-colors hover:text-violet-600">
          دوره‌های من
        </Link>
        <ChevronLeft className="size-4" />
        <Link
          href={`/dashboard/courses/${session.course.id}`}
          className="transition-colors hover:text-violet-600"
        >
          {session.course.title}
        </Link>
        <ChevronLeft className="size-4" />
        <span className="text-slate-700">{session.title}</span>
      </nav>

      <header className="space-y-2">
        <h1 className="text-2xl font-extrabold text-slate-900">{session.title}</h1>
        {session.description ? (
          <p className="max-w-3xl text-sm leading-7 text-slate-500">{session.description}</p>
        ) : null}
      </header>

      {session.materials.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="هنوز محتوایی برای این جلسه منتشر نشده است"
          description="جزوه‌ها و ویدیوهای این جلسه به‌زودی در دسترس قرار می‌گیرند."
          className="min-h-56"
        />
      ) : (
        <div className="grid min-w-0 gap-6 xl:grid-cols-2">
          {/* فایل‌های آموزشی */}
          {files.length > 0 ? (
            <section className="min-w-0 space-y-3">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <FileText className="size-5 text-violet-500" />
                فایل‌های آموزشی
              </h2>
              <div className="min-w-0 space-y-3">
                {files.map((file) => {
                  const ext = getFileExtension(file.originalFileName ?? "");
                  const viewable =
                    file.mimeType?.startsWith("image/") || file.mimeType === "application/pdf";
                  const actionClass = "h-11 flex-1 basis-28 px-3 text-xs @md:h-10 @md:flex-none";
                  return (
                    <SessionMaterialCard
                      key={file.id}
                      kind="file"
                      title={file.title}
                      description={file.description}
                      category={file.category}
                      extension={ext}
                      meta={
                        <>
                          <span>{EXTENSION_LABELS[ext] ?? "فایل"}</span>
                          {file.fileSize ? <span>{formatFileSize(file.fileSize)}</span> : null}
                          <span>{formatJalaliDate(file.createdAt)}</span>
                        </>
                      }
                      actions={
                        <>
                          {viewable ? (
                            <Button asChild variant="outline" className={actionClass}>
                              <a
                                href={`/api/files/${file.id}?mode=inline`}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <Eye />
                                مشاهده
                              </a>
                            </Button>
                          ) : null}
                          <Button asChild variant="gradient" className={actionClass}>
                            <a href={`/api/files/${file.id}`}>
                              <Download />
                              دانلود
                            </a>
                          </Button>
                        </>
                      }
                    />
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* ویدیوهای آموزشی */}
          {videos.length > 0 ? (
            <section className="min-w-0 space-y-3">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Video className="size-5 text-blue-500" />
                ویدیوهای آموزشی
              </h2>
              <div className="min-w-0 space-y-3">
                {videos.map((video) => (
                  <SessionMaterialCard
                    key={video.id}
                    kind="video"
                    title={video.title}
                    description={video.description}
                    category={video.category}
                    meta={
                      <p dir="ltr" className="min-w-0 max-w-full break-all text-start">
                        {video.externalUrl}
                      </p>
                    }
                    actions={
                      <Button
                        asChild
                        variant="outline"
                        className="h-11 flex-1 basis-28 px-3 text-xs @md:h-10 @md:flex-none"
                      >
                        <a
                          href={video.externalUrl ?? "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink />
                          مشاهده ویدیو
                        </a>
                      </Button>
                    }
                  />
                ))}
              </div>
            </section>
          ) : null}

          {files.length === 0 && videos.length === 0 ? (
            <EmptyState
              icon={FileQuestion}
              title="محتوای این جلسه هنوز آماده نیست"
              description="به‌زودی جزوه‌ها و ویدیوها اینجا قرار می‌گیرند."
              className="min-h-56"
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
