"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ALLOWED_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const MAX_MB = 2;

/**
 * مدیریت تصویر پروفایل — بارگذاری، پیش‌نمایش، تغییر و حذف
 * تمام اعتبارسنجی‌های امنیتی در Route سرور تکرار می‌شوند؛
 * بررسی‌های این‌جا فقط برای بازخورد سریع به کاربر است.
 */
export function AvatarManager({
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
  const [preview, setPreview] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const shown = preview ?? avatarUrl;

  async function upload(file: File) {
    setError(null);
    setMessage(null);

    if (!ALLOWED_TYPES.includes(file.type)) {
      setError("فقط تصاویر JPG، JPEG، PNG و WebP مجاز هستند.");
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`حجم تصویر باید کمتر از ${MAX_MB} مگابایت باشد.`);
      return;
    }

    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(file));
    setBusy(true);

    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/account/avatar", { method: "POST", body });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "بارگذاری تصویر ناموفق بود.");
      }
      setMessage("تصویر پروفایل با موفقیت به‌روزرسانی شد.");
      router.refresh();
    } catch (e) {
      if (preview) URL.revokeObjectURL(preview);
      setPreview(null);
      setError(e instanceof Error ? e.message : "خطای غیرمنتظره در بارگذاری تصویر");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove() {
    setError(null);
    setMessage(null);
    setRemoving(true);
    try {
      const res = await fetch("/api/account/avatar", { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "حذف تصویر ناموفق بود.");
      }
      if (preview) URL.revokeObjectURL(preview);
      setPreview(null);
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
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
          />
          <Button
            type="button"
            variant="gradient"
            size="sm"
            loading={busy}
            onClick={() => inputRef.current?.click()}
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
              onClick={remove}
            >
              <Trash2 />
              حذف تصویر
            </Button>
          ) : null}
        </div>
      </div>

      <p className="text-xs leading-relaxed text-slate-400">
        فرمت‌های مجاز: JPG، JPEG، PNG و WebP — حداکثر {MAX_MB} مگابایت. تصویر در فضای امن
        ذخیره می‌شود و فقط برای خود شما و مدیر سامانه قابل نمایش است. شناسه کاربر:{" "}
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
    </div>
  );
}
