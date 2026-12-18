"use client";

import * as React from "react";
import { ImageUp, Loader2, Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** پسوندها و انواع مجاز تصویر ورودی برای Crop */
export const CROP_ALLOWED_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
/** سقف حجم تصویر ورودی (مگابایت) — خروجی Crop همیشه سبک‌تر است */
export const CROP_MAX_INPUT_MB = 15;

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

/** بررسی سریع نوع و حجم فایل پیش از نمایش ابزار Crop */
export function validateCropInput(file: File): string | null {
  if (!CROP_ALLOWED_TYPES.includes(file.type)) {
    return "فقط تصاویر JPG، JPEG، PNG و WebP مجاز هستند.";
  }
  if (file.size <= 0) return "فایل انتخاب‌شده خالی است.";
  if (file.size > CROP_MAX_INPUT_MB * 1024 * 1024) {
    return `حجم تصویر باید کمتر از ${CROP_MAX_INPUT_MB} مگابایت باشد.`;
  }
  return null;
}

/** آیا مرورگر خروجی WebP می‌دهد؟ */
function supportsWebp(): boolean {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    return canvas.toDataURL("image/webp").startsWith("data:image/webp");
  } catch {
    return false;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface ImageCropDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** فایل انتخاب‌شده برای برش */
  file: File | null;
  /** انتخاب تصویر دیگر (داخل دیالوگ) */
  onFileChange: (file: File) => void;
  /** نسبت برش: 16/9 برای کاور دوره، 1 برای تصویر پروفایل */
  aspect: number;
  /** ابعاد خروجی نهایی (باید با نسبت هم‌خوان باشد) */
  outputWidth: number;
  outputHeight: number;
  title: string;
  description: string;
  confirmLabel?: string;
  busy?: boolean;
  error?: string | null;
  /** تأیید برش — فایل خروجی آماده تحویل به API آپلود است */
  onConfirm: (cropped: File) => void;
}

/**
 * ابزار مشترک برش تصویر (Crop) — بدون کتابخانه بیرونی، مبتنی بر Canvas.
 * جابه‌جایی با کشیدن (ماوس/لمس)، بزرگ‌نمایی با دکمه یا لغزنده، بازنشانی و
 * انتخاب مجدد تصویر. خروجی همیشه با نسبت ثابت و بدون کشیدگی است.
 */
export function ImageCropDialog({
  open,
  onOpenChange,
  file,
  onFileChange,
  aspect,
  outputWidth,
  outputHeight,
  title,
  description,
  confirmLabel = "تأیید و ذخیره",
  busy = false,
  error = null,
  onConfirm,
}: ImageCropDialogProps) {
  const frameRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const dragRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const [objectUrl, setObjectUrl] = React.useState<string | null>(null);
  const [image, setImage] = React.useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [frame, setFrame] = React.useState({ w: 0, h: 0 });
  const [zoom, setZoom] = React.useState(1);
  const [offset, setOffset] = React.useState({ x: 0, y: 0 });
  const [dragging, setDragging] = React.useState(false);
  const [preparing, setPreparing] = React.useState(false);
  const [cropError, setCropError] = React.useState<string | null>(null);

  // ساخت آدرس موقت تصویر انتخاب‌شده و بارگذاری آن
  React.useEffect(() => {
    if (!open || !file) {
      setImage(null);
      setLoadError(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    setImage(null);
    setLoadError(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });

    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) setImage(img);
      else setLoadError("تصویر قابل خواندن نیست.");
    };
    img.onerror = () => setLoadError("تصویر انتخاب‌شده معتبر نیست یا پشتیبانی نمی‌شود.");
    img.src = url;

    return () => {
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(url);
      setObjectUrl((current) => (current === url ? null : current));
    };
  }, [open, file]);

  // اندازه قاب برش (برای محاسبه محدوده و خروجی بدون کشیدگی)
  React.useEffect(() => {
    const el = frameRef.current;
    if (!open || !el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setFrame({ w: rect.width, h: rect.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, image]);

  const geometry = React.useMemo(() => {
    if (!image || frame.w <= 0 || frame.h <= 0) return null;
    const iw = image.naturalWidth;
    const ih = image.naturalHeight;
    const baseScale = Math.max(frame.w / iw, frame.h / ih);
    const scale = baseScale * zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    const maxX = Math.max(0, (dw - frame.w) / 2);
    const maxY = Math.max(0, (dh - frame.h) / 2);
    return { iw, ih, baseScale, scale, dw, dh, maxX, maxY };
  }, [image, frame.w, frame.h, zoom]);

  const clampOffset = React.useCallback(
    (x: number, y: number, geo: { maxX: number; maxY: number } | null) => {
      if (!geo) return { x: 0, y: 0 };
      return { x: clamp(x, -geo.maxX, geo.maxX), y: clamp(y, -geo.maxY, geo.maxY) };
    },
    []
  );

  // پس از تغییر Zoom، محدوده جابه‌جایی دوباره اعمال می‌شود
  React.useEffect(() => {
    if (!geometry) return;
    setOffset((prev) => {
      const next = clampOffset(prev.x, prev.y, geometry);
      if (next.x === prev.x && next.y === prev.y) return prev;
      return next;
    });
  }, [geometry, clampOffset]);

  function changeZoom(next: number) {
    setZoom(clamp(Math.round(next * 100) / 100, MIN_ZOOM, MAX_ZOOM));
  }

  function reset() {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (busy || !geometry) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // برخی مرورگرها Pointer Capture را برای رویدادهای لمسی خاص رد می‌کنند؛ کشیدن ادامه دارد
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    };
    setDragging(true);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const x = drag.originX + (event.clientX - drag.startX);
    const y = drag.originY + (event.clientY - drag.startY);
    setOffset(clampOffset(x, y, geometry));
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function pickAnother() {
    if (busy) return;
    inputRef.current?.click();
  }

  function handlePick(event: React.ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0];
    if (event.target) event.target.value = "";
    if (!next) return;
    onFileChange(next);
  }

  async function confirm() {
    if (busy || preparing || !image || !geometry) return;
    setPreparing(true);
    setCropError(null);
    try {
      const { iw, ih, scale, dw, dh, maxX, maxY } = geometry;
      const x = clamp(offset.x, -maxX, maxX);
      const y = clamp(offset.y, -maxY, maxY);

      // مستطیل مبدأ در مختصات تصویر اصلی
      const sx = (dw - frame.w) / 2 / scale - x / scale;
      const sy = (dh - frame.h) / 2 / scale - y / scale;
      const sw = Math.min(iw, frame.w / scale);
      const sh = Math.min(ih, frame.h / scale);
      const safeSx = clamp(sx, 0, Math.max(0, iw - sw));
      const safeSy = clamp(sy, 0, Math.max(0, ih - sh));

      const canvas = document.createElement("canvas");
      canvas.width = outputWidth;
      canvas.height = outputHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("draw");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, safeSx, safeSy, sw, sh, 0, 0, outputWidth, outputHeight);

      const useWebp = supportsWebp();
      const mime = useWebp ? "image/webp" : "image/jpeg";
      const ext = useWebp ? "webp" : "jpg";

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, mime, 0.9)
      );
      if (!blob) throw new Error("blob");

      const baseName = (file?.name ?? "image").replace(/\.[^.]+$/, "") || "image";
      const outFile = new File([blob], `${baseName}-crop.${ext}`, { type: blob.type || mime });
      onConfirm(outFile);
    } catch {
      setCropError("ساخت خروجی برش ناموفق بود. دوباره تلاش کنید.");
    } finally {
      setPreparing(false);
    }
  }

  const displayError = error ?? loadError ?? cropError;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && (busy || preparing)) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handlePick}
        />

        <div className="space-y-3">
          <div
            ref={frameRef}
            className={cn(
              "relative mt-8 mx-auto w-full touch-none select-none overflow-hidden rounded-xl border border-border bg-slate-950/80",
              dragging ? "cursor-grabbing" : "cursor-grab"
            )}
            style={{
              aspectRatio: String(aspect),
              maxWidth: aspect >= 1 ? 560 : 360,
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            role="application"
            aria-label="محدوده برش تصویر؛ برای جابه‌جایی بکشید"
          >
            {objectUrl && geometry ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={objectUrl}
                alt="پیش‌نمایش برش"
                draggable={false}
                className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                style={{
                  width: geometry.dw,
                  height: geometry.dh,
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                }}
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-white/70">
                <Loader2 className="size-6 animate-spin" />
              </div>
            )}

            {/* خطوط راهنمای برش */}
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/35" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/35" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/35" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/35" />
              <div className="absolute inset-0 border-2 border-white/70" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-inset px-3 py-2">
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              title="کوچک‌نمایی"
              aria-label="کوچک‌نمایی"
              onClick={() => changeZoom(zoom - ZOOM_STEP)}
              disabled={busy || zoom <= MIN_ZOOM}
            >
              <Minus />
            </Button>
            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.05}
              value={zoom}
              onChange={(e) => changeZoom(Number(e.target.value))}
              disabled={busy}
              aria-label="میزان بزرگ‌نمایی"
              className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[var(--primary)]"
            />
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              title="بزرگ‌نمایی"
              aria-label="بزرگ‌نمایی"
              onClick={() => changeZoom(zoom + ZOOM_STEP)}
              disabled={busy || zoom >= MAX_ZOOM}
            >
              <Plus />
            </Button>
            <span className="w-12 text-center text-[11px] font-semibold text-muted-foreground" dir="ltr">
              {Math.round(zoom * 100)}%
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 mb-2">
            <Button type="button" variant="outline" size="sm" onClick={reset} disabled={busy || preparing}>
              <RotateCcw />
              بازنشانی برش
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={pickAnother} disabled={busy || preparing}>
              <ImageUp />
              انتخاب تصویر دیگر
            </Button>
          </div>

          {displayError ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
              {displayError}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="gradient"
            onClick={confirm}
            loading={busy || preparing}
            disabled={!image || !geometry || Boolean(loadError)}
          >
            {confirmLabel}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={busy || preparing}
          >
            لغو
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
