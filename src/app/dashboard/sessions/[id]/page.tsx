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
        />
      ) : (
        <div className="grid gap-8 lg:grid-cols-2">
          {/* فایل‌های آموزشی */}
          {files.length > 0 ? (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <FileText className="size-5 text-violet-500" />
                فایل‌های آموزشی
              </h2>
              <div className="space-y-3">
                {files.map((file) => {
                  const ext = getFileExtension(file.originalFileName ?? "");
                  const viewable =
                    file.mimeType?.startsWith("image/") || file.mimeType === "application/pdf";
                  return (
                    <div
                      key={file.id}
                      className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-soft transition-all hover:border-violet-200"
                    >
                      <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                        <FileText className="size-5" />
                        <span className="mt-0.5 text-[9px] font-extrabold uppercase">
                          {ext || "file"}
                        </span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-bold text-slate-800">{file.title}</h3>
                        {file.description ? (
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {file.description}
                          </p>
                        ) : null}
                        <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400">
                          <span>{EXTENSION_LABELS[ext] ?? "فایل"}</span>
                          {file.fileSize ? <span>{formatFileSize(file.fileSize)}</span> : null}
                          <span>{formatJalaliDate(file.createdAt)}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col gap-1.5">
                        {viewable ? (
                          <a
                            href={`/api/files/${file.id}?mode=inline`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:bg-secondary/60"
                          >
                            <Eye className="size-3.5" />
                            مشاهده
                          </a>
                        ) : null}
                        <a
                          href={`/api/files/${file.id}`}
                          className="flex items-center justify-center gap-1.5 rounded-lg bg-brand-gradient px-3 py-1.5 text-xs font-bold text-white transition-opacity hover:opacity-90"
                        >
                          <Download className="size-3.5" />
                          دانلود
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* ویدیوهای آموزشی */}
          {videos.length > 0 ? (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Video className="size-5 text-blue-500" />
                ویدیوهای آموزشی
              </h2>
              <div className="space-y-3">
                {videos.map((video) => (
                  <a
                    key={video.id}
                    href={video.externalUrl ?? "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-soft transition-all hover:border-blue-200 hover:shadow-soft-lg"
                  >
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white">
                      <Video className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-bold text-slate-800">{video.title}</h3>
                      {video.description ? (
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {video.description}
                        </p>
                      ) : null}
                      <p
                        dir="ltr"
                        className="mt-1 truncate text-start text-[11px] text-slate-400"
                      >
                        {video.externalUrl}
                      </p>
                    </div>
                    <ExternalLink className="size-5 shrink-0 text-slate-300 transition-colors group-hover:text-blue-500" />
                  </a>
                ))}
              </div>
            </section>
          ) : null}

          {files.length === 0 && videos.length === 0 ? (
            <EmptyState
              icon={FileQuestion}
              title="محتوای این جلسه هنوز آماده نیست"
              description="به‌زودی جزوه‌ها و ویدیوها اینجا قرار می‌گیرند."
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
