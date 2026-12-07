"use client";

import * as React from "react";
import { cn, faNumber } from "@/lib/utils";

export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
}

const VIEW_W = 720;
const VIEW_H = 220;
const PAD_TOP = 14;
const PAD_BOTTOM = 10;

/** مقیاس «زیبا» برای محور عمودی */
function niceMax(value: number): number {
  if (value <= 0) return 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const normalized = value / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

/**
 * نمودار خطی سبک و تعاملی (بدون وابستگی خارجی).
 * - خطوط با انیمیشن رسم می‌شوند (در prefers-reduced-motion غیرفعال است)
 * - هاور/لمس: خط راهنما و tooltip
 * - برچسب محورها HTML است تا متن فارسی درست بچرخد
 */
export function LineChart({
  labels,
  series,
  ariaLabel,
  height = 220,
  emptyText = "داده‌ای برای این بازه ثبت نشده است.",
  valueSuffix = "",
}: {
  labels: string[];
  series: ChartSeries[];
  ariaLabel: string;
  height?: number;
  emptyText?: string;
  valueSuffix?: string;
}) {
  const gradientId = React.useId().replace(/[:]/g, "");
  const [active, setActive] = React.useState<number | null>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);

  const pointCount = labels.length;
  const allValues = series.flatMap((s) => s.values);
  const max = niceMax(Math.max(0, ...allValues));
  const hasData = allValues.some((v) => v > 0);

  const x = (index: number) =>
    pointCount <= 1 ? VIEW_W / 2 : (index / (pointCount - 1)) * (VIEW_W - 16) + 8;

  const y = (value: number) =>
    VIEW_H - PAD_BOTTOM - (value / max) * (VIEW_H - PAD_TOP - PAD_BOTTOM);

  // مقادیر محور عمودی بدون تکرار (برای بازه‌های کوچک، مقادیر صحیح ۰..max)
  const tickValues =
    max <= 5
      ? Array.from({ length: Math.round(max) + 1 }, (_, index) => Math.round(max) - index)
      : [1, 0.75, 0.5, 0.25, 0].map((ratio) => Math.round(max * ratio));
  const ticks = tickValues.map((value) => ({ value, top: y(value) }));

  // برچسب‌های محور افقی: حداکثر ۶ برچسب، بدون تکرار
  const labelStep = Math.max(1, Math.ceil(pointCount / 6));
  const tickIndexes = Array.from(
    new Set([...labels.keys()].filter((i) => i % labelStep === 0).concat(pointCount > 0 ? [pointCount - 1] : []))
  ).sort((a, b) => a - b);
  const tickLabels = tickIndexes.map((index) => ({ label: labels[index] ?? "", index }));

  function onMove(event: React.PointerEvent<HTMLDivElement>) {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || pointCount === 0) return;
    const ratio = (event.clientX - rect.left) / rect.width;
    const index = Math.round(ratio * (pointCount - 1));
    setActive(Math.min(pointCount - 1, Math.max(0, index)));
  }

  if (!hasData) {
    return (
      <div className="neu-inset flex h-[220px] flex-col items-center justify-center gap-2 rounded-xl px-4 text-center">
        <svg viewBox="0 0 48 24" className="size-12 text-muted-foreground/50" aria-hidden="true">
          <path
            d="M2 20 L12 12 L20 16 L30 6 L38 11 L46 4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <p className="text-sm font-semibold text-muted-foreground">{emptyText}</p>
        <p className="text-xs text-muted-foreground/80">با ثبت رکوردهای جدید، روند این‌جا شکل می‌گیرد.</p>
      </div>
    );
  }

  return (
    <figure className="min-w-0 space-y-3">
      <figcaption className="sr-only">{ariaLabel}</figcaption>

      <div className="flex gap-2" dir="ltr">
        {/* محور Y */}
        <div
          className="flex w-9 shrink-0 flex-col justify-between py-1 text-[10px] font-semibold text-muted-foreground tabular-nums"
          style={{ height }}
          aria-hidden="true"
        >
          {ticks.map((tick) => (
            <span key={tick.value} className="leading-none">
              {faNumber(tick.value)}
            </span>
          ))}
        </div>

        <div
          ref={wrapRef}
          className="relative min-w-0 flex-1 touch-pan-y"
          style={{ height }}
          onPointerMove={onMove}
          onPointerLeave={() => setActive(null)}
          role="img"
          aria-label={ariaLabel}
        >
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            preserveAspectRatio="none"
            className="h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`fill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={series[0]?.color ?? "var(--brand-violet)"} stopOpacity="0.28" />
                <stop offset="100%" stopColor={series[0]?.color ?? "var(--brand-violet)"} stopOpacity="0" />
              </linearGradient>
            </defs>

            <g className="chart-grid">
              {ticks.map((tick) => (
                <line
                  key={tick.value}
                  x1="0"
                  x2={VIEW_W}
                  y1={tick.top}
                  y2={tick.top}
                  strokeWidth="1"
                  strokeDasharray={tick.value === 0 ? undefined : "4 6"}
                />
              ))}
            </g>

            {series.length === 1 ? (
              <path
                key={`area-${series[0]!.values.join(",")}`}
                d={`M ${x(0)} ${y(series[0]!.values[0] ?? 0)} ${series[0]!.values
                  .map((value, index) => `L ${x(index)} ${y(value)}`)
                  .join(" ")} L ${x(pointCount - 1)} ${VIEW_H - PAD_BOTTOM} L ${x(0)} ${
                  VIEW_H - PAD_BOTTOM
                } Z`}
                fill={`url(#fill-${gradientId})`}
                className="rise"
              />
            ) : null}

            {series.map((item) => (
              <path
                key={`${item.name}-${item.values.join(",")}`}
                d={item.values
                  .map((value, index) => `${index === 0 ? "M" : "L"} ${x(index)} ${y(value)}`)
                  .join(" ")}
                fill="none"
                stroke={item.color}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className="chart-line"
                style={
                  {
                    "--dash": 2400,
                    filter: "drop-shadow(0 4px 8px rgba(16,17,27,0.18))",
                  } as React.CSSProperties
                }
              />
            ))}

            {active !== null ? (
              <g>
                <line
                  x1={x(active)}
                  x2={x(active)}
                  y1={PAD_TOP}
                  y2={VIEW_H - PAD_BOTTOM}
                  stroke="var(--border-strong)"
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
                {series.map((item) => (
                  <circle
                    key={`dot-${item.name}`}
                    cx={x(active)}
                    cy={y(item.values[active] ?? 0)}
                    r="4"
                    fill="var(--card)"
                    stroke={item.color}
                    strokeWidth="2.4"
                  />
                ))}
              </g>
            ) : null}
          </svg>

          {active !== null ? (
            <div
              className="neu-raised pointer-events-none absolute top-1 z-10 min-w-32 rounded-xl px-3 py-2 text-[11px] shadow-soft"
              style={{
                left: `min(max(${(x(active) / VIEW_W) * 100}%, 4rem), calc(100% - 4rem))`,
                transform: "translateX(-50%)",
              }}
            >
              <p className="mb-1 font-bold text-foreground">{labels[active]}</p>
              <ul className="space-y-0.5">
                {series.map((item) => (
                  <li key={item.name} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span
                        className="size-2 rounded-full"
                        style={{ background: item.color }}
                        aria-hidden="true"
                      />
                      {item.name}
                    </span>
                    <span className="font-bold text-foreground tabular-nums">
                      {faNumber(item.values[active] ?? 0)}
                      {valueSuffix}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>

      {/* برچسب‌های محور X — حداکثر ۶ ستون minmax(0,1fr) تا در موبایل هم جا شوند */}
      <div
        className="grid min-w-0 gap-1 overflow-hidden ps-11 text-[10px] font-medium text-muted-foreground"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, tickLabels.length)}, minmax(0, 1fr))`,
        }}
        dir="ltr"
        aria-hidden="true"
      >
        {tickLabels.map(({ label, index }) => (
          <span
            key={`${label}-${index}`}
            className={cn("min-w-0 truncate text-center", "whitespace-nowrap")}
            title={label}
          >
            {label}
          </span>
        ))}
      </div>

      {series.length > 1 ? (
        <div className="flex flex-wrap items-center gap-3 pt-1" dir="rtl">
          {series.map((item) => (
            <span key={item.name} className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
              <span
                className="size-2.5 rounded-full"
                style={{ background: item.color }}
                aria-hidden="true"
              />
              {item.name}
            </span>
          ))}
        </div>
      ) : null}
    </figure>
  );
}
