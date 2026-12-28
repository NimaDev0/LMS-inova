import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

const TONES: Record<string, string> = {
  slate: "border-slate-200 bg-slate-50 text-slate-600",
  amber: "border-amber-200 bg-amber-50 text-amber-700",
  yellow: "border-yellow-200 bg-yellow-50 text-yellow-700",
  cyan: "border-cyan-200 bg-cyan-50 text-cyan-700",
  violet: "border-violet-200 bg-violet-50 text-violet-700",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

/** نشان مقام فعلی هنرجو */
export function RankBadge({
  title,
  color = "violet",
  size = "md",
  className,
}: {
  title: string;
  color?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border font-bold wrap-anywhere",
        TONES[color] ?? TONES.violet,
        size === "sm"
          ? "px-2.5 py-0.5 text-[11px]"
          : size === "lg"
            ? "px-4 py-1.5 text-sm shadow-soft"
            : "px-3 py-1 text-xs",
        className
      )}
    >
      <Sparkles className={size === "lg" ? "size-4" : "size-3"} />
      {title}
    </span>
  );
}
