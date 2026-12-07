import { cn } from "@/lib/utils";

/** نوار پیشرفت ظریف و هم‌خوان با هویت اینوا */
export function ProgressBar({
  percent,
  className,
  tone = "violet",
}: {
  percent: number;
  className?: string;
  tone?: "violet" | "emerald" | "amber";
}) {
  const safe = Math.max(0, Math.min(100, Math.round(percent)));
  const tones: Record<string, string> = {
    violet: "bg-brand-gradient",
    emerald: "bg-gradient-to-l from-emerald-500 to-teal-400",
    amber: "bg-gradient-to-l from-amber-500 to-orange-400",
  };
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-slate-100", className)}
      role="progressbar"
      aria-valuenow={safe}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn("h-full rounded-full transition-all duration-500", tones[tone])}
        style={{ width: `${safe}%` }}
      />
    </div>
  );
}
