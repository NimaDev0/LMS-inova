"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";

type CameraStatus = "idle" | "starting" | "ready" | "error";
type ResultTone = "success" | "error" | "info";

interface CameraOption {
  deviceId: string;
  label: string;
}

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

/** تبدیل خطای getUserMedia به پیام فارسی قابل فهم */
function cameraErrorMessage(error: unknown): string {
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name ?? "")
      : "";

  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "دسترسی به دوربین داده نشد. اگر مجوز دوربین را رد کرده‌اید، از تنظیمات مرورگر برای این سایت اجازه دهید و دوباره تلاش کنید.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "دوربینی روی این دستگاه پیدا نشد. می‌توانید کد QR را دستی وارد کنید.";
    case "NotReadableError":
    case "TrackStartError":
      return "دوربین در حال استفاده توسط برنامه دیگری است یا در دسترس نیست. برنامه‌های دیگر را ببندید و دوباره تلاش کنید.";
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return "دوربین انتخاب‌شده با تنظیمات موردنیاز سازگار نیست. دوربین دیگری را انتخاب کنید یا دوباره تلاش کنید.";
    case "SecurityError":
      return "مرورگر به دلیل امنیتی اجازه دسترسی به دوربین را نداد. صفحه را از طریق HTTPS یا localhost باز کنید.";
    case "AbortError":
      return "راه‌اندازی دوربین لغو شد. دوباره تلاش کنید.";
    case "NotSupportedError":
    case "TypeError":
      return "این مرورگر از دوربین پشتیبانی نمی‌کند. از دوربین سیستم‌عامل یا ورود دستی کد استفاده کنید.";
    default:
      return "راه‌اندازی دوربین ناموفق بود. مجوز دوربین و اتصال دستگاه را بررسی کنید و دوباره تلاش کنید.";
  }
}

function defaultDeviceLabel(device: MediaDeviceInfo, index: number): string {
  if (device.label) return device.label;
  return device.kind === "videoinput" ? `دوربین ${index + 1}` : "دوربین";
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
  const startingRef = React.useRef(false);
  const requestIdRef = React.useRef(0);
  const mountedRef = React.useRef(true);

  const [status, setStatus] = React.useState<CameraStatus>("idle");
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [devices, setDevices] = React.useState<CameraOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = React.useState<string>("");
  const [code, setCode] = React.useState(initialCode ?? "");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ tone: ResultTone; text: string } | null>(null);

  /** آزادسازی کامل Trackهای دوربین و توقف حلقه اسکن (بدون تغییر state) */
  const releaseCamera = React.useCallback(() => {
    requestIdRef.current += 1;
    if (rafRef.current !== null) {
      window.clearTimeout(rafRef.current);
      rafRef.current = null;
    }
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    handlingRef.current = false;
  }, []);

  const stopCamera = React.useCallback(() => {
    releaseCamera();
    setStatus("idle");
    setCameraError(null);
  }, [releaseCamera]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releaseCamera();
    };
  }, [releaseCamera]);

  const refreshDevices = React.useCallback(async (preferredId?: string) => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all.filter((device) => device.kind === "videoinput");
      const options = videoInputs.map((device, index) => ({
        deviceId: device.deviceId,
        label: defaultDeviceLabel(device, index),
      }));
      if (!mountedRef.current) return;
      setDevices(options);
      if (options.length > 0) {
        setSelectedDeviceId((current) => {
          if (preferredId && options.some((o) => o.deviceId === preferredId)) return preferredId;
          if (current && options.some((o) => o.deviceId === current)) return current;
          return options[0]!.deviceId;
        });
      }
    } catch {
      // فهرست دوربین‌ها اختیاری است؛ اسکن با دوربین پیش‌فرض ادامه پیدا می‌کند
    }
  }, []);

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

  const attachStream = React.useCallback(async (video: HTMLVideoElement, stream: MediaStream) => {
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    try {
      await video.play();
    } catch {
      // برخی مرورگرها تا آماده‌شدن فراداده‌ها پخش را رد می‌کنند
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        video.addEventListener("loadedmetadata", finish, { once: true });
        window.setTimeout(finish, 1500);
      });
      await video.play().catch(() => undefined);
    }
  }, []);

  const startCamera = React.useCallback(
    async (deviceId?: string) => {
      // جلوگیری از اجرای هم‌زمان چند Stream یا چند Scanner
      if (startingRef.current) return;

      setResult(null);
      setCameraError(null);

      if (typeof window === "undefined" || typeof navigator === "undefined") return;

      if (window.isSecureContext === false) {
        setStatus("error");
        setCameraError(
          "دسترسی به دوربین فقط در صفحه امن (HTTPS یا localhost) ممکن است. صفحه را از طریق آدرس امن باز کنید."
        );
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        setCameraError(
          "این مرورگر از دوربین پشتیبانی نمی‌کند یا دسترسی به آن محدود شده است. از دوربین سیستم‌عامل یا ورود دستی کد استفاده کنید."
        );
        return;
      }

      startingRef.current = true;
      const requestId = ++requestIdRef.current;
      // هر Stream قبلی قبل از درخواست جدید آزاد می‌شود
      if (streamRef.current || rafRef.current !== null) {
        releaseCamera();
        requestIdRef.current = requestId;
      }

      setStatus("starting");

      try {
        const videoConstraints: MediaTrackConstraints = deviceId
          ? { deviceId: { exact: deviceId } }
          : { facingMode: { ideal: "environment" } };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        // اگر در این فاصله صفحه بسته شد یا درخواست جدیدی شروع شد، Stream را آزاد کن
        if (!mountedRef.current || requestIdRef.current !== requestId) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            if (streamRef.current !== stream) return;
            releaseCamera();
            if (mountedRef.current) {
              setStatus("error");
              setCameraError(
                "دوربین قطع شد یا توسط برنامه دیگری اشغال شد. دوباره تلاش کنید."
              );
            }
          };
          const settings = videoTrack.getSettings?.();
          if (settings?.deviceId) {
            void refreshDevices(settings.deviceId);
          } else {
            void refreshDevices();
          }
        }

        if (videoRef.current) {
          await attachStream(videoRef.current, stream);
        }

        if (!mountedRef.current || requestIdRef.current !== requestId) {
          releaseCamera();
          return;
        }

        setStatus("ready");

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
      } catch (error) {
        if (!mountedRef.current || requestIdRef.current !== requestId) return;
        releaseCamera();
        setStatus("error");
        setCameraError(cameraErrorMessage(error));
      } finally {
        startingRef.current = false;
      }
    },
    [attachStream, refreshDevices, releaseCamera, stopCamera, submit]
  );

  function handleDeviceChange(nextDeviceId: string) {
    setSelectedDeviceId(nextDeviceId);
    if (status === "ready" || status === "starting") {
      void startCamera(nextDeviceId);
    }
  }

  const isRunning = status === "ready";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {isRunning ? (
          <Button type="button" variant="outline" onClick={stopCamera}>
            <CameraOff />
            بستن دوربین
          </Button>
        ) : (
          <Button
            type="button"
            variant="gradient"
            onClick={() => void startCamera(selectedDeviceId || undefined)}
            loading={status === "starting"}
            disabled={status === "starting"}
          >
            {status === "error" ? <RefreshCw /> : <Camera />}
            {status === "error" ? "تلاش مجدد برای دوربین" : "فعال‌سازی دوربین و اسکن"}
          </Button>
        )}

        <span
          className={
            status === "ready"
              ? "inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"
              : status === "starting"
                ? "inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700"
                : status === "error"
                  ? "inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700"
                  : "inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600"
          }
          role="status"
        >
          <span
            className={
              status === "ready"
                ? "size-1.5 rounded-full bg-emerald-500"
                : status === "starting"
                  ? "size-1.5 animate-pulse rounded-full bg-violet-500"
                  : status === "error"
                    ? "size-1.5 rounded-full bg-red-500"
                    : "size-1.5 rounded-full bg-slate-400"
            }
            aria-hidden="true"
          />
          {status === "ready"
            ? "آماده اسکن"
            : status === "starting"
              ? "در حال راه‌اندازی دوربین"
              : status === "error"
                ? "خطا در دوربین"
                : "دوربین متوقف است"}
        </span>
      </div>

      {devices.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="camera-device" className="text-xs text-slate-500">
            <Camera className="size-4 text-violet-500" />
            انتخاب دوربین
          </Label>
          <select
            id="camera-device"
            value={selectedDeviceId}
            onChange={(event) => handleDeviceChange(event.target.value)}
            disabled={status === "starting"}
            className="h-9 rounded-lg border border-border bg-card px-2 text-xs font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-55"
          >
            {devices.map((device) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <p className="text-xs text-slate-500">
        {status === "ready"
          ? "دوربین فعال است؛ QR جلسه را داخل کادر بگیرید."
          : status === "starting"
            ? "در حال دریافت مجوز و راه‌اندازی دوربین؛ لطفاً صبر کنید..."
            : status === "error"
              ? (cameraError ?? "راه‌اندازی دوربین ناموفق بود.")
              : "دوربین متوقف است. برای اسکن، دکمه فعال‌سازی دوربین را بزنید."}
      </p>

      {status === "error" && cameraError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold leading-relaxed text-red-700"
        >
          <XCircle className="mt-0.5 size-4 shrink-0" />
          <span>{cameraError}</span>
        </div>
      ) : null}

      <div className="relative overflow-hidden rounded-xl border border-border bg-slate-950">
        <video
          ref={videoRef}
          className="aspect-[4/3] w-full object-cover"
          muted
          playsInline
          autoPlay
        />
        {status !== "ready" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/80 text-center text-white/80">
            <ScanLine className="size-10" />
            <p className="text-xs font-semibold">
              {status === "starting"
                ? "در حال راه‌اندازی دوربین..."
                : status === "error"
                  ? "دوربین در دسترس نیست"
                  : "پیش‌نمایش دوربین"}
            </p>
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
