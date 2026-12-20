import type { ReactNode } from "react";
import { FileText, Video } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * کارت نمایش محتوای جلسه (فایل یا لینک ویدیو) — بدون وضعیت و بدون "use client"
 *
 * - فقط نمایش است؛ دکمه‌ها/لینک‌های عملیات را والد به‌صورت slot می‌دهد تا
 *   مجوزهای هر نقش (ادمین/مدرس/هنرجو) جدا بماند.
 * - با container query (@container) هم‌زمان در ستون‌های باریک و عریض درست می‌نشیند.
 * - نام و توضیح طولانی با overflow-wrap:anywhere شکسته می‌شود و از بیرون‌زدگی
 *   یا اسکرول افقی جلوگیری می‌کند.
 */
export function SessionMaterialCard({
  kind,
  title,
  description,
  category,
  badges,
  extension,
  meta,
  actions,
}: {
  kind: "file" | "video";
  title: string;
  description?: string | null;
  category?: string | null;
  /** نشان‌های کنار عنوان (نوع محتوا، نام جلسه و…) */
  badges?: ReactNode;
  /** پسوند فایل برای نمایش کوچک زیر آیکون */
  extension?: string | null;
  /** ردیف اطلاعات (تاریخ، حجم، نام اصلی فایل و…) */
  meta?: ReactNode;
  /** دکمه‌ها یا لینک‌های عملیات متناسب با نقش */
  actions?: ReactNode;
}) {
  const isVideo = kind === "video";
  return (
    <article className="@container min-w-0 rounded-xl border border-border bg-card p-4 shadow-soft transition-all hover:border-violet-200">
      <div className="flex min-w-0 flex-col gap-3 @md:flex-row @md:items-center @md:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            aria-hidden="true"
            className={cn(
              "flex size-11 shrink-0 flex-col items-center justify-center rounded-xl",
              isVideo ? "bg-blue-50 text-blue-600" : "bg-violet-50 text-violet-600"
            )}
          >
            {isVideo ? <Video className="size-5" /> : <FileText className="size-5" />}
            {!isVideo && extension ? (
              <span className="mt-0.5 max-w-full truncate px-0.5 text-[9px] font-extrabold uppercase leading-none">
                {extension}
              </span>
            ) : null}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h4 className="min-w-0 max-w-full font-bold leading-snug text-slate-800 [overflow-wrap:anywhere]">
                {title}
              </h4>
              {badges}
              {category ? (
                <span className="max-w-full rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 [overflow-wrap:anywhere]">
                  {category}
                </span>
              ) : null}
            </div>

            {description ? (
              <p className="mt-1 max-w-full text-xs leading-relaxed text-slate-500 [overflow-wrap:anywhere]">
                {description}
              </p>
            ) : null}

            {meta ? (
              <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                {meta}
              </div>
            ) : null}
          </div>
        </div>

        {actions ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 @md:shrink-0 @md:justify-end">
            {actions}
          </div>
        ) : null}
      </div>
    </article>
  );
}
