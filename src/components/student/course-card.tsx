import Link from "next/link";
import { BookOpen, ChevronLeft, Layers, UserRound } from "lucide-react";
import { excerpt, faNumber } from "@/lib/utils";

/** کارت دوره برای پنل هنرجو */
export function StudentCourseCard({
  course,
  index = 0,
}: {
  course: {
    id: number;
    title: string;
    description: string;
    coverImage: string | null;
    sessionsCount: number;
    groupCode?: string | null;
    teacherName?: string | null;
  };
  index?: number;
}) {
  return (
    <div
      style={{ "--i": index } as React.CSSProperties}
      className="rise neu-raised card-lift group flex flex-col overflow-hidden rounded-2xl"
    >
      <div className="relative flex h-32 items-center justify-center overflow-hidden bg-brand-gradient">
        <div className="absolute inset-0 bg-dots opacity-80" aria-hidden="true" />
        <div
          className="absolute -bottom-10 -start-6 size-28 rounded-full bg-white/20 blur-2xl transition-transform duration-300 group-hover:scale-125"
          aria-hidden="true"
        />
        {course.coverImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/covers/${course.id}`}
            alt={`کاور دوره ${course.title}`}
            className="h-full w-full object-cover"
          />
        ) : (
          <BookOpen
            className="size-11 text-white/85 transition-transform duration-300 ease-[var(--ease-out)] group-hover:-rotate-6 group-hover:scale-110"
            aria-hidden="true"
          />
        )}
        <span className="absolute end-3 top-3 rounded-full bg-black/25 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur">
          {faNumber(course.sessionsCount)} جلسه
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <h3 className="break-words text-[15px] font-bold leading-snug text-foreground">
          {course.title}
          {course.groupCode ? (
            <span className="ms-1.5 rounded-full bg-blue-50 px-2 py-0.5 align-middle text-[11px] font-bold text-blue-700">
              {course.groupCode}
            </span>
          ) : null}
        </h3>
        {course.teacherName ? (
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            <UserRound className="size-3.5 text-primary" aria-hidden="true" />
            مدرس: {course.teacherName}
          </p>
        ) : null}
        {course.description ? (
          <p className="break-words text-xs leading-relaxed text-muted-foreground">
            {excerpt(course.description, 96)}
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            <Layers className="size-3.5 text-primary" aria-hidden="true" />
            {faNumber(course.sessionsCount)} جلسه آموزشی
          </span>
          <Link
            href={`/dashboard/courses/${course.id}`}
            className="flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-accent-foreground transition-[background-color,transform] duration-150 hover:bg-accent/80 active:scale-[0.97]"
          >
            مشاهده دوره
            <ChevronLeft
              className="size-4 transition-transform duration-150 group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
    </div>
  );
}
