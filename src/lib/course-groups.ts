/**
 * گروه‌های دوره (ترم‌ها) — ساخت کد، برچسب فارسی و لودر سمت سرور.
 *
 * قواعد:
 *  - code = یک حرف A-Z + شماره ترم اختیاری (A، A1، B2).
 *  - (courseId, code) یکتاست؛ A و A1 دو گروه جدا هستند.
 *  - عنوان دوره مشترک است؛ فقط همین عنوان/توضیحات/کاور بین گروه‌ها مشترک‌اند.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { GROUP_LETTERS } from "@/lib/validation";

export { GROUP_LETTERS };

/** ساخت کد یکدست گروه از حرف و ترم اختیاری */
export function buildGroupCode(letter: string, term: number | null): string {
  const normalized = String(letter ?? "")
    .trim()
    .toUpperCase();
  if (!/^[A-Z]$/.test(normalized)) return "";
  return term && term > 0 ? `${normalized}${term}` : normalized;
}

/** تجزیه کد گروه به حرف و ترم — برای ورودی متنی یا مهاجرت */
export function parseGroupCode(code: string): { letter: string; term: number | null } | null {
  const match = /^([A-Za-z])(\d{1,2})?$/.exec(String(code ?? "").trim());
  if (!match) return null;
  const letter = match[1]!.toUpperCase();
  const term = match[2] ? Number(match[2]) : null;
  if (term !== null && (term < 1 || term > 99)) return null;
  return { letter, term };
}

/** نمایش ترکیبی نام دوره و گروه: «طراحی وب - A2» */
export function courseGroupLabel(courseTitle: string, code: string | null | undefined): string {
  return code ? `${courseTitle} - ${code}` : courseTitle;
}

/** تبدیل ورودی فرم به شماره ترم؛ مقدار خالی یعنی بدون ترم */
export function parseTermInput(value: FormDataEntryValue | null | undefined): number | null {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) ? parsed : Number.NaN;
}

export interface CourseGroupRow {
  id: number;
  courseId: number;
  letter: string;
  term: number | null;
  code: string;
  sessionMinutes: number;
  totalSessions: number | null;
  isActive: boolean;
  enrollmentCount: number;
  sessionCount: number;
  assignmentCount: number;
  teacherIds: number[];
  teacherNames: string[];
}

/**
 * فهرست گروه‌های یک دوره با شمارش‌های لازم.
 * دو کوئری موازی (گروه‌ها + مدرسان)؛ بدون N+1.
 */
export async function loadCourseGroups(courseId: number): Promise<CourseGroupRow[]> {
  const [groups, teachers] = await Promise.all([
    db.courseGroup.findMany({
      where: { courseId },
      orderBy: [{ letter: "asc" }, { term: "asc" }, { code: "asc" }],
      select: {
        id: true,
        courseId: true,
        letter: true,
        term: true,
        code: true,
        sessionMinutes: true,
        totalSessions: true,
        isActive: true,
        _count: {
          select: { enrollments: true, sessions: true, assignments: true },
        },
      },
    }),
    db.teacherCourse.findMany({
      where: { courseId, groupId: { not: null } },
      select: { groupId: true, teacher: { select: { id: true, fullName: true } } },
    }),
  ]);

  const teachersByGroup = new Map<number, { ids: number[]; names: string[] }>();
  for (const row of teachers) {
    if (row.groupId === null) continue;
    const bucket = teachersByGroup.get(row.groupId) ?? { ids: [], names: [] };
    bucket.ids.push(row.teacher.id);
    bucket.names.push(row.teacher.fullName);
    teachersByGroup.set(row.groupId, bucket);
  }

  return groups.map((group) => {
    const assigned = teachersByGroup.get(group.id);
    return {
      id: group.id,
      courseId: group.courseId,
      letter: group.letter,
      term: group.term,
      code: group.code,
      sessionMinutes: group.sessionMinutes,
      totalSessions: group.totalSessions,
      isActive: group.isActive,
      enrollmentCount: group._count.enrollments,
      sessionCount: group._count.sessions,
      assignmentCount: group._count.assignments,
      teacherIds: assigned?.ids ?? [],
      teacherNames: assigned?.names ?? [],
    };
  });
}

/** آیا گروه داده‌ی وابسته دارد؟ (حذف فقط وقتی مجاز است که نداشته باشد) */
export function courseGroupHasData(counts: Record<string, number>): boolean {
  return Object.values(counts).some((count) => count > 0);
}

/** گروه معتبر همین دوره یا null */
export async function findCourseGroup(courseId: number, groupId: number) {
  if (!Number.isInteger(groupId) || groupId <= 0) return null;
  return db.courseGroup.findFirst({
    where: { id: groupId, courseId },
    select: { id: true, courseId: true, code: true, isActive: true },
  });
}

/** شناسه گروه‌هایی که یک مدرس به آن‌ها تخصیص یافته است */
export async function getTeacherGroupIds(teacherId: number): Promise<number[]> {
  const rows = await db.teacherCourse.findMany({
    where: { teacherId, groupId: { not: null } },
    select: { groupId: true },
  });
  return rows.map((row) => row.groupId!).filter((id) => Number.isInteger(id));
}

/**
 * شرط دسترسی مدرس به داده‌های یک گروه:
 * تخصیص دقیق (courseId, groupId) لازم است؛ تخصیص در سطح کل دوره کافی نیست.
 */
export async function isTeacherOfGroup(
  teacherId: number,
  courseId: number,
  groupId: number
): Promise<boolean> {
  if (!Number.isInteger(groupId) || groupId <= 0) return false;
  const row = await db.teacherCourse.findFirst({
    where: { teacherId, courseId, groupId },
    select: { id: true },
  });
  return Boolean(row);
}

/**
 * شرط دسترسی مدرس به داده‌های دارای groupId اختیاری.
 * اگر groupId خالی باشد، دسترسی در سطح دوره بررسی می‌شود (سازگاری با داده قدیمی).
 */
export async function isTeacherOfCourseOrGroup(
  teacherId: number,
  courseId: number,
  groupId: number | null | undefined
): Promise<boolean> {
  if (groupId) return isTeacherOfGroup(teacherId, courseId, groupId);
  const row = await db.teacherCourse.findFirst({
    where: { teacherId, courseId },
    select: { id: true },
  });
  return Boolean(row);
}

/** فهرست گروه‌های مجاز مدرس در یک دوره (برای فیلتر صفحه‌های مدرس) */
export async function getTeacherGroupOptions(teacherId: number) {
  return db.courseGroup.findMany({
    where: {
      isActive: true,
      teacherCourses: { some: { teacherId } },
    },
    orderBy: [{ courseId: "asc" }, { letter: "asc" }, { term: "asc" }],
    select: {
      id: true,
      courseId: true,
      code: true,
      course: { select: { id: true, title: true, isActive: true } },
    },
  });
}

/**
 * شرط مرکزی دامنه گروه‌های یک مدرس برای ثبت‌نام هنرجویان.
 * تخصیص «دوره + گروه» لازم است؛ تخصیص بدون گروه هیچ هنرجویی نمی‌دهد.
 * هیچ کوئری هنرجو/حضور/تکلیف نباید بدون این شرط نوشته شود.
 */
export function teacherGroupEnrollmentScope(teacherId: number): Prisma.CourseEnrollmentWhereInput {
  return { group: { teacherCourses: { some: { teacherId } } } };
}

/** شرط مرکزی دامنه جلسه‌های گروه‌های یک مدرس */
export function teacherGroupSessionScope(teacherId: number): Prisma.SessionWhereInput {
  return { group: { teacherCourses: { some: { teacherId } } } };
}

/** شرط مرکزی دامنه تکالیف گروه‌های یک مدرس */
export function teacherGroupAssignmentScope(teacherId: number): Prisma.AssignmentWhereInput {
  return { group: { teacherCourses: { some: { teacherId } } } };
}

/** شناسه گروه‌های یک مدرس در یک دوره مشخص */
export async function getTeacherCourseGroupIds(
  teacherId: number,
  courseId: number
): Promise<number[]> {
  const rows = await db.teacherCourse.findMany({
    where: { teacherId, courseId, groupId: { not: null } },
    select: { groupId: true },
  });
  return rows.map((row) => row.groupId!).filter((id) => Number.isInteger(id));
}

/** جفت‌های «دوره + گروه» تخصیص‌یافته به مدرس (برای فیلتر و دامنه گزارش) */
export async function getTeacherGroupPairs(
  teacherId: number
): Promise<{ courseId: number; groupId: number; courseTitle: string; code: string }[]> {
  const rows = await db.teacherCourse.findMany({
    where: { teacherId, groupId: { not: null } },
    select: {
      courseId: true,
      groupId: true,
      course: { select: { title: true } },
      group: { select: { code: true } },
    },
  });
  return rows
    .filter((row) => row.groupId !== null && row.group !== null)
    .map((row) => ({
      courseId: row.courseId,
      groupId: row.groupId!,
      courseTitle: row.course.title,
      code: row.group!.code,
    }));
}

/** شرط فهرست تیکت‌های مجاز مدرس: تیکت همان مدرس و هنرجوی عضو گروه‌های او */
export function teacherTicketScopeWhere(teacherId: number): Prisma.TicketWhereInput {
  return {
    teacherId,
    AND: [
      { student: { enrollments: { some: { group: { teacherCourses: { some: { teacherId } } } } } } },
      { course: { enrollments: { some: { group: { teacherCourses: { some: { teacherId } } } } } } },
    ],
  };
}

/**
 * اعتبارسنجی انتخاب «دوره + گروه» برای ثبت‌نام.
 * بدون گروه معتبر هیچ ردیفی ساخته نمی‌شود؛ یک هنرجو در هر دوره فقط یک گروه دارد.
 */
export function resolveEnrollmentGrouping(input: {
  courses: { id: number; title: string }[];
  groups: { id: number; courseId: number }[];
  selections: { courseId: number; groupId: number | null }[];
}):
  | { rows: { courseId: number; groupId: number }[]; error?: undefined }
  | { rows?: undefined; error: string } {
  const groupById = new Map(input.groups.map((group) => [group.id, group]));
  const rows: { courseId: number; groupId: number }[] = [];
  const seen = new Set<number>();

  for (const course of input.courses) {
    const selection = input.selections.find((item) => item.courseId === course.id);
    if (!selection || selection.groupId === null) {
      return { error: `برای دوره «${course.title}» انتخاب گروه الزامی است.` };
    }
    const group = groupById.get(selection.groupId);
    if (!group || group.courseId !== course.id) {
      return { error: `گروه انتخاب‌شده برای دوره «${course.title}» معتبر نیست.` };
    }
    if (!seen.has(group.id)) {
      seen.add(group.id);
      rows.push({ courseId: course.id, groupId: group.id });
    }
  }

  return { rows };
}

/** گروه پیش‌فرض دوره (اولین گروه فعال، وگرنه اولین گروه) */
export async function findDefaultGroupId(courseId: number): Promise<number | null> {
  const active = await db.courseGroup.findFirst({
    where: { courseId, isActive: true },
    orderBy: [{ letter: "asc" }, { term: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  if (active) return active.id;
  const any = await db.courseGroup.findFirst({
    where: { courseId },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  return any?.id ?? null;
}
