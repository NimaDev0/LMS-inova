"use client";

import { CourseCoverUploader } from "@/components/course/course-cover-uploader";

/**
 * مدیریت تصویر کاور دوره — پوشش سازگار با کد قبلی.
 * منطق واقعی (Crop 16:9 + آپلود امن + حذف) در CourseCoverUploader است.
 */
export function CoverManager({
  courseId,
  coverImage,
  onDelete,
}: {
  courseId: number;
  coverImage: string | null;
  onDelete: () => Promise<{ error?: string } | void>;
}) {
  return (
    <CourseCoverUploader courseId={courseId} coverImage={coverImage} onDelete={onDelete} />
  );
}
