"use client";

import * as React from "react";
import { coverSrc } from "@/lib/cover-url";
import { cn } from "@/lib/utils";

const DEFAULT_COVER = "/images/course-cover-default.svg";

/**
 * کاور یکپارچه دوره — در هر سه پنل (ادمین، مدرس، هنرجو) از همین مؤلفه
 * و همین منبع تصویر (`/api/covers/[courseId]`) استفاده می‌شود.
 *
 * - نسبت 16:9 ثابت؛ تصویر با object-cover بدون کشیدگی نمایش داده می‌شود.
 * - دوره بدون کاور (یا فایل از دست‌رفته) → تصویر پیش‌فرض اختصاصی INOVA.
 */
export function CourseCover({
  courseId,
  coverImage,
  alt,
  className,
  children,
  priority = false,
}: {
  courseId: number;
  coverImage: string | null | undefined;
  alt: string;
  className?: string;
  children?: React.ReactNode;
  priority?: boolean;
}) {
  const [failed, setFailed] = React.useState(false);
  const imgRef = React.useRef<HTMLImageElement>(null);

  React.useEffect(() => {
    setFailed(false);
    // اگر خطای بارگذاری پیش از اتصال React رخ داده باشد (خطای تصویر در HTML اولیه)،
    // رویداد onError از دست می‌رود؛ وضعیت واقعی تصویر را دوباره بررسی می‌کنیم.
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, [coverImage]);

  const src = failed
    ? DEFAULT_COVER
    : (coverSrc(courseId, coverImage) ?? DEFAULT_COVER);

  return (
    <div
      className={cn(
        "relative aspect-video w-full overflow-hidden bg-brand-gradient",
        className
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        onError={() => {
          if (src !== DEFAULT_COVER) setFailed(true);
        }}
        className="absolute inset-0 size-full object-cover transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-[1.02]"
      />
      {children}
    </div>
  );
}
