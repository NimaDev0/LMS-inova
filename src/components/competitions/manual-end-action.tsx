"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/inputs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

/**
 * پایان دستی مسابقه — دکمه واضح در بالای صفحه مدیریت.
 * عملیات سمت سرور انجام می‌شود (PATCH /api/competitions/:id با action=end) و
 * پس از موفقیت، صفحه از سرور تازه می‌شود.
 */
export function ManualEndAction({
  competitionId,
  title,
}: {
  competitionId: number;
  title: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  async function endNow() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/competitions/${competitionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "end" }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "پایان مسابقه انجام نشد.");
      setMessage("مسابقه پایان یافت؛ ارسال پاسخ بسته شد و داوری مستقل باقی می‌ماند.");
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره");
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogTrigger asChild>
          <Button type="button" size="sm" variant="outline">
            <Flag />
            پایان دستی مسابقه
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>پایان دستی «{title}»</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1 text-xs leading-relaxed">
                <p>با تأیید این عملیات:</p>
                <p>— ارسال یا جایگزینی پاسخ جدید بلافاصله متوقف می‌شود.</p>
                <p>— پاسخ‌های ثبت‌شده تا این لحظه حفظ می‌شوند.</p>
                <p>— امتیازها، رتبه‌ها و سوابق داوری تغییری نمی‌کنند.</p>
                <p>— داوری پاسخ‌ها پس از پایان مسابقه در همین صفحه ادامه می‌یابد.</p>
                <p className="font-semibold">این عملیات قابل بازگشت نیست.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void endNow();
              }}
            >
              {busy ? "در حال پایان مسابقه…" : "بله، مسابقه پایان یابد"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {error ? <FieldError message={error} /> : null}
      {message ? (
        <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
          {message}
        </span>
      ) : null}
    </div>
  );
}
