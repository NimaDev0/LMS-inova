"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ImageCropDialog,
  validateCropInput,
} from "@/components/shared/image-crop-dialog";

/**
 * مدیریت تصویر پروفایل با ابزار Crop مربعی (1:1) — مشترک هر سه نقش.
 * خروجی 512×512 بدون کشیدگی به `/api/account/avatar` تحویل می‌شود؛
 * آن API فقط تصویر حساب خودِ کاربر واردشده را تغییر می‌دهد.
 */
export function ProfileImageUploader({
  userId,
  fullName,
  avatarUrl,
  size = "lg",
}: {
  userId: number;
  fullName: string;
  avatarUrl: string | null;
  size?: "lg" | "md";
}) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [cropError, setCropError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const shown = preview ?? avatarUrl;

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
    const localUrl = URL.createObjectURL(cropped);
    try {
      const body = new FormData();
      body.append("file", cropped);
      const res = await fetch("/api/account/avatar", { method: "POST", body });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "بارگذاری تصویر ناموفق بود.");
      }
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return localUrl;
      });
      setDialogOpen(false);
      setFile(null);
      setMessage("تصویر پروفایل با موفقیت به‌روزرسانی شد.");
      router.refresh();
    } catch (e) {
      URL.revokeObjectURL(localUrl);
      setCropError(e instanceof Error ? e.message : "خطای غیرمنتظره در بارگذاری تصویر");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (removing || busy) return;
    setError(null);
    setMessage(null);
    setRemoving(true);
    try {
      const res = await fetch("/api/account/avatar", { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "حذف تصویر ناموفق بود.");
      }
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return null;
      });
      setMessage("تصویر پروفایل حذف شد.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطای غیرمنتظره در حذف تصویر");
    } finally {
      setRemoving(false);
    }
  }

  const boxSize = size === "lg" ? "size-24" : "size-16";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        <span
          className={cn(
            "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-brand-gradient text-2xl font-black text-white shadow-soft",
            boxSize
          )}
        >
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={shown}
              alt={`تصویر پروفایل ${fullName}`}
              className="size-full object-cover"
              width={96}
              height={96}
            />
          ) : fullName.trim().charAt(0) || <UserRound className="size-9" />}
          {busy ? (
            <span className="absolute inset-0 flex items-center justify-center bg-slate-950/40">
              <Loader2 className="size-6 animate-spin text-white" />
            </span>
          ) : null}
        </span>

        <div className="flex flex-wrap gap-2">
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
          <Button
            type="button"
            variant="gradient"
            size="sm"
            loading={busy}
            disabled={removing}
            onClick={() => {
              setError(null);
              inputRef.current?.click();
            }}
          >
            <Camera />
            {shown ? "تغییر تصویر" : "بارگذاری تصویر"}
          </Button>
          {avatarUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-red-500 hover:bg-red-50 hover:text-red-600"
              loading={removing}
              disabled={busy}
              onClick={remove}
            >
              <Trash2 />
              حذف تصویر
            </Button>
          ) : null}
        </div>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        پیش از ذخیره، ابزار برش مربعی (1:1) نمایش داده می‌شود. فرمت‌های مجاز: JPG، JPEG،
        PNG و WebP. تصویر در فضای امن ذخیره می‌شود و فقط برای خود شما و مدیر سامانه قابل
        نمایش است. شناسه کاربر:{" "}
        <span dir="ltr" className="font-mono">
          {userId}
        </span>
      </p>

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
        aspect={1}
        outputWidth={512}
        outputHeight={512}
        title="برش تصویر پروفایل"
        description="تصویر در قاب مربعی نمایش داده می‌شود و در پروفایل به شکل دایره‌ای دیده می‌شود."
        confirmLabel="تأیید و ذخیره تصویر"
        busy={busy}
        error={cropError}
        onConfirm={(cropped) => void upload(cropped)}
      />
    </div>
  );
}
