/**
 * یکتاسازی فهرست دوره‌های تخصیص‌یافته به مدرس
 *
 * مدل TeacherCourse به‌ازای هر «دوره + گروه» یک ردیف دارد؛ بنابراین یک دوره
 * که به چند گروه تخصیص یافته باشد در Query چندبار برمی‌گردد. این تابع بدون
 * حذف یا تغییر ردیف‌های تخصیص، هر دوره را فقط یک‌بار (بر اساس courseId، نه
 * عنوان) نگه می‌دارد و ترتیب اولین نمایش هر دوره را حفظ می‌کند.
 */

export interface AssignedCourseSummary {
  id: number;
  title: string;
  isActive: boolean;
}

/** دوره‌های یکتا بر اساس شناسه دوره؛ ترتیب ورودی حفظ می‌شود */
export function uniqueAssignedCoursesByCourseId(
  rows: readonly { course: AssignedCourseSummary }[]
): AssignedCourseSummary[] {
  const seen = new Set<number>();
  const courses: AssignedCourseSummary[] = [];

  for (const row of rows) {
    if (seen.has(row.course.id)) continue;
    seen.add(row.course.id);
    courses.push(row.course);
  }

  return courses;
}
