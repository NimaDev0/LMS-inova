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
import { Input, Textarea, Label, FieldError } from "@/components/ui/inputs";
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
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره رخ داد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
        هنرجو: {studentName} — سقف امتیاز: {faNumber(maxScore)}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setDecision("APPROVED")}
          className={cn(
            "flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2.5 text-start transition-colors",
            decision === "APPROVED"
              ? "border-emerald-300 bg-emerald-50"
              : "border-border bg-slate-50/60 hover:border-emerald-200"
          )}
        >
          <ShieldCheck className="mt-0.5 size-4 text-emerald-600" />
          <span>
            <span className="block text-sm font-bold text-slate-800">تأیید و ثبت امتیاز</span>
            <span className="mt-0.5 block text-[11px] text-slate-400">ارزیابی نهایی می‌شود.</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => setDecision("RETURNED")}
          className={cn(
            "flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2.5 text-start transition-colors",
            decision === "RETURNED"
              ? "border-amber-300 bg-amber-50"
              : "border-border bg-slate-50/60 hover:border-amber-200"
          )}
        >
          <RotateCcw className="mt-0.5 size-4 text-amber-600" />
          <span>
            <span className="block text-sm font-bold text-slate-800">درخواست اصلاح</span>
            <span className="mt-0.5 block text-[11px] text-slate-400">
              هنرجو نسخه جدید ارسال می‌کند.
            </span>
          </span>
        </button>
      </div>

      <div className="space-y-2">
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
          disabled={decision === "RETURNED"}
          placeholder={`حداکثر ${maxScore}`}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="evaluation-feedback">بازخورد متنی</Label>
        <Textarea
          id="evaluation-feedback"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          rows={5}
          maxLength={5000}
          placeholder="نقاط قوت، نکات قابل بهبود و راهنمای اصلاح…"
        />
      </div>

      {hasPreviousScore ? (
        <div className="space-y-2">
          <Label htmlFor="evaluation-reason">علت تغییر امتیاز (در صورت اصلاح)</Label>
          <Input
            id="evaluation-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            placeholder="مثلاً: بازبینی مجدد پاسخ"
          />
        </div>
      ) : null}

      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${file.size}`}
              className="flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50/70 px-3 py-1 text-xs font-semibold text-violet-700"
            >
              <span dir="ltr" className="max-w-40 truncate">
                {file.name}
              </span>
              <button
                type="button"
                onClick={() => setFiles(files.filter((_, i) => i !== index))}
                className="cursor-pointer rounded-full p-0.5 text-violet-400 hover:bg-violet-100 hover:text-violet-700"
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

      {error ? (
        <p className="flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          {error}
        </p>
      ) : null}
      {success ? (
        <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="size-4" />
          {success}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant={decision === "RETURNED" ? "outline" : "gradient"} loading={busy}>
          {decision === "RETURNED" ? <RotateCcw /> : <ShieldCheck />}
          {decision === "RETURNED" ? "ثبت درخواست اصلاح" : "ثبت ارزیابی"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => fileRef.current?.click()}
          disabled={busy || files.length >= 3}
        >
          <Paperclip />
          فایل بازخورد ({faNumber(files.length)}/۳)
        </Button>
      </div>
      <FieldError message={null} />
    </form>
  );
}
