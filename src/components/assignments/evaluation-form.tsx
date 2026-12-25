"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Paperclip,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Label } from "@/components/ui/inputs";
import { faNumber } from "@/lib/utils";
import { cn } from "@/lib/utils";

const ACCEPT = ".jpg,.jpeg,.png,.pdf,.docx,.pptx,.zip";

/** فرم ارزیابی دستی — فقط مدرس دوره یا ادمین (کنترل نهایی در Route) */
export function EvaluationForm({
  submissionId,
  maxScore,
  studentName,
  defaultScore,
  defaultFeedback,
  hasPreviousScore,
}: {
  submissionId: number;
  maxScore: number;
  studentName: string;
  defaultScore?: number | null;
  defaultFeedback?: string | null;
  hasPreviousScore: boolean;
}) {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  // قفل همگام برای جلوگیری از ثبت دوباره پیش از به‌روزرسانی وضعیت busy
  const lockRef = React.useRef(false);
  const [score, setScore] = React.useState(defaultScore != null ? String(defaultScore) : "");
  const [feedback, setFeedback] = React.useState(defaultFeedback ?? "");
  const [decision, setDecision] = React.useState<"APPROVED" | "RETURNED">("APPROVED");
  const [reason, setReason] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const file of Array.from(list)) {
      if (next.length >= 3) break;
      if (!next.some((f) => f.name === file.name && f.size === file.size)) next.push(file);
    }
    setFiles(next.slice(0, 3));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || lockRef.current) return;
    setError(null);
    setSuccess(null);

    const numericScore = decision === "RETURNED" ? Number(score || 0) : Number(score);
    if (decision === "APPROVED") {
      if (!Number.isFinite(numericScore) || score === "") {
        return setError("امتیاز را وارد کنید.");
      }
      if (numericScore < 0 || numericScore > maxScore) {
        return setError(`امتیاز باید بین ۰ تا ${faNumber(maxScore)} باشد.`);
      }
    }
    if (decision === "RETURNED" && feedback.trim().length < 2) {
      return setError("برای درخواست اصلاح، توضیح بازخورد را وارد کنید.");
    }

    lockRef.current = true;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("score", String(numericScore));
      form.append("feedback", feedback.trim());
      form.append("decision", decision);
      form.append("reason", reason.trim());
      for (const file of files) form.append("files", file);

      const res = await fetch(`/api/submissions/${submissionId}/evaluate`, {
        method: "POST",
        body: form,
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "ثبت ارزیابی ناموفق بود.");

      setSuccess(
        decision === "APPROVED"
          ? "ارزیابی ثبت شد و امتیاز هنرجو به‌روزرسانی گردید."
          : "درخواست اصلاح برای هنرجو ثبت شد."
      );
      setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره رخ داد.");
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="min-w-0 space-y-4" noValidate aria-busy={busy}>
      <div className="break-words rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
        هنرجو: {studentName} — سقف امتیاز: {faNumber(maxScore)}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          aria-pressed={decision === "APPROVED"}
          disabled={busy}
          onClick={() => setDecision("APPROVED")}
          className={cn(
            "flex min-h-11 min-w-0 cursor-pointer items-start gap-2 rounded-lg border px-3 py-2.5 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-60",
            decision === "APPROVED"
              ? "border-emerald-300 bg-emerald-50"
              : "border-border bg-slate-50/60 hover:border-emerald-200"
          )}
        >
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          <span className="min-w-0">
            <span className="block break-words text-sm font-bold text-slate-800">تأیید و ثبت امتیاز</span>
            <span className="mt-0.5 block break-words text-[11px] text-slate-400">ارزیابی نهایی می‌شود.</span>
          </span>
        </button>
        <button
          type="button"
          aria-pressed={decision === "RETURNED"}
          disabled={busy}
          onClick={() => setDecision("RETURNED")}
          className={cn(
            "flex min-h-11 min-w-0 cursor-pointer items-start gap-2 rounded-lg border px-3 py-2.5 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-60",
            decision === "RETURNED"
              ? "border-amber-300 bg-amber-50"
              : "border-border bg-slate-50/60 hover:border-amber-200"
          )}
        >
          <RotateCcw className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <span className="min-w-0">
            <span className="block break-words text-sm font-bold text-slate-800">درخواست اصلاح</span>
            <span className="mt-0.5 block break-words text-[11px] text-slate-400">
              هنرجو نسخه جدید ارسال می‌کند.
            </span>
          </span>
        </button>
      </div>

      <div className="min-w-0 space-y-2">
        <Label htmlFor="evaluation-score">امتیاز (از ۰ تا {faNumber(maxScore)})</Label>
        <Input
          id="evaluation-score"
          type="number"
          min={0}
          max={maxScore}
          step="0.5"
          value={score}
          onChange={(e) => setScore(e.target.value)}
          dir="ltr"
          disabled={busy || decision === "RETURNED"}
          className="h-11 sm:h-10"
          placeholder={`حداکثر ${maxScore}`}
        />
      </div>

      <div className="min-w-0 space-y-2">
        <Label htmlFor="evaluation-feedback">بازخورد متنی</Label>
        <Textarea
          id="evaluation-feedback"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          rows={5}
          maxLength={5000}
          disabled={busy}
          placeholder="نقاط قوت، نکات قابل بهبود و راهنمای اصلاح…"
        />
      </div>

      {hasPreviousScore ? (
        <div className="min-w-0 space-y-2">
          <Label htmlFor="evaluation-reason">علت تغییر امتیاز (در صورت اصلاح)</Label>
          <Input
            id="evaluation-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            disabled={busy}
            className="h-11 sm:h-10"
            placeholder="مثلاً: بازبینی مجدد پاسخ"
          />
        </div>
      ) : null}

      {files.length > 0 ? (
        <ul className="flex min-w-0 flex-wrap gap-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${file.size}`}
              className="flex max-w-full min-w-0 items-center gap-1 rounded-full border border-violet-200 bg-violet-50/70 ps-3 pe-0.5 py-0.5 text-xs font-semibold text-violet-700"
            >
              <span dir="ltr" className="min-w-0 break-all text-start leading-snug">
                {file.name}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => setFiles(files.filter((_, i) => i !== index))}
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-violet-400 hover:bg-violet-100 hover:text-violet-700 disabled:cursor-not-allowed disabled:opacity-60 sm:size-6"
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
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {error ? (
        <p
          role="alert"
          className="flex min-w-0 items-start gap-1.5 break-words rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span className="min-w-0 break-words">{error}</span>
        </p>
      ) : null}
      {success ? (
        <p
          role="status"
          aria-live="polite"
          className="flex min-w-0 items-start gap-1.5 break-words rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">{success}</span>
        </p>
      ) : null}

      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Button
          type="submit"
          variant={decision === "RETURNED" ? "outline" : "gradient"}
          loading={busy}
          className="h-11 w-full sm:h-10 sm:w-auto"
        >
          {decision === "RETURNED" ? <RotateCcw /> : <ShieldCheck />}
          {decision === "RETURNED" ? "ثبت درخواست اصلاح" : "ثبت ارزیابی"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-11 w-full sm:h-8 sm:w-auto"
          onClick={() => fileRef.current?.click()}
          disabled={busy || files.length >= 3}
        >
          <Paperclip />
          فایل بازخورد ({faNumber(files.length)}/۳)
        </Button>
      </div>
    </form>
  );
}
