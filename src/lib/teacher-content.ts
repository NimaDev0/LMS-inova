/**
 * آپدیت ۱۹ — صفحه‌بندی سمت سرور پنل مدرس (دوره‌ها، هنرجویان، جلسات و جزوه‌ها)
 *
 * - دامنه دسترسی با شرط رابطه‌ای اعمال می‌شود: مدرس فقط دوره‌های تخصیص‌یافته
 *   خودش و محتوای آن‌ها را می‌بیند (بدون خواندن فهرست دوره‌ها و ساختن `in` بزرگ).
 * - تعداد کل با یک `count` و رکوردهای همان صفحه با `skip/take` خوانده می‌شوند؛
 *   هرگز همه رکوردها دریافت نمی‌شوند.
 * - فقط فیلدهای لازم `select` می‌شوند و اطلاعات وابسته (عنوان دوره/محتوا) در
 *   همان کوئری یا حداکثر یک کوئری گروهی می‌آید تا N+1 رخ ندهد.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { clampServerPage, serverTotalPages } from "@/lib/pagination";
import { courseGroupLabel, teacherGroupEnrollmentScope, teacherGroupSessionScope } from "@/lib/course-groups";

/** تعداد مورد در هر صفحه — طبق نیاز، ۱۰ */
export const TEACHER_CONTENT_PAGE_SIZE = 10;

export interface ServerPageResult<T> {
  items: T[];
  /** صفحه معتبر و محدودشده */
  page: number;
  total: number;
  totalPages: number;
}

/** شرط دامنه: دوره‌هایی که مدرس دست‌کم یک گروه در آن‌ها دارد */
export function teacherCourseScopeWhere(teacherId: number): Prisma.CourseWhereInput {
  return { teacherCourses: { some: { teacherId, groupId: { not: null } } } };
}

/** شرط دامنه: جلسه‌های گروه‌های تخصیص‌یافته به مدرس (نه کل دوره) */
export function teacherSessionScopeWhere(teacherId: number): Prisma.SessionWhereInput {
  return { course: teacherCourseScopeWhere(teacherId), ...teacherGroupSessionScope(teacherId) };
}

/** شرط دامنه: هنرجویان عضو گروه‌های تخصیص‌یافته به مدرس */
export function teacherStudentScopeWhere(teacherId: number): Prisma.UserWhereInput {
  return {
    role: "STUDENT",
    enrollments: { some: teacherGroupEnrollmentScope(teacherId) },
  };
}

// ---------------- دوره‌های من ----------------

export interface TeacherCourseRow {
  id: number;
  title: string;
  description: string;
  isActive: boolean;
  sessionCount: number;
  enrollmentCount: number;
}

export async function loadTeacherCoursesPage({
  teacherId,
  page,
}: {
  teacherId: number;
  page: number;
}): Promise<ServerPageResult<TeacherCourseRow>> {
  const where = teacherCourseScopeWhere(teacherId);
  const total = await db.course.count({ where });
  const totalPages = serverTotalPages(total, TEACHER_CONTENT_PAGE_SIZE);
  const current = clampServerPage(page, totalPages);

  const rows = await db.course.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (current - 1) * TEACHER_CONTENT_PAGE_SIZE,
    take: TEACHER_CONTENT_PAGE_SIZE,
    select: { id: true, title: true, description: true, isActive: true },
  });

  // آمار هر کارت فقط از گروه‌های همین مدرس (نه کل دوره)
  const courseIds = rows.map((course) => course.id);
  const groupRows = courseIds.length
    ? await db.courseGroup.findMany({
        where: { courseId: { in: courseIds }, teacherCourses: { some: { teacherId } } },
        select: { id: true, courseId: true },
      })
    : [];
  const groupIds = groupRows.map((group) => group.id);
  const [sessionGroups, enrollmentGroups] = await Promise.all([
    groupIds.length
      ? db.session.groupBy({
          by: ["groupId"],
          where: { groupId: { in: groupIds } },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    groupIds.length
      ? db.courseEnrollment.groupBy({
          by: ["groupId"],
          where: { groupId: { in: groupIds } },
          _count: { _all: true },
        })
      : Promise.resolve([]),
  ]);
  const courseByGroup = new Map(groupRows.map((group) => [group.id, group.courseId]));
  const sessionCount = new Map<number, number>();
  for (const group of sessionGroups) {
    const courseId = group.groupId ? courseByGroup.get(group.groupId) : null;
    if (courseId) sessionCount.set(courseId, (sessionCount.get(courseId) ?? 0) + group._count._all);
  }
  const enrollmentCount = new Map<number, number>();
  for (const group of enrollmentGroups) {
    const courseId = group.groupId ? courseByGroup.get(group.groupId) : null;
    if (courseId)
      enrollmentCount.set(courseId, (enrollmentCount.get(courseId) ?? 0) + group._count._all);
  }

  return {
    items: rows.map((course) => ({
      id: course.id,
      title: course.title,
      description: course.description,
      isActive: course.isActive,
      sessionCount: sessionCount.get(course.id) ?? 0,
      enrollmentCount: enrollmentCount.get(course.id) ?? 0,
    })),
    page: current,
    total,
    totalPages,
  };
}

// ---------------- هنرجویان من ----------------

export interface TeacherStudentRow {
  id: number;
  fullName: string;
  username: string;
  isActive: boolean;
  courses: string[];
}

export async function loadTeacherStudentsPage({
  teacherId,
  page,
}: {
  teacherId: number;
  page: number;
}): Promise<ServerPageResult<TeacherStudentRow>> {
  const where = teacherStudentScopeWhere(teacherId);
  const total = await db.user.count({ where });
  const totalPages = serverTotalPages(total, TEACHER_CONTENT_PAGE_SIZE);
  const current = clampServerPage(page, totalPages);

  const students = await db.user.findMany({
    where,
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
    skip: (current - 1) * TEACHER_CONTENT_PAGE_SIZE,
    take: TEACHER_CONTENT_PAGE_SIZE,
    // شماره تماس عمداً انتخاب نمی‌شود — مدرس به آن دسترسی ندارد
    select: { id: true, fullName: true, username: true, isActive: true },
  });

  const ids = students.map((student) => student.id);
  // عنوان دوره‌های همین صفحه در یک کوئری گروهی (بدون N+1)
  const enrollments = ids.length
    ? await db.courseEnrollment.findMany({
        where: {
          studentId: { in: ids },
          ...teacherGroupEnrollmentScope(teacherId),
        },
        select: {
          studentId: true,
          course: { select: { title: true } },
          group: { select: { code: true } },
        },
        orderBy: { courseId: "asc" },
      })
    : [];

  const courseTitles = new Map<number, string[]>();
  for (const enrollment of enrollments) {
    const list = courseTitles.get(enrollment.studentId) ?? [];
    list.push(courseGroupLabel(enrollment.course.title, enrollment.group?.code ?? null));
    courseTitles.set(enrollment.studentId, list);
  }

  return {
    items: students.map((student) => ({
      id: student.id,
      fullName: student.fullName,
      username: student.username,
      isActive: student.isActive,
      courses: courseTitles.get(student.id) ?? [],
    })),
    page: current,
    total,
    totalPages,
  };
}

// ---------------- جلسات و جزوه‌ها ----------------

export interface TeacherSessionRow {
  id: number;
  title: string;
  category: string | null;
  courseId: number;
  courseTitle: string;
  materialCount: number;
  /** آپدیت ۱۹ — تعداد جزوه (فایل) و ویدیو برای نمایش تفکیک‌شده */
  fileCount: number;
  videoCount: number;
  sortOrder: number;
}

/** شرط فیلتر دسته‌بندی: خود جلسه یا یکی از جزوه‌های آن */
export function teacherSessionCategoryWhere(
  teacherId: number,
  category: string | null
): Prisma.SessionWhereInput {
  const base = teacherSessionScopeWhere(teacherId);
  if (!category) return base;
  return {
    ...base,
    OR: [{ category }, { materials: { some: { category } } }],
  };
}

export async function loadTeacherSessionsPage({
  teacherId,
  page,
  category = null,
}: {
  teacherId: number;
  page: number;
  category?: string | null;
}): Promise<ServerPageResult<TeacherSessionRow>> {
  const where = teacherSessionCategoryWhere(teacherId, category);
  const total = await db.session.count({ where });
  const totalPages = serverTotalPages(total, TEACHER_CONTENT_PAGE_SIZE);
  const current = clampServerPage(page, totalPages);

  const rows = await db.session.findMany({
    where,
    orderBy: [{ courseId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    skip: (current - 1) * TEACHER_CONTENT_PAGE_SIZE,
    take: TEACHER_CONTENT_PAGE_SIZE,
    select: {
      id: true,
      title: true,
      category: true,
      sortOrder: true,
      courseId: true,
      course: { select: { title: true } },
      materials: { select: { type: true } },
    },
  });

  return {
    items: rows.map((session) => ({
      id: session.id,
      title: session.title,
      category: session.category,
      courseId: session.courseId,
      courseTitle: session.course.title,
      materialCount: session.materials.length,
      fileCount: session.materials.filter((m) => m.type !== "VIDEO_LINK").length,
      videoCount: session.materials.filter((m) => m.type === "VIDEO_LINK").length,
      sortOrder: session.sortOrder,
    })),
    page: current,
    total,
    totalPages,
  };
}

/**
 * دسته‌بندی‌های موجود برای فیلتر — یک کوئری برای جلسه‌ها و یک کوئری برای
 * جزوه‌ها (فقط ستون دسته‌بندی؛ نه فهرست محتوا).
 */
export async function loadTeacherContentCategories({
  teacherId,
}: {
  teacherId: number;
}): Promise<string[]> {
  const [sessionRows, materialRows] = await Promise.all([
    db.session.findMany({
      where: { ...teacherSessionScopeWhere(teacherId), category: { not: null } },
      distinct: ["category"],
      select: { category: true },
      orderBy: { category: "asc" },
    }),
    db.material.findMany({
      where: {
        category: { not: null },
        session: teacherSessionScopeWhere(teacherId),
      },
      distinct: ["category"],
      select: { category: true },
      orderBy: { category: "asc" },
    }),
  ]);

  const unique = new Set<string>();
  for (const row of [...sessionRows, ...materialRows]) {
    const value = row.category?.trim();
    if (value) unique.add(value);
  }
  return [...unique].sort((a, b) => a.localeCompare(b, "fa"));
}
