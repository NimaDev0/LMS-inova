"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { QrCode, ShieldAlert } from "lucide-react";
import { formatJalaliDateTime } from "@/lib/utils";

function remainingLabel(ms: number): string {
  if (ms <= 0) return "پایان یافته";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * نمایش QR زنده جلسه — مناسب پروژکتور
 * شمارش معکوس فقط نمایشی است؛ بسته‌شدن جلسه در سرور انجام می‌شود.
 */
export function QrPanel({
  svg,
  expiresAtISO,
  scanUrl,
}: {
  svg: string;
  expiresAtISO: string;
  scanUrl: string;
}) {
  const router = useRouter();
  const expiresAt = React.useMemo(() => new Date(expiresAtISO).getTime(), [expiresAtISO]);
  const [remaining, setRemaining] = React.useState(() => expiresAt - Date.now());
  const refreshed = React.useRef(false);

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      const next = expiresAt - Date.now();
      setRemaining(next);
      if (next <= 0 && !refreshed.current) {
        refreshed.current = true;
        window.clearInterval(timer);
        router.refresh();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt, router]);

  return (
    <div className="flex w-full min-w-0 flex-col items-center gap-4 rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
        <QrCode className="size-5 text-violet-600" />
        QR زنده جلسه
      </div>

      <div
        className="w-full max-w-xs rounded-2xl bg-white p-3 [&>svg]:h-auto [&>svg]:w-full"
        // SVG از کتابخانه سرور qrcode تولید شده و ورودی کاربر نیست
        dangerouslySetInnerHTML={{ __html: svg }}
      />

      <div className="w-full text-center">
        <p className="text-xs text-slate-500">
          زمان باقی‌مانده:{" "}
          <span className="font-bold tabular-nums text-violet-700" dir="ltr">
            {remainingLabel(remaining)}
          </span>
        </p>
        <p className="mt-1 text-[11px] text-slate-400">
          پایان خودکار: {formatJalaliDateTime(expiresAtISO)}
        </p>
      </div>

      <p className="flex w-full items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
        این QR فقط برای هنرجویان همین دوره و تا پایان جلسه معتبر است. با پایان جلسه فوراً باطل
        می‌شود.
      </p>

      <p dir="ltr" className="w-full break-all text-center text-[10px] leading-relaxed text-slate-300">
        {scanUrl}
      </p>
    </div>
  );
}
