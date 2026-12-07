"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Lock, Paperclip, Send, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea, Label, FieldError } from "@/components/ui/inputs";
import { COMPETITION_EXTENSION_LABELS } from "@/lib/validation";
import { faNumber } from "@/lib/utils";

/** فرم ارسال پاسخ مسابقه — قفل سرورمحور؛ هر ارسال یک نسخه جدید است */
export function CompetitionSubmissionForm({
  competitionId,
  allowed,
  reason,
  nextVersionNo,
  allowedExtensions,
  maxFileSizeMb,
}: {
  competitionId: number;
  allowed: boolean;
  reason?: string;
  nextVersionNo: number;
  allowedExtensions: string[];
  maxFileSizeMb: number;
}) {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [note, setNote] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  const accept = allowedExtensions.map((ext) => `.${ext}`).join(",");

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const file of Array.from(list)) {
      if (next.length >= 5) break;
      if (!next.some((f) => f.name === file.name && f.size === file.size)) next.push(file);
    }
    setFiles(next.slice(0, 5));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (files.length === 0) return setError("حداقل یک فایل برای پاسخ انتخاب کنید.");

    setBusy(true);
    try {
      const form = new FormData();
      form.append("note", note.trim());
      for (const file of files) form.append("files", file);

      const res = await fetch(`/api/competitions/${competitionId}/submissions`, {
        method: "POST",
        body: form,
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; versionNo?: number; error?: string }
        | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "ارسال پاسخ ناموفق بود.");

      setSuccess(`نسخه ${faNumber(data.versionNo ?? nextVersionNo)} پاسخ شما ثبت شد.`);
      setFiles([]);
      setNote("");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره رخ داد.");
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) {
    return (
      <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-4">
        <p className="flex items-center gap-2 text-sm font-bold text-amber-800">
          <Lock className="size-4" aria-hidden="true" />
          فرم ارسال قفل است
        </p>
        <p className="mt-1 text-xs leading-relaxed text-amber-700">
          {reason ?? "امکان ارسال پاسخ در این زمان وجود ندارد."}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="competition-note">توضیح پاسخ (اختیاری)</Label>
        <Textarea
          id="competition-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="توضیح کوتاهی درباره پروژه خود بنویسید…"
        />
      </div>

      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${file.size}`}
              className="flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/8 px-3 py-1 text-xs font-semibold text-primary"
            >
              <span dir="ltr" className="max-w-44 truncate">
                {file.name}
              </span>
              <button
                type="button"
                onClick={() => setFiles(files.filter((_, i) => i !== index))}
                className="cursor-pointer rounded-full p-0.5 opacity-60 hover:opacity-100"
                aria-label={`حذف ${file.name}`}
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
        accept={accept}
        multiple
        onChange={(e) => addFiles(e.target.files)}
      />

      {error ? <FieldError message={error} /> : null}
      {success ? (
        <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="size-4" />
          {success}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="gradient" loading={busy} disabled={files.length === 0}>
          <Send />
          {nextVersionNo > 1 ? `ثبت نسخه ${faNumber(nextVersionNo)}` : "ارسال پاسخ"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => fileRef.current?.click()}
          disabled={busy || files.length >= 5}
        >
          <Paperclip />
          انتخاب فایل ({faNumber(files.length)}/۵)
        </Button>
      </div>

      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
        <UploadCloud className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        فرمت‌های مجاز: {allowedExtensions.map((ext) => COMPETITION_EXTENSION_LABELS[ext] ?? ext).join("، ")} — هر
        فایل تا {faNumber(maxFileSizeMb)} مگابایت. مهلت ارسال بر اساس ساعت سرور کنترل می‌شود.
      </p>
      {nextVersionNo > 1 ? (
        <p className="flex items-start gap-1.5 rounded-lg bg-surface-inset px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          با ثبت نسخه جدید، نسخه فعلی برای داوری جایگزین می‌شود؛ همه نسخه‌های قبلی در تاریخچه حفظ می‌شوند.
        </p>
      ) : null}
    </form>
  );
}
