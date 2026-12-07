import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Tone = "violet" | "blue" | "emerald" | "amber" | "rose" | "cyan";

const TONES: Record<Tone, { tile: string; glow: string }> = {
  violet: {
    tile: "bg-[linear-gradient(140deg,#8f74ff,#6144ea)] text-white",
    glow: "group-hover:shadow-[0_10px_26px_-12px_rgba(118,87,246,0.9)]",
  },
  blue: {
    tile: "bg-[linear-gradient(140deg,#6aa4ff,#3574e8)] text-white",
    glow: "group-hover:shadow-[0_10px_26px_-12px_rgba(77,141,255,0.9)]",
  },
  emerald: {
    tile: "bg-[linear-gradient(140deg,#43dfa2,#0f9d63)] text-white",
    glow: "group-hover:shadow-[0_10px_26px_-12px_rgba(15,157,99,0.85)]",
  },
  amber: {
    tile: "bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white",
    glow: "group-hover:shadow-[0_10px_26px_-12px_rgba(227,154,28,0.85)]",
  },
  rose: {
    tile: "bg-[linear-gradient(140deg,#ff8fa2,#e0405c)] text-white",
    glow: "group-hover:shadow-[0_10px_26px_-12px_rgba(224,64,92,0.8)]",
  },
  cyan: {
    tile: "bg-[linear-gradient(140deg,#5fe0f0,#1aa7bd)] text-white",
    glow: "group-hover:shadow-[0_10px_26px_-12px_rgba(26,167,189,0.8)]",
  },
};

/**
 * کارت آماری — کاشی آیکون گرادیانی، عدد درشت و برجسته.
 * `index` برای ورود پله‌ای کارت‌ها در بارگذاری صفحه است.
 */
export function StatCard({
  icon: Icon,
  value,
  label,
  tone = "violet",
  hint,
  className,
  index,
}: {
  icon: LucideIcon;
  value: ReactNode;
  label: string;
  tone?: Tone;
  hint?: ReactNode;
  className?: string;
  index?: number;
}) {
  const palette = TONES[tone];

  return (
    <div
      style={index !== undefined ? ({ "--i": index } as React.CSSProperties) : undefined}
      className={cn(
        "group rise neu-raised card-lift flex items-center gap-3.5 rounded-2xl p-4 sm:p-5",
        className
      )}
    >
      <div
        className={cn(
          "icon-tile size-12 shrink-0 transition-transform duration-200 ease-[var(--ease-out)] group-hover:-rotate-6 group-hover:scale-105",
          palette.tile,
          palette.glow
        )}
        aria-hidden="true"
      >
        <Icon className="size-6" strokeWidth={2.1} />
      </div>
      <div className="min-w-0">
        <div className="text-2xl font-extrabold tabular-nums leading-tight text-foreground">
          {value}
        </div>
        <div className="mt-0.5 line-clamp-2 text-[13px] font-medium leading-snug text-muted-foreground">
          {label}
        </div>
        {hint ? <div className="mt-1">{hint}</div> : null}
      </div>
    </div>
  );
}
