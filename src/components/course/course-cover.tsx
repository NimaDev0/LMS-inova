"use client";

import * as React from "react";
import {
  COVER_DEFAULT_SIZES,
  coverSrc,
  coverSrcSet,
} from "@/lib/cover-url";
import { cn } from "@/lib/utils";

const DEFAULT_COVER = "/images/course-cover-default.svg";

/**
 * کاور یکپارچه دوره — در هر سه پنل (ادمین، مدرس، هنرجو) از همین مؤلفه
 * و همین منبع تصویر (`/api/covers/[courseId]`) استفاده می‌شود.
 *
 * - نسبت 16:9 ثابت و ابعاد از پیش تعیین‌شده (بدون Layout Shift).
 * - srcSet سه اندازه (480/960/1280) تا کارت‌ها فایل اصلی سنگین نگیرند.
 * - کارت‌های ابتدای صفحه با priority فوری بارگذاری می‌شوند؛ بقیه Lazy هستند.
 * - تا زمان بارگذاری، زمینه و Placeholder نبض‌دار نمایش داده می‌شود.
 * - دوره بدون کاور (یا فایل از دست‌رفته) → تصویر پیش‌فرض اختصاصی INOVA.
 */
export function CourseCover({
  courseId,
  coverImage,
  alt,
  className,
  children,
  priority = false,
  sizes = COVER_DEFAULT_SIZES,
}: {
  courseId: number;
  coverImage: string | null | undefined;
  alt: string;
  className?: string;
  children?: React.ReactNode;
  priority?: boolean;
  sizes?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const imgRef = React.useRef<HTMLImageElement>(null);

  React.useEffect(() => {
    setFailed(false);
    setLoaded(false);
    // اگر تصویر پیش از اتصال React از کش خوانده شده باشد، رویداد load از دست می‌رود.
    const img = imgRef.current;
    if (!img) return;
    if (img.complete && img.naturalWidth > 0) setLoaded(true);
    else if (img.complete && img.naturalWidth === 0 && coverImage) setFailed(true);
  }, [coverImage]);

  const hasCover = Boolean(coverImage) && !failed;
  const src = hasCover ? (coverSrc(courseId, coverImage) ?? DEFAULT_COVER) : DEFAULT_COVER;
  const srcSet = hasCover ? (coverSrcSet(courseId, coverImage) ?? undefined) : undefined;

  return (
    <div
      className={cn(
        "relative aspect-video w-full overflow-hidden bg-brand-gradient",
        className
      )}
    >
      {/* Placeholder تا زمان آماده‌شدن تصویر؛ انیمیشن فقط هنگام بارگذاری فعال است
          تا پس از Fade-out، لایه‌ی روی تصویر باقی نماند */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 transition-opacity duration-300",
          loaded ? "opacity-0" : "opacity-100"
        )}
      >
        {!loaded ? (
          <div className="absolute inset-0 animate-pulse bg-white/15" />
        ) : null}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        srcSet={srcSet}
        sizes={srcSet ? sizes : undefined}
        width={1280}
        height={720}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        draggable={false}
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (hasCover) {
            setFailed(true);
            setLoaded(false);
          }
        }}
        className={cn(
          "absolute inset-0 size-full object-cover transition-[opacity,transform] duration-300 ease-[var(--ease-out)] group-hover:scale-[1.02]",
          loaded ? "opacity-100" : "opacity-0"
        )}
      />
      {children}
    </div>
  );
}
