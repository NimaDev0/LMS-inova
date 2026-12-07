"use client";

import * as React from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, AlertTriangle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError, Input } from "@/components/ui/inputs";
import {
  deleteCompetitionHistoryAction,
  deleteCompetitionResultsAction,
  type LeaderboardActionState,
} from "@/actions/competition-leaderboard";
import { faNumber } from "@/lib/utils";

function ResultMessage({ state }: { state: LeaderboardActionState | null }) {
  if (!state) return null;
  if (state.error) return <FieldError message={state.error} />;
  if (state.message) {
    return (
      <p
        role="status"
        className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
      >
        {state.message}
      </p>
    );
  }
  return null;
}

/** حذف نتایج انتخاب‌شده (مرحله دوم: تأیید با عبارت «حذف») */
export function DeleteResultsPanel({
  judgmentIds,
  records,
  students,
  totalScore,
  rankChanges,
}: {
  judgmentIds: number[];
  records: number;
  students: number;
  totalScore: number;
  rankChanges: number;
}) {
  const [state, formAction, pending] = useActionState(deleteCompetitionResultsAction, null);
  const router = useRouter();

  React.useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="judgmentIds" value={judgmentIds.join(",")} />
      <div className="rounded-xl border border-amber-300/60 bg-amber-50/80 p-3 text-[11px] leading-relaxed text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
        <p className="flex items-center gap-1.5 font-bold">
          <AlertTriangle className="size-3.5" aria-hidden="true" />
          تأثیر حذف
        </p>
        <p className="mt-1">
          {faNumber(records)} رکورد نتیجه با مجموع {faNumber(totalScore)} امتیاز از{" "}
          {faNumber(students)} هنرجو حذف می‌شود و رتبه {faNumber(rankChanges)} شرکت‌کننده تغییر
          می‌کند. حساب هنرجویان، دوره‌ها، تکالیف و حضور و غیاب حذف نمی‌شود.
        </p>
      </div>
      <div className="space-y-1.5">
        <Input
          name="confirm"
          placeholder="برای تأیید نهایی، عبارت «حذف» را وارد کنید"
          aria-label="تأیید حذف نتایج"
          autoComplete="off"
        />
      </div>
      <Button type="submit" variant="destructive" size="sm" loading={pending} disabled={records === 0}>
        <Trash2 />
        حذف نتایج انتخاب‌شده
      </Button>
      <ResultMessage state={state} />
    </form>
  );
}

/** حذف دائمی تاریخچه یک مسابقه (نتایج، پاسخ‌ها و فایل‌ها) */
export function PurgeHistoryPanel({
  competitionId,
  title,
  submissions,
  files,
  judgments,
  scores,
}: {
  competitionId: number;
  title: string;
  submissions: number;
  files: number;
  judgments: number;
  scores: number;
}) {
  const [state, formAction, pending] = useActionState(deleteCompetitionHistoryAction, null);
  const router = useRouter();

  React.useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="competitionId" value={competitionId} />
      <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-[11px] leading-relaxed text-foreground">
        <p className="flex items-center gap-1.5 font-bold text-destructive">
          <AlertTriangle className="size-3.5" aria-hidden="true" />
          حذف دائمی تاریخچه «{title}»
        </p>
        <p className="mt-1 text-muted-foreground">
          {faNumber(submissions)} پاسخ، {faNumber(files)} فایل، {faNumber(judgments)} داوری و{" "}
          {faNumber(scores)} رکورد امتیاز حذف می‌شود. این عملیات قابل بازگشت نیست؛ برای حفظ سوابق،
          «آرشیو مسابقه» را انتخاب کنید.
        </p>
      </div>
      <Input
        name="confirm"
        placeholder="برای تأیید نهایی، عبارت «حذف» را وارد کنید"
        aria-label="تأیید حذف دائمی تاریخچه"
        autoComplete="off"
      />
      <Button type="submit" variant="destructive" size="sm" loading={pending}>
        <Trash2 />
        حذف دائمی تاریخچه
      </Button>
      <ResultMessage state={state} />
    </form>
  );
}

/** آرشیو/بازگردانی مسابقه — بدون حذف نتایج */
export function ArchiveToggle({
  competitionId,
  isArchived,
}: {
  competitionId: number;
  isArchived: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/competitions/${competitionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: isArchived ? "unarchive" : "archive" }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "عملیات ناموفق بود.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <Button type="button" size="sm" variant="outline" loading={busy} onClick={run}>
        {isArchived ? <ArchiveRestore /> : <Archive />}
        {isArchived ? "بازگردانی" : "آرشیو"}
      </Button>
      {error ? <FieldError message={error} /> : null}
    </div>
  );
}
