"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { cn, faNumber } from "@/lib/utils";
import { countdownRemainingMs, serverClockOffsetMs } from "@/lib/competition-time";

function parts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/**
 * شمارش معکوس زنده بر پایه ساعت سرور.
 * اختلاف ساعت دستگاه کاربر با زمان ارسال‌شده از سرور محاسبه و جبران می‌شود؛
 * بنابراین تغییر ساعت دستگاه، شمارش را دستکاری نمی‌کند.
 * اعتبار واقعی ارسال همچنان فقط در سرور بررسی می‌شود.
 * در پایان شمارش، صفحه از سرور بازخوانی می‌شود تا وضعیت تازه اعمال شود.
 */
export function Countdown({
  targetIso,
  serverNowIso,
  label,
  doneText,
  tone = "default",
  className,
}: {
  targetIso: string;
  serverNowIso: string;
  label?: string;
  doneText?: string;
  tone?: "default" | "danger";
  className?: string;
}) {
  const router = useRouter();
  const [remaining, setRemaining] = React.useState(() =>
    countdownRemainingMs(targetIso, 0, new Date(serverNowIso).getTime())
  );
  // پس از رسیدن شمارش به صفر، صفحه یک‌بار از سرور تازه می‌شود تا وضعیت
  // واقعی (شروع/پایان) و قفل فرم ارسال بدون Refresh دستی اعمال شود.
  const refreshedOnFinish = React.useRef(false);

  React.useEffect(() => {
    refreshedOnFinish.current = false;
    const offset = serverClockOffsetMs(serverNowIso, Date.now());
    const tick = () => {
      const next = countdownRemainingMs(targetIso, offset, Date.now());
      setRemaining(next);
      if (next <= 0 && !refreshedOnFinish.current) {
        refreshedOnFinish.current = true;
        router.refresh();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [targetIso, serverNowIso, router]);

  const value = parts(remaining);
  const finished = remaining <= 0;

  return (
    <div className={cn("space-y-1", className)}>
      {label ? (
        <p className="text-[11px] font-semibold text-muted-foreground">{label}</p>
      ) : null}
      {finished ? (
        <p className="text-sm font-bold text-muted-foreground">{doneText ?? "پایان یافته"}</p>
      ) : (
        <p
          dir="rtl"
          className={cn(
            "flex items-center gap-1 font-mono text-lg font-extrabold tabular-nums",
            tone === "danger" ? "text-destructive" : "text-foreground"
          )}
        >
          {value.days > 0 ? (
            <span className="rounded-lg bg-surface-inset px-1.5 py-0.5">
              {faNumber(value.days)}
              <span className="ms-1 font-sans text-[10px] font-medium text-muted-foreground">روز</span>
            </span>
          ) : null}
          <span className="rounded-lg bg-surface-inset px-1.5 py-0.5">
            {faNumber(value.hours)}
            <span className="ms-1 font-sans text-[10px] font-medium text-muted-foreground">ساعت</span>
          </span>
          <span className="rounded-lg bg-surface-inset px-1.5 py-0.5">
            {faNumber(value.minutes)}
            <span className="ms-1 font-sans text-[10px] font-medium text-muted-foreground">دقیقه</span>
          </span>
          <span
            className={cn(
              "rounded-lg px-1.5 py-0.5",
              tone === "danger" ? "bg-destructive/10 text-destructive" : "bg-surface-inset"
            )}
          >
            {faNumber(value.seconds)}
            <span className="ms-1 font-sans text-[10px] font-medium text-muted-foreground">ثانیه</span>
          </span>
        </p>
      )}
    </div>
  );
}
