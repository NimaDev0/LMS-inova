"use server";

/**
 * آپدیت ۲۰ — Server Actionهای «بارگذاری بیشتر» و جست‌وجوی دوره‌ها
 *
 * دسترسی همان دسترسی صفحه است و سمت سرور بررسی می‌شود؛ شناسه مدرس/هنرجو هرگز
 * از کلاینت گرفته نمی‌شود. کلاینت فقط شماره شروع (و برای ادمین عبارت جست‌وجو)
 * می‌فرستد و هیچ‌گاه کل فهرست را دریافت نمی‌کند.
 */
import { requireAdminApi, requireTeacherApi, requireUserApi } from "@/lib/guards";
import {
  loadAdminCoursesChunk,
  loadStudentCoursesChunk,
  loadTeacherCoursesChunk,
} from "@/lib/course-listing";
import {
  COURSE_MAX_OFFSET,
  normalizeCourseOffset,
  normalizeCourseQuery,
  type CourseChunk,
  type CourseListRow,
  type StudentCourseListRow,
} from "@/lib/course-listing-types";

function denied<T>(): CourseChunk<T> {
  return { rows: [], total: 0, nextOffset: null, error: "دسترسی غیرمجاز است." };
}

function invalid<T>(): CourseChunk<T> {
  return { rows: [], total: 0, nextOffset: null, error: "درخواست نامعتبر است." };
}

function isValidOffset(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= COURSE_MAX_OFFSET
  );
}

/** پنل ادمین — بارگذاری بیشتر + جست‌وجوی سمت سرور */
export async function loadAdminCoursesAction(input: {
  q?: string;
  offset?: number;
}): Promise<CourseChunk<CourseListRow>> {
  const admin = await requireAdminApi();
  if (!admin) return denied<CourseListRow>();

  const offset = input?.offset ?? 0;
  if (!isValidOffset(offset)) return invalid<CourseListRow>();

  return loadAdminCoursesChunk({
    q: normalizeCourseQuery(input?.q),
    offset: normalizeCourseOffset(offset),
  });
}

/** پنل مدرس — فقط دوره‌های خودش */
export async function loadMoreTeacherCoursesAction(
  offset: number
): Promise<CourseChunk<CourseListRow>> {
  const teacher = await requireTeacherApi();
  if (!teacher) return denied<CourseListRow>();
  if (!isValidOffset(offset)) return invalid<CourseListRow>();

  return loadTeacherCoursesChunk({
    teacherId: teacher.id,
    offset: normalizeCourseOffset(offset),
  });
}

/** پنل هنرجو — فقط دوره‌های خودش */
export async function loadMoreStudentCoursesAction(
  offset: number
): Promise<CourseChunk<StudentCourseListRow>> {
  const user = await requireUserApi();
  if (!user || user.role !== "STUDENT") return denied<StudentCourseListRow>();
  if (!isValidOffset(offset)) return invalid<StudentCourseListRow>();

  return loadStudentCoursesChunk({
    studentId: user.id,
    offset: normalizeCourseOffset(offset),
  });
}
