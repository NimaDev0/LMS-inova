"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  QrCode,
  ScanLine,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";

type CameraState = "idle" | "starting" | "running" | "denied" | "unsupported";
type ResultTone = "success" | "error" | "info";

interface ScanResponse {
  ok?: boolean;
  code?: string;
  message?: string;
  error?: string;
}

/** استخراج کد از متن QR (لینک یا خود توکن) */
function extractCode(raw: string): string {
  const text = raw.trim();
  if (!text) return "";
  try {
    const url = new URL(text);
    const code = url.searchParams.get("code");
    if (code) return code.trim();
  } catch {
    // متن QR یک لینک نبود؛ همان مقدار خام بررسی می‌شود
  }
  return text;
}

/**
 * اسکنر QR هنرجو
 * دوربین مرورگر (getUserMedia) + jsQR؛ در صورت پشتیبانی نبودن، ورود دستی کد.
 * احراز هویت و عضویت دوره فقط در سرور بررسی می‌شود.
 */
export function AttendanceScanClient({ initialCode }: { initialCode: string | null }) {
  const router = useRouter();
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const handlingRef = React.useRef(false);

  const [camera, setCamera] = React.useState<CameraState>("idle");
  const [code, setCode] = React.useState(initialCode ?? "");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ tone: ResultTone; text: string } | null>(null);

  const stopCamera = React.useCallback(() => {
    if (rafRef.current !== null) {
      window.clearTimeout(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamera("idle");
  }, []);

  React.useEffect(() => () => stopCamera(), [stopCamera]);

  const submit = React.useCallback(
    async (rawCode: string) => {
      const token = extractCode(rawCode);
      if (!token) {
        setResult({ tone: "error", text: "کد QR را وارد کنید یا اسکن نمایید." });
        return;
      }
      setBusy(true);
      setResult(null);
      try {
        const response = await fetch("/api/attendance/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = (await response.json().catch(() => null)) as ScanResponse | null;

        if (response.status === 401) {
          setResult({
            tone: "error",
            text: "برای ثبت حضور باید وارد حساب خود شوید.",
          });
          return;
        }
        if (!response.ok && !data?.message) {
          setResult({
            tone: "error",
            text: data?.error ?? "ثبت حضور ناموفق بود؛ دوباره تلاش کنید.",
          });
          return;
        }

        if (data?.ok) {
          setResult({ tone: "success", text: data.message ?? "حضور شما ثبت شد." });
          stopCamera();
          setCode("");
          router.refresh();
        } else {
          setResult({
            tone: data?.code === "DUPLICATE" ? "info" : "error",
            text: data?.message ?? "ثبت حضور انجام نشد.",
          });
        }
      } catch {
        setResult({ tone: "error", text: "خطای شبکه؛ اتصال خود را بررسی کنید." });
      } finally {
        setBusy(false);
      }
    },
    [router, stopCamera]
  );

  // ثبت خودکار کدی که از دوربین سیستم‌عامل با لینک QR باز شده است
  const autoSubmitted = React.useRef(false);
  React.useEffect(() => {
    if (initialCode && !autoSubmitted.current) {
      autoSubmitted.current = true;
      void submit(initialCode);
    }
  }, [initialCode, submit]);

  async function startCamera() {
    setResult(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCamera("unsupported");
      return;
    }

    setCamera("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCamera("running");

      const tick = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || handlingRef.current) {
          rafRef.current = window.setTimeout(tick, 250);
          return;
        }
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          const width = video.videoWidth;
          const height = video.videoHeight;
          if (width && height) {
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            if (context) {
              context.drawImage(video, 0, 0, width, height);
              const image = context.getImageData(0, 0, width, height);
              const found = jsQR(image.data, image.width, image.height, {
                inversionAttempts: "dontInvert",
              });
              if (found?.data) {
                handlingRef.current = true;
                stopCamera();
                setCode(extractCode(found.data));
                void submit(found.data).finally(() => {
                  handlingRef.current = false;
                });
                return;
              }
            }
          }
        }
        rafRef.current = window.setTimeout(tick, 250);
      };
      tick();
    } catch {
      setCamera("denied");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {camera === "running" ? (
          <Button type="button" variant="outline" onClick={stopCamera}>
            <CameraOff />
            بستن دوربین
          </Button>
        ) : (
          <Button
            type="button"
            variant="gradient"
            onClick={startCamera}
            loading={camera === "starting"}
          >
            <Camera />
            فعال‌سازی دوربین و اسکن
          </Button>
        )}
        <span className="text-xs text-slate-500">
          {camera === "running"
            ? "دوربین فعال است؛ QR جلسه را داخل کادر بگیرید."
            : camera === "denied"
              ? "دسترسی به دوربین رد شد. می‌توانید کد QR را دستی وارد کنید."
              : camera === "unsupported"
                ? "این مرورگر از دوربین پشتیبانی نمی‌کند؛ از دوربین سیستم‌عامل یا ورود دستی استفاده کنید."
                : "برای اسکن، دسترسی دوربین را با اجازه مرورگر فعال کنید."}
        </span>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-border bg-slate-950">
        <video
          ref={videoRef}
          className="aspect-[4/3] w-full object-cover"
          muted
          playsInline
        />
        {camera !== "running" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/80 text-center text-white/80">
            <ScanLine className="size-10" />
            <p className="text-xs font-semibold">پیش‌نمایش دوربین</p>
          </div>
        ) : (
          <div
            className="pointer-events-none absolute inset-8 rounded-xl border-2 border-white/70"
            aria-hidden="true"
          />
        )}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-card p-4">
        <Label htmlFor="attendance-code">
          <QrCode className="size-4 text-violet-500" />
          کد QR (یا لینک اسکن)
        </Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="attendance-code"
            dir="ltr"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="کد دریافتی از QR جلسه"
            autoComplete="off"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => void submit(code)}
            loading={busy}
            disabled={!code.trim()}
          >
            <CheckCircle2 />
            ثبت حضور
          </Button>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-400">
          اسکن QR فقط نشان می‌دهد کد جلسه معتبر است؛ تأیید حضور فیزیکی در کلاس انجام نمی‌شود.
          ثبت نهایی زمانی معتبر است که با حساب هنرجوی خودتان وارد شده باشید.
        </p>
      </div>

      {result ? (
        <div
          role="status"
          className={
            result.tone === "success"
              ? "flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold leading-relaxed text-emerald-700"
              : result.tone === "info"
                ? "flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold leading-relaxed text-amber-700"
                : "flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold leading-relaxed text-red-700"
          }
        >
          {result.tone === "success" ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          ) : result.tone === "info" ? (
            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          ) : (
            <XCircle className="mt-0.5 size-4 shrink-0" />
          )}
          <span>{result.text}</span>
        </div>
      ) : null}
    </div>
  );
}
