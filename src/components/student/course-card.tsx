import Link from "next/link";
import { ChevronLeft, Layers, UserRound } from "lucide-react";
import { CourseCover } from "@/components/course/course-cover";
import { excerpt, faNumber } from "@/lib/utils";

/** کارت دوره برای پنل هنرجو — کاور مشترک 16:9 در بالای کارت */
export function StudentCourseCard({
  course,
  index = 0,
  priority = false,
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
  priority?: boolean;
}) {
  return (
    <div
      style={{ "--i": index } as React.CSSProperties}
      className="student-course group card-lift rise"
    >
      <CourseCover
        courseId={course.id}
        coverImage={course.coverImage}
        alt={`کاور دوره ${course.title}`}
        priority={priority}
      >
        <span className="student-course-tag end-3">
          {faNumber(course.sessionsCount)} جلسه
        </span>
        {course.groupCode ? (
          <span className="student-course-tag start-3">
            گروه {course.groupCode}
          </span>
        ) : null}
      </CourseCover>

      <div className="flex flex-1 flex-col gap-2.5 p-4 sm:p-5">
        <h3
          className="line-clamp-2 break-words text-base font-bold leading-snug text-foreground"
          title={course.title}
        >
          {course.title}
        </h3>
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
          <UserRound className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">
            {course.teacherName ? `مدرس: ${course.teacherName}` : "مدرسی تخصیص داده نشده"}
          </span>
        </p>
        {course.description ? (
          <p className="line-clamp-2 min-h-[2.5rem] break-words text-sm leading-relaxed text-muted-foreground">
            {excerpt(course.description, 120)}
          </p>
        ) : (
          <p className="min-h-[2.5rem] text-xs text-muted-foreground">بدون توضیح</p>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            <Layers className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            {faNumber(course.sessionsCount)} جلسه آموزشی
          </span>
          <Link
            href={`/dashboard/courses/${course.id}`}
            className="student-course-link"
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
