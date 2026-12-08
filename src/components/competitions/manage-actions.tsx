"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Ban, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError, Input } from "@/components/ui/inputs";

/**
 * عملیات مدیریتی مسابقه: لغو، بازفعال‌سازی، آرشیو و بازیابی (بدون حذف داده).
 * پایان دستی مسابقه دکمه مستقل خود را در بالای صفحه دارد (ManualEndAction).
 */
export function CompetitionManageActions({
  competitionId,
  isCancelled,
  isArchived,
}: {
  competitionId: number;
  isCancelled: boolean;
  isArchived: boolean;
}) {
  const router = useRouter();
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  async function run(action: string) {
    setError(null);
    setMessage(null);
    if (action === "cancel" && reason.trim().length < 3) {
      return setError("برای لغو مسابقه، علت را وارد کنید (حداقل ۳ کاراکتر).");
    }
    setBusy(action);
    try {
      const res = await fetch(`/api/competitions/${competitionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason: reason.trim() }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "عملیات ناموفق بود.");
      setMessage("وضعیت مسابقه به‌روزرسانی شد.");
      setReason("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="علت تغییر وضعیت (برای لغو الزامی است)"
          maxLength={500}
          aria-label="علت تغییر وضعیت"
        />
      </div>

      {error ? <FieldError message={error} /> : null}
      {message ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
          {message}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {isCancelled ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={busy === "reactivate"}
            onClick={() => run("reactivate")}
          >
            <RotateCcw />
            بازفعال‌سازی مسابقه
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="destructive"
            loading={busy === "cancel"}
            onClick={() => run("cancel")}
            disabled={isArchived}
          >
            <Ban />
            لغو مسابقه
          </Button>
        )}

        {isArchived ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={busy === "unarchive"}
            onClick={() => run("unarchive")}
          >
            <ArchiveRestore />
            بازیابی از آرشیو
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={busy === "archive"}
            onClick={() => run("archive")}
          >
            <Archive />
            آرشیو مسابقه
          </Button>
        )}
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        لغو و آرشیو هیچ داده‌ای را حذف نمی‌کند؛ پاسخ‌ها، فایل‌ها و نتایج داوری در سوابق باقی می‌مانند.
      </p>
    </div>
  );
}
