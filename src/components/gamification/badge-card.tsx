import { Lock, CalendarCheck } from "lucide-react";
import { cn, formatJalaliDate, faNumber } from "@/lib/utils";
import { ProgressBar } from "@/components/gamification/progress-bar";
import { BadgeIcon } from "@/components/gamification/badge-icon";

/**
 * پالت سه‌بعدی هر نوع دستاورد — رنگ متفاوت متناسب با نوع Badge
 * (منطق اعطای نشان تغییر نکرده؛ فقط ظاهر دسته‌بندی شده است)
 */
const KIND_STYLES: Record<
  string,
  { coin: string; aura: string; chip: string; label: string; ring: string }
> = {
  SCORE_RANK: {
    coin: "conic-gradient(from 215deg, #d6ccff 0%, #8a6bff 28%, #4b2bc9 58%, #b3a1ff 82%, #e2dbff 100%)",
    aura: "rgba(124, 92, 255, 0.42)",
    chip: "text-violet-600",
    label: "امتیازی",
    ring: "group-hover:border-violet-300/80",
  },
  SUCCESS_COUNT: {
    coin: "conic-gradient(from 200deg, #c8ffe9 0%, #35c98c 28%, #0b7d52 58%, #7cf0bd 82%, #dcfff0 100%)",
    aura: "rgba(16, 168, 112, 0.38)",
    chip: "text-emerald-600",
    label: "تکلیف موفق",
    ring: "group-hover:border-emerald-300/80",
  },
  MONTHLY_TOP: {
    coin: "conic-gradient(from 220deg, #fff0c2 0%, #f6b93b 28%, #b06a00 58%, #ffd873 82%, #fff8e4 100%)",
    aura: "rgba(233, 163, 26, 0.42)",
    chip: "text-amber-600",
    label: "برترین ماه",
    ring: "group-hover:border-amber-300/80",
  },
  COURSE_TOP: {
    coin: "conic-gradient(from 210deg, #ffd9e2 0%, #ff7096 28%, #b7234a 58%, #ffa9bd 82%, #ffe6ec 100%)",
    aura: "rgba(224, 64, 92, 0.38)",
    chip: "text-rose-600",
    label: "رتبه اول دوره",
    ring: "group-hover:border-rose-300/80",
  },
};

const FALLBACK_STYLE = {
  coin: "conic-gradient(from 215deg, #dfe4f3 0%, #8f97b6 28%, #4d5573 58%, #b7bed8 82%, #eef1fa 100%)",
  aura: "rgba(107, 116, 148, 0.32)",
  chip: "text-slate-500",
  label: "دستاورد",
  ring: "group-hover:border-slate-300/80",
};

export interface BadgeCardData {
  id: number;
  title: string;
  description: string;
  kind: string;
  /** آپدیت ۱۷ — آیکون اختصاصی/انتخابی Badge */
  iconName: string | null;
  iconKey: string | null;
  earnedAt: Date | null;
  context: string | null;
  progressPercent: number;
  progressLabel: string;
}

const NEW_BADGE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

/** کارت Badge — مدال سه‌بعدی کسب‌شده یا قفل‌شده */
export function BadgeCard({ badge, index = 0 }: { badge: BadgeCardData; index?: number }) {
  const earned = Boolean(badge.earnedAt);
  const style = KIND_STYLES[badge.kind] ?? FALLBACK_STYLE;
  const isNew =
    badge.earnedAt !== null && Date.now() - new Date(badge.earnedAt).getTime() < NEW_BADGE_WINDOW_MS;

  return (
    <div
      style={{ "--i": index } as React.CSSProperties}
      className={cn(
        "group pop relative flex flex-col overflow-hidden rounded-2xl border p-4 transition-[transform,border-color,box-shadow] duration-200 ease-[var(--ease-out)] sm:p-5",
        earned
          ? cn(
              "border-border/70 bg-gradient-to-b from-card via-card to-surface-inset shadow-soft hover:-translate-y-0.5 hover:shadow-soft-lg",
              style.ring
            )
          : "border-dashed border-border bg-surface-inset/60"
      )}
    >
      {earned ? (
        <div
          className="pointer-events-none absolute -top-16 left-1/2 size-40 -translate-x-1/2 rounded-full blur-2xl"
          style={{ background: style.aura }}
          aria-hidden="true"
        />
      ) : null}

      <div className="relative flex items-start justify-between gap-2">
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
            earned ? "bg-card/80 text-slate-600 ring-1 ring-border" : "bg-secondary text-muted-foreground"
          )}
        >
          {style.label}
        </span>
        {isNew ? (
          <span className="badge-new rounded-full bg-brand-gradient px-2.5 py-0.5 text-[10px] font-black text-white">
            نشان جدید
          </span>
        ) : earned ? (
          <span className={cn("flex items-center gap-1 text-[10px] font-bold", style.chip)}>
            <CalendarCheck className="size-3" aria-hidden="true" />
            کسب‌شده
          </span>
        ) : (
          <span className="flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
            <Lock className="size-3" aria-hidden="true" />
            قفل
          </span>
        )}
      </div>

      {/* مدال سه‌بعدی */}
      <div className="relative mx-auto mt-3 mb-3 flex size-24 items-center justify-center">
        {earned ? (
          <span
            className="badge-glow absolute inset-0 rounded-full blur-xl"
            style={{ background: style.aura }}
            aria-hidden="true"
          />
        ) : null}
        <span
          className={cn(
            "relative flex size-[4.5rem] items-center justify-center rounded-full",
            earned ? "badge-3d" : "opacity-60 grayscale"
          )}
          style={{ background: style.coin }}
          aria-hidden="true"
        >
          <span className="absolute inset-[7px] rounded-full bg-black/10 shadow-[inset_0_2px_6px_rgba(0,0,0,0.35)]" />
          <span
            className="absolute inset-[7px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at 32% 24%, rgba(255,255,255,0.75), rgba(255,255,255,0.06) 46%, rgba(0,0,0,0.18) 100%)",
            }}
          />
          <span className="absolute inset-x-4 top-2 h-2.5 rounded-full bg-white/45 blur-[5px]" />
          {badge.iconKey ? (
            // آیکون اختصاصی روی دیسک روشن تا در هر پالت خوانا بماند
            <span className="relative flex size-9 items-center justify-center rounded-full bg-white/95 shadow-sm">
              <BadgeIcon
                badgeId={badge.id}
                iconKey={badge.iconKey}
                iconName={badge.iconName}
                kind={badge.kind}
                className="size-7"
              />
            </span>
          ) : (
            <BadgeIcon
              badgeId={badge.id}
              iconKey={null}
              iconName={badge.iconName}
              kind={badge.kind}
              className="relative size-8 text-white drop-shadow-[0_2px_3px_rgba(0,0,0,0.35)]"
            />
          )}
          {!earned ? (
            <span className="absolute -bottom-1 -end-1 flex size-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-soft">
              <Lock className="size-3" aria-hidden="true" />
            </span>
          ) : null}
        </span>
      </div>

      <div className="relative space-y-1 text-center">
        <h3
          className={cn(
            "text-sm font-extrabold",
            earned ? "text-foreground" : "text-muted-foreground"
          )}
        >
          {badge.title}
        </h3>
        <p className="min-h-8 text-[11px] leading-relaxed text-muted-foreground">
          {badge.description}
        </p>
      </div>

      <div className="relative mt-3 space-y-1.5">
        {earned ? (
          <p className="text-center text-[11px] font-semibold text-muted-foreground">
            {badge.context ? (
              <span className="mb-0.5 block truncate text-[10px] text-muted-foreground/80">
                {badge.context}
              </span>
            ) : null}
            دریافت: {formatJalaliDate(badge.earnedAt as Date)}
          </p>
        ) : (
          <>
            <ProgressBar percent={badge.progressPercent} tone="violet" />
            <p className="text-center text-[10.5px] font-medium text-muted-foreground">
              {badge.progressLabel}
              {badge.progressPercent > 0 ? ` — ${faNumber(Math.round(badge.progressPercent))}٪` : ""}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
