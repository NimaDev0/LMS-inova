"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { CheckCircle2, Lock, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setTicketStatusAction } from "@/actions/tickets";

/**
 * دکمه‌های تغییر وضعیت تیکت — فقط برای ادمین یا مدرسِ اختصاص‌یافته
 * (دسترسی در Server Action نیز مجدداً کنترل می‌شود)
 */
export function TicketStatusControls({
  ticketId,
  status,
}: {
  ticketId: number;
  status: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = React.useState<string | null>(null);

  function set(status: string) {
    setError(null);
    startTransition(async () => {
      const result = await setTicketStatusAction(ticketId, status);
      if (result?.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {status !== "ANSWERED" ? (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => set("ANSWERED")}
          >
            <CheckCircle2 />
            علامت‌گذاری به‌عنوان پاسخ‌داده‌شده
          </Button>
        ) : null}
        {status !== "CLOSED" ? (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => set("CLOSED")}
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Lock />
            بستن پیام
          </Button>
        ) : null}
        {status !== "OPEN" ? (
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => set("OPEN")}>
            <RotateCcw />
            بازگشایی
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="text-xs font-medium text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
