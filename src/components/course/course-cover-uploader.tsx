"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CourseCover } from "@/components/course/course-cover";
import {
  ImageCropDialog,
  validateCropInput,
} from "@/components/shared/image-crop-dialog";

/**
 * بارگذاری کاور دوره با ابزار Crop (فقط پنل ادمین)
 * خروجی برش‌خورده 16:9 (1280×720، WebP در صورت پشتیبانی) به Route امن
 * `/api/admin/covers` تحویل می‌شود؛ سپس همه پنل‌ها از همان کاور استفاده می‌کنند.
 */
export function CourseCoverUploader({
  courseId,
  coverImage,
  onDelete,
}: {
  courseId: number;
  coverImage: string | null;
  onDelete: () => Promise<{ error?: string } | void>;
}) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [cropError, setCropError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  function chooseFile(next: File) {
    const validation = validateCropInput(next);
    if (validation) {
      setError(validation);
      return;
    }
    setError(null);
    setMessage(null);
    setCropError(null);
    setFile(next);
    setDialogOpen(true);
  }

  async function upload(cropped: File) {
    if (busy) return;
    setBusy(true);
    setCropError(null);
    try {
      const body = new FormData();
      body.append("courseId", String(courseId));
      body.append("file", cropped);
      const res = await fetch("/api/admin/covers", { method: "POST", body });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "بارگذاری تصویر ناموفق بود.");
      }
      setDialogOpen(false);
      setFile(null);
      setMessage("کاور دوره با موفقیت ذخیره شد.");
      router.refresh();
    } catch (e) {
      setCropError(e instanceof Error ? e.message : "خطای غیرمنتظره در بارگذاری تصویر");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (deleting || busy) return;
    setDeleting(true);
    setError(null);
    setMessage(null);
    try {
      const result = await onDelete();
      if (result && "error" in result && result.error) {
        setError(result.error);
        return;
      }
      setMessage("تصویر کاور حذف شد.");
      router.refresh();
    } catch {
      setError("حذف تصویر ناموفق بود.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-xl border border-border">
        <CourseCover
          courseId={courseId}
          coverImage={coverImage}
          alt="کاور دوره"
          className="group-hover:scale-100"
          priority
          sizes="(min-width: 1024px) 380px, 100vw"
        />
        {busy ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/50 text-xs font-semibold text-white backdrop-blur-sm">
            <Loader2 className="size-6 animate-spin" />
            در حال ذخیره کاور…
          </div>
        ) : null}
        {!coverImage && !busy ? (
          <span className="absolute bottom-2 start-2 rounded-full bg-black/35 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur">
            تصویر پیش‌فرض
          </span>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          {message}
        </p>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const next = e.target.files?.[0];
          if (e.target) e.target.value = "";
          if (next) chooseFile(next);
        }}
      />

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="gradient"
          size="sm"
          onClick={() => {
            setError(null);
            inputRef.current?.click();
          }}
          loading={busy}
          disabled={deleting}
        >
          <ImagePlus />
          {coverImage ? "تغییر کاور" : "انتخاب کاور"}
        </Button>
        {coverImage ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-red-500 hover:bg-red-50"
            onClick={handleDelete}
            loading={deleting}
            disabled={busy}
          >
            <Trash2 />
            حذف تصویر
          </Button>
        ) : null}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        پیش از ذخیره، کادر برش 16:9 نمایش داده می‌شود. می‌توانید تصویر را جابه‌جا و
        بزرگ‌نمایی کنید. فرمت‌های مجاز: JPG، PNG و WebP.
      </p>

      <ImageCropDialog
        open={dialogOpen}
        onOpenChange={(next) => {
          if (!next && busy) return;
          setDialogOpen(next);
          if (!next) {
            setFile(null);
            setCropError(null);
          }
        }}
        file={file}
        onFileChange={chooseFile}
        aspect={16 / 9}
        outputWidth={1280}
        outputHeight={720}
        title="برش کاور دوره"
        description="کادر 16:9 مطابق کارت دوره است. محدوده دلخواه را انتخاب کنید."
        confirmLabel="تأیید و ذخیره کاور"
        busy={busy}
        error={cropError}
        onConfirm={(cropped) => void upload(cropped)}
      />
    </div>
  );
}
