"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAX_MB_FALLBACK } from "./upload-state";

/**
 * مدیریت تصویر کاور دوره — بارگذاری/جابه‌جایی/حذف
 */
export function CoverManager({
  courseId,
  coverUrl,
  onDelete,
}: {
  courseId: number;
  coverUrl: string | null;
  onDelete: () => Promise<{ error?: string } | void>;
}) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  async function handleFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("courseId", String(courseId));
      body.append("file", file);
      const res = await fetch("/api/admin/covers", { method: "POST", body });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "بارگذاری تصویر ناموفق بود.");
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطای غیرمنتظره در بارگذاری");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function handleDelete() {
    setDeleting(true);
    await onDelete();
    setDeleting(false);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="relative flex h-40 items-center justify-center overflow-hidden rounded-xl border border-border bg-gradient-to-br from-violet-100 to-blue-100">
        {coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl} alt="کاور دوره" className="h-full w-full object-cover" />
        ) : (
          <ImagePlus className="size-8 text-violet-300" />
        )}
        {busy ? (
          <div className="absolute inset-0 flex items-center justify-center bg-white/70 backdrop-blur-sm">
            <Loader2 className="size-6 animate-spin text-violet-600" />
          </div>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => inputRef.current?.click()}
          loading={busy}
        >
          <ImagePlus />
          {coverUrl ? "جابه‌جایی تصویر" : "بارگذاری تصویر"}
        </Button>
        {coverUrl ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-red-500 hover:bg-red-50"
            onClick={handleDelete}
            disabled={deleting}
          >
            <Trash2 />
            حذف تصویر
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-slate-400">
        تصویر کاور اختیاری است — JPG، PNG یا WebP تا {MAX_MB_FALLBACK} مگابایت.
      </p>
    </div>
  );
}
