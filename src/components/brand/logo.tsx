import { cn } from "@/lib/utils";

/**
 * نشان اینوا — لوگوی رسمی سامانه (آپدیت ۱۷)
 *
 * تصویر از یک منبع مشترک و بهینه (`/images/inova-logo.webp`، ۲۵۶px، شفاف)
 * خوانده می‌شود؛ نسبت تصویر با `object-contain` و عرض/ارتفاع ثابت حفظ شده و
 * هرگز کشیده یا بریده نمی‌شود. همه جایگاه‌های لوگو (سایدبار، هدر، کشوی موبایل،
 * صفحه ورود و حساب غیرفعال) از همین کامپوننت استفاده می‌کنند.
 */
export function InovaMark({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/inova-logo.webp?v=d11e85d6"
      alt=""
      width={256}
      height={256}
      decoding="async"
      draggable={false}
      aria-hidden="true"
      className={cn("size-10 shrink-0 object-contain", className)}
    />
  );
}

/** لوگوی کامل: نشان + اسم برند */
export function InovaLogo({
  className,
  markClassName,
  subtitle = true,
  light = false,
}: {
  className?: string;
  markClassName?: string;
  subtitle?: boolean;
  light?: boolean;
}) {
  return (
    <div className={cn("flex shrink-0 items-center gap-3", className)}>
      <InovaMark className={markClassName} />
      <div className="min-w-0 leading-tight">
        <div
          className={cn(
            "text-lg font-black",
            light ? "text-white" : "text-foreground"
          )}
        >
          اینوا
        </div>
        {subtitle ? (
          <div
            className={cn(
              "inova-subtitle hidden text-[11px] font-medium sm:flex lg:hidden",
              light ? "text-violet-200/90" : "text-muted-foreground"
            )}
          >
            مرکز هوش مصنوعی
          </div>
        ) : null}
      </div>
    </div>
  );
}
