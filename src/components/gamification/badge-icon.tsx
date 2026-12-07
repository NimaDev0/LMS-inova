import {
  Award,
  BookOpen,
  Brain,
  Crown,
  Flame,
  Gem,
  GraduationCap,
  Lightbulb,
  Medal,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Target,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { badgeIconSrc, isBadgeIconPreset, type BadgeIconPreset } from "@/lib/badge-icon-shared";
import { cn } from "@/lib/utils";

/** نگاشت کلیدهای preset به آیکون‌های lucide موجود در سامانه */
export const BADGE_PRESET_ICONS: Record<BadgeIconPreset, LucideIcon> = {
  award: Award,
  trophy: Trophy,
  crown: Crown,
  medal: Medal,
  star: Star,
  sparkles: Sparkles,
  flame: Flame,
  target: Target,
  rocket: Rocket,
  gem: Gem,
  shield: Shield,
  zap: Zap,
  "graduation-cap": GraduationCap,
  "book-open": BookOpen,
  brain: Brain,
  lightbulb: Lightbulb,
};

/** آیکون پیش‌فرض هر نوع Badge — حفظ رفتار Badgeهای قدیمی بدون آیکون */
const KIND_FALLBACK: Record<string, LucideIcon> = {
  SCORE_RANK: Sparkles,
  SUCCESS_COUNT: Award,
  MONTHLY_TOP: Trophy,
  COURSE_TOP: Crown,
};

/**
 * آیکون یک Badge: فایل اختصاصی (اگر وجود داشته باشد) در اولویت است، وگرنه
 * آیکون preset انتخابی ادمین، و در نهایت آیکون پیش‌فرض همان نوع.
 *
 * تصویر با ابعاد ثابت، object-contain (بدون کشیدگی) و lazy loading نمایش داده
 * می‌شود؛ اندازه واقعی فایل کوچک است و از درخواست تکراری جلوگیری می‌شود.
 */
export function BadgeIcon({
  badgeId,
  iconKey,
  iconName,
  kind,
  className,
}: {
  badgeId: number;
  iconKey?: string | null;
  iconName?: string | null;
  kind?: string;
  className?: string;
}) {
  const src = badgeIconSrc(badgeId, iconKey);
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        width={64}
        height={64}
        loading="lazy"
        decoding="async"
        draggable={false}
        aria-hidden="true"
        className={cn("size-8 object-contain", className)}
      />
    );
  }

  const Icon =
    (iconName && isBadgeIconPreset(iconName) ? BADGE_PRESET_ICONS[iconName] : undefined) ??
    (kind ? KIND_FALLBACK[kind] : undefined) ??
    Medal;

  return <Icon className={className} strokeWidth={2} aria-hidden="true" />;
}
