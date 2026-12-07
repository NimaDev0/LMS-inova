"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Gavel } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label, Textarea } from "@/components/ui/inputs";
import { faNumber } from "@/lib/utils";

/** فرم داوری دستی یک پاسخ مسابقه (ادمین یا مدرس برگزارکننده) */
export function CompetitionJudgmentForm({
  competitionId,
  submissionId,
  maxScore,
  currentScore,
  currentFeedback,
  alreadyGraded,
}: {
  competitionId: number;
  submissionId: number;
  maxScore: number;
  currentScore?: number | null;
  currentFeedback?: string;
  alreadyGraded: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(!alreadyGraded);
  const [score, setScore] = React.useState(
    currentScore !== null && currentScore !== undefined ? String(currentScore) : ""
  );
  const [feedback, setFeedback] = React.useState(currentFeedback ?? "");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(false);

    const numeric = Number(score);
    if (!Number.isFinite(numeric)) return setError("امتیاز را وارد کنید.");
    if (numeric < 0 || numeric > maxScore) {
      return setError(`امتیاز باید بین ۰ و ${faNumber(maxScore)} باشد.`);
    }
    if (alreadyGraded && reason.trim().length < 3) {
      return setError("برای اصلاح نتیجه، علت تغییر را وارد کنید (حداقل ۳ کاراکتر).");
    }

    setBusy(true);
    try {
      const form = new FormData();
      form.append("submissionId", String(submissionId));
      form.append("score", String(numeric));
      form.append("feedback", feedback.trim());
      form.append("reason", reason.trim());

      const res = await fetch(`/api/competitions/${competitionId}/judgments`, {
        method: "POST",
        body: form,
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "ثبت داوری ناموفق بود.");

      setDone(true);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          <Gavel />
          {alreadyGraded ? "اصلاح نتیجه داوری" : "ثبت داوری"}
        </Button>
        {done ? (
          <span className="text-[11px] font-semibold text-emerald-600">نتیجه ثبت شد.</span>
        ) : null}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-xl bg-surface-inset p-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)]">
        <div className="space-y-1.5">
          <Label htmlFor={`judge-score-${submissionId}`}>امتیاز (از {faNumber(maxScore)})</Label>
          <Input
            id={`judge-score-${submissionId}`}
            type="number"
            min={0}
            max={maxScore}
            step="0.5"
            value={score}
            onChange={(e) => setScore(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`judge-feedback-${submissionId}`}>توضیحات داور</Label>
          <Textarea
            id={`judge-feedback-${submissionId}`}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            rows={2}
            maxLength={5000}
            placeholder="ارزیابی، نقاط قوت و پیشنهادها…"
          />
        </div>
      </div>

      {alreadyGraded ? (
        <div className="space-y-1.5">
          <Label htmlFor={`judge-reason-${submissionId}`}>علت اصلاح نتیجه</Label>
          <Input
            id={`judge-reason-${submissionId}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            placeholder="مثال: بازبینی فایل ارسالی و اصلاح امتیاز"
          />
          <p className="text-[11px] text-muted-foreground">
            نتیجه قبلی از تاریخچه حذف نمی‌شود و به‌عنوان سابقه باقی می‌ماند.
          </p>
        </div>
      ) : null}

      {error ? <FieldError message={error} /> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant="gradient" loading={busy}>
          <Gavel />
          ثبت نتیجه
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
          بستن
        </Button>
      </div>
    </form>
  );
}
