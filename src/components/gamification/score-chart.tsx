import { faNumber } from "@/lib/utils";
import { formatMonthKeyFa } from "@/lib/validation";

export interface TrendPoint {
  monthKey: string;
  score: number;
}

/**
 * نمودار روند امتیاز ماهانه — SVG سبک، بدون وابستگی خارجی، هم‌خوان با UI اینوا
 */
export function ScoreTrendChart({ points }: { points: TrendPoint[] }) {
  if (points.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed bg-surface-inset/60 p-4 text-center text-sm text-muted-foreground">
        هنوز امتیازی ثبت نشده است؛ پس از اولین ارزیابی، روند پیشرفت شما این‌جا نمایش داده می‌شود.
      </div>
    );
  }

  const width = 680;
  const height = 230;
  const padX = 44;
  const padTop = 28;
  const padBottom = 46;
  const maxScore = Math.max(...points.map((p) => p.score), 1);
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;
  const step = points.length > 1 ? innerW / (points.length - 1) : 0;

  const coords = points.map((point, index) => ({
    x: points.length === 1 ? padX + innerW / 2 : padX + index * step,
    y: padTop + innerH - (point.score / maxScore) * innerH,
    ...point,
  }));

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(
    padTop + innerH
  ).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

  return (
    <div className="student-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-56 w-full min-w-[420px]"
        role="img"
        aria-label="نمودار روند امتیازات ماهانه"
      >
        <defs>
          <linearGradient id="inovaScoreArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--student-cyan)" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="inovaScoreLine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--student-cyan)" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((ratio) => {
          const y = padTop + innerH * ratio;
          return (
            <line
              key={ratio}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke="var(--border-strong)"
              strokeDasharray="4 6"
              strokeWidth="1"
            />
          );
        })}

        <path d={areaPath} fill="url(#inovaScoreArea)" />
        <path
          className="student-trend"
          pathLength={1}
          d={linePath}
          fill="none"
          stroke="url(#inovaScoreLine)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {coords.map((c) => (
          <g key={`${c.monthKey}-${c.x}`}>
            <circle cx={c.x} cy={c.y} r="8" fill="var(--primary)" opacity="0.12" />
            <circle cx={c.x} cy={c.y} r="4" fill="var(--card)" stroke="var(--primary)" strokeWidth="2.5" />
            <text
              x={c.x}
              y={c.y - 12}
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              fill="var(--foreground)"
            >
              {faNumber(c.score)}
            </text>
            <text
              x={c.x}
              y={height - 16}
              textAnchor="middle"
              fontSize="10.5"
              fill="var(--muted-foreground)"
            >
              {formatMonthKeyFa(c.monthKey)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
