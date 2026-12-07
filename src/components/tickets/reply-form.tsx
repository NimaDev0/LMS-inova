"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { SendHorizonal, Paperclip, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea, Label, FieldError } from "@/components/ui/inputs";

const ACCEPT = ".jpg,.jpeg,.png,.pdf,.docx,.pptx,.zip";

/**
 * فرم ارسال پیام در تیکت — با پیوست فایل/تصویر
 * (اشتراکی بین پنل هنرجو، مدرس و ادمین)
 */
export function TicketReplyForm({
  ticketId,
  maxFiles,
  maxMb,
  disabled = false,
  disabledHint,
  placeholder = "پاسخ خود را بنویسید…",
  submitLabel = "ارسال پیام",
}: {
  ticketId: number;
  maxFiles: number;
  maxMb: number;
  disabled?: boolean;
  disabledHint?: string;
  placeholder?: string;
  submitLabel?: string;
}) {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [body, setBody] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (next.length >= maxFiles) break;
      if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setFiles(next.slice(0, maxFiles));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (body.trim().length === 0) {
      setError("متن پیام را وارد کنید.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("messageBody", body.trim());
      for (const f of files) fd.append("files", f);

      const res = await fetch(`/api/tickets/${ticketId}/messages`, {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "ارسال پیام ناموفق بود.");
      }
      setBody("");
      setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
      setDone(true);
      setTimeout(() => setDone(false), 2500);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره");
    } finally {
      setBusy(false);
    }
  }

  if (disabled) {
    return (
      <p className="rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-4 text-center text-sm font-semibold text-amber-700">
        {disabledHint ?? "امکان ارسال پیام در این مکالمه وجود ندارد."}
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor={`reply-body-${ticketId}`}>پیام جدید</Label>
        <Textarea
          id={`reply-body-${ticketId}`}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          placeholder={placeholder}
          disabled={busy}
        />
      </div>

      {/* فایل‌های انتخاب‌شده */}
      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${f.size}`}
              className="flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50/70 px-3 py-1 text-xs font-semibold text-violet-700"
            >
              <span dir="ltr" className="max-w-40 truncate">{f.name}</span>
              <button
                type="button"
                onClick={() => setFiles(files.filter((_, idx) => idx !== i))}
                className="cursor-pointer rounded-full p-0.5 text-violet-400 transition-colors hover:bg-violet-100 hover:text-violet-700"
                aria-label={`حذف ${f.name}`}
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <input
        ref={fileRef}
        type="file"
        className="hidden"
        accept={ACCEPT}
        multiple
        onChange={(e) => addFiles(e.target.files)}
      />

      {error ? <FieldError message={error} /> : null}
      {done ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">
          پیام با موفقیت ارسال شد.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="gradient" loading={busy}>
          <SendHorizonal />
          {submitLabel}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => fileRef.current?.click()}
          disabled={busy || files.length >= maxFiles}
          title="پیوست فایل یا تصویر"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Paperclip />}
          پیوست ({files.length}/{maxFiles})
        </Button>
        <span className="text-xs text-slate-400">
          فرمت‌های مجاز: JPG، PNG، PDF، DOCX، PPTX، ZIP — هر فایل تا {maxMb} مگابایت
        </span>
      </div>
    </form>
  );
}
