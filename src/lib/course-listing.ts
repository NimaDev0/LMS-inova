/**
 * آپدیت ۲۰ — لودر «بارگذاری بیشتر» دوره‌ها (سمت سرور)
 *
 * - بار اول و هر درخواست بعدی فقط ۶ دوره با `skip/take` می‌خواند؛ رکوردهای قبلی
 *   هرگز دوباره دریافت نمی‌شوند.
 * - ترتیب پایدار `[{createdAt:"desc"},{id:"desc"}]` است تا در صفحه‌بندی skip/take
 *   هیچ رکوردی تکرار یا جا نیفتد.
 * - تعداد کل با یک `count` موازی خوانده می‌شود و شمارش جلسه/هنرجوی هر دوره در
 *   همان کوئری با `_count` می‌آید (بدون N+1 و بدون `include` کامل مدل).
 * - دامنه دسترسی مدرس و هنرجو در همین لودر (سمت سرور) اعمال می‌شود؛ کلاینت فقط
 *   شماره شروع و عبارت جست‌وجو می‌فرستد.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  COURSE_PAGE_SIZE,
  nextCourseOffset,
  normalizeCourseOffset,
  normalizeCourseQuery,
  type CourseChunk,
  type CourseListRow,
  type StudentCourseListRow,
} from "@/lib/course-listing-types";

export { COURSE_PAGE_SIZE } from "@/lib/course-listing-types";
export type {
  CourseChunk,
  CourseListRow,
  StudentCourseListRow,
} from "@/lib/course-listing-types";

/**
 * انتخاب دوره؛ برای مدرس فقط گروه‌های تخصیص‌یافته به خودش نمایش داده می‌شود
 * تا نشانگر «دوره - گروه» گروه دیگران را لو ندهد.
 */
function courseSelect(teacherId?: number) {
  return {
    id: true,
    title: true,
    description: true,
    isActive: true,
    groups: {
      where: teacherId ? { teacherCourses: { some: { teacherId } } } : {},
      orderBy: [{ letter: "asc" as const }, { term: "asc" as const }],
      select: { code: true },
    },
    _count: teacherId
      ? {
          select: {
            sessions: { where: { group: { teacherCourses: { some: { teacherId } } } } },
            enrollments: { where: { group: { teacherCourses: { some: { teacherId } } } } },
          },
        }
      : { select: { sessions: true, enrollments: true } },
  } satisfies Prisma.CourseSelect;
}

type CourseSelectResult = {
  id: number;
  title: string;
  description: string;
  isActive: boolean;
  groups: { code: string }[];
  _count: { sessions: number; enrollments: number };
};

function toCourseRow(course: CourseSelectResult): CourseListRow {
  return {
    id: course.id,
    title: course.title,
    description: course.description,
    isActive: course.isActive,
    sessionCount: course._count.sessions,
    enrollmentCount: course._count.enrollments,
    groupCodes: course.groups.map((group) => group.code),
  };
}

/** شرط جست‌وجوی سریع روی عنوان و توضیح دوره */
function courseSearchWhere(query: string): Prisma.CourseWhereInput {
  if (!query) return {};
  return { OR: [{ title: { contains: query } }, { description: { contains: query } }] };
}

async function loadCourseRows(input: {
  where: Prisma.CourseWhereInput;
  offset: number;
  teacherId?: number;
}): Promise<CourseChunk<CourseListRow>> {
  const offset = normalizeCourseOffset(input.offset);

  // شمارش کل و صفحه جاری از هم مستقل‌اند → موازی (۲ کوئری، نه N+1)
  const [total, rows] = await Promise.all([
    db.course.count({ where: input.where }),
    db.course.findMany({
      where: input.where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: offset,
      take: COURSE_PAGE_SIZE,
      select: courseSelect(input.teacherId),
    }),
  ]);

  const items = rows.map(toCourseRow);
  return {
    rows: items,
    total,
    nextOffset: nextCourseOffset(offset, items.length, total),
  };
}

/** پنل ادمین — همه دوره‌ها، با جست‌وجوی سمت سرور */
export function loadAdminCoursesChunk(
  options: { q?: string; offset?: number } = {}
): Promise<CourseChunk<CourseListRow>> {
  return loadCourseRows({
    where: courseSearchWhere(normalizeCourseQuery(options.q)),
    offset: options.offset ?? 0,
  });
}

/** پنل مدرس — فقط دوره‌های تخصیص‌یافته به همین مدرس */
export function loadTeacherCoursesChunk(input: {
  teacherId: number;
  offset?: number;
}): Promise<CourseChunk<CourseListRow>> {
  return loadCourseRows({
    where: { teacherCourses: { some: { teacherId: input.teacherId } } },
    offset: input.offset ?? 0,
    teacherId: input.teacherId,
  });
}

/** پنل هنرجو — فقط دوره‌های فعالی که هنرجو در آن‌ها ثبت‌نام شده است */
export async function loadStudentCoursesChunk(input: {
  studentId: number;
  offset?: number;
}): Promise<CourseChunk<StudentCourseListRow>> {
  const offset = normalizeCourseOffset(input.offset);
  const where: Prisma.CourseWhereInput = {
    isActive: true,
    enrollments: { some: { studentId: input.studentId } },
  };

  const [total, rows] = await Promise.all([
    db.course.count({ where }),
    db.course.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: offset,
      take: COURSE_PAGE_SIZE,
      select: {
        id: true,
        title: true,
        description: true,
        coverImage: true,
        enrollments: {
          where: { studentId: input.studentId },
          select: { groupId: true, group: { select: { code: true } } },
        },
        _count: { select: { sessions: true } },
      },
    }),
  ]);

  const items: StudentCourseListRow[] = rows.map((course) => ({
    id: course.id,
    title: course.title,
    description: course.description,
    coverImage: course.coverImage,
    sessionCount: course._count.sessions,
    groupId: course.enrollments[0]?.groupId ?? null,
    groupCode: course.enrollments[0]?.group?.code ?? null,
  }));

  return {
    rows: items,
    total,
    nextOffset: nextCourseOffset(offset, items.length, total),
  };
}
