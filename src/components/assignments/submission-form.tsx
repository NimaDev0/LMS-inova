"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Paperclip, Send, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea, Label, FieldError } from "@/components/ui/inputs";
import { faNumber } from "@/lib/utils";

const ACCEPT = ".jpg,.jpeg,.png,.pdf,.docx,.pptx,.zip";

/** فرم ارسال پاسخ هنرجو — هر ارسال یک نسخه جدید می‌سازد */
export function SubmissionForm({
  assignmentId,
  allowed,
  reason,
  nextVersionNo,
  isRevision,
}: {
  assignmentId: number;
  allowed: boolean;
  reason?: string;
  nextVersionNo: number;
  isRevision: boolean;
}) {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  // قفل همگام برای جلوگیری از ارسال دوباره پیش از به‌روزرسانی وضعیت busy
  const lockRef = React.useRef(false);
  const [note, setNote] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const file of Array.from(list)) {
      if (next.length >= 5) break;
      if (!next.some((f) => f.name === file.name && f.size === file.size)) next.push(file);
    }
    setFiles(next.slice(0, 5));
    // پاک‌کردن مقدار input تا انتخاب دوباره همان فایل هم رویداد change بدهد
    if (fileRef.current) fileRef.current.value = "";
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || lockRef.current) return;
    setError(null);
    setSuccess(null);

    if (files.length === 0) return setError("حداقل یک فایل برای پاسخ انتخاب کنید.");

    lockRef.current = true;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("assignmentId", String(assignmentId));
      form.append("note", note.trim());
      for (const file of files) form.append("files", file);

      const res = await fetch("/api/submissions", { method: "POST", body: form });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; versionNo?: number; error?: string }
        | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "ارسال پاسخ ناموفق بود.");

      setSuccess(`نسخه ${faNumber(data.versionNo ?? nextVersionNo)} پاسخ شما با موفقیت ثبت شد.`);
      setFiles([]);
      setNote("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره رخ داد.");
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  if (!allowed) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
        <p className="flex items-center gap-2 text-sm font-bold text-amber-800">
          <AlertCircle className="size-4 shrink-0" />
          امکان ارسال پاسخ وجود ندارد
        </p>
        <p className="mt-1 break-words text-xs leading-relaxed text-amber-700">{reason}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="min-w-0 space-y-4" noValidate>
      {isRevision ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-semibold leading-relaxed text-amber-700">
          مدرس درخواست اصلاح داده است؛ نسخه جدید شما جایگزین نسخه قبلی برای ارزیابی می‌شود و
          نسخه‌های قبلی در تاریخچه حفظ می‌شوند.
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="submission-note">توضیح پاسخ (اختیاری)</Label>
        <Textarea
          id="submission-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="نکته‌ای درباره پاسخ خود بنویسید…"
        />
      </div>

      {files.length > 0 ? (
        <ul className="flex min-w-0 flex-wrap gap-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${file.size}`}
              className="flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50/70 px-3 py-1 text-xs font-semibold text-violet-700"
            >
              <span dir="ltr" className="min-w-0 break-all text-start">
                {file.name}
              </span>
              <button
                type="button"
                onClick={() => setFiles(files.filter((_, i) => i !== index))}
                className="shrink-0 cursor-pointer rounded-full p-1.5 text-violet-400 hover:bg-violet-100 hover:text-violet-700"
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
        accept={ACCEPT}
        multiple
        onChange={(e) => addFiles(e.target.files)}
      />

      {error ? <FieldError message={error} /> : null}
      {success ? (
        <p
          aria-live="polite"
          className="flex items-start gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          {success}
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Button
          type="submit"
          variant="gradient"
          loading={busy}
          disabled={files.length === 0 || busy}
          className="h-11 w-full sm:h-10 sm:w-auto"
        >
          <Send />
          {nextVersionNo > 1 ? `ارسال نسخه ${faNumber(nextVersionNo)}` : "ارسال پاسخ"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => fileRef.current?.click()}
          disabled={busy || files.length >= 5}
          className="h-11 w-full sm:h-10 sm:w-auto"
        >
          <Paperclip />
          انتخاب فایل ({faNumber(files.length)}/۵)
        </Button>
        <span className="flex items-start gap-1 text-xs leading-relaxed text-slate-400 sm:items-center">
          <UploadCloud className="mt-0.5 size-3.5 shrink-0 sm:mt-0" />
          JPG، PNG، PDF، DOCX، PPTX، ZIP — هر فایل تا ۲۰ مگابایت
        </span>
      </div>
    </form>
  );
}
