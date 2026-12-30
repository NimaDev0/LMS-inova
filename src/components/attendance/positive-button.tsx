"use client";

import { memo, useRef, useState } from "react";
import { givePositive } from "@/actions/attendance-positive";
import { Button } from "@/components/ui/button";
import { faNumber } from "@/lib/utils";
import { POSITIVE_POINTS } from "@/lib/positive-points";

export const PositiveButton = memo(function PositiveButton({
  sessionId, studentId, name, initialCount, disabled,
}: {
  sessionId: number;
  studentId: number;
  name: string;
  initialCount: number;
  disabled: boolean;
}) {
  const [count, setCount] = useState(initialCount);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const retryId = useRef<string | null>(null);
  const lastClick = useRef(0);
  const total = Math.max(count, initialCount);

  async function award() {
    if (disabled || busy.current || Date.now() - lastClick.current < 650) return;
    busy.current = true;
    lastClick.current = Date.now();
    setPending(true);
    setError("");
    try {
      // Keep the same key if the server committed but the reply was lost.
      retryId.current ??= Array.from(crypto.getRandomValues(new Uint8Array(16)),
        byte => byte.toString(16).padStart(2, "0")).join("");
      const result = await givePositive({ sessionId, studentId, requestId: retryId.current });
      retryId.current = null;
      if (result === null) {
        setError("ثبت ممکن نیست. وضعیت جلسه و عضویت در گروه را بررسی کنید.");
      } else {
        setCount(result);
      }
    } catch {
      setError("پاسخ دریافت نشد. برای تلاش دوباره مثبت را بزنید.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline"
        className="min-h-10 shrink-0 gap-1 border-primary/25 bg-accent text-primary"
        disabled={disabled || pending} loading={pending} onClick={award}
        aria-label={`ثبت مثبت برای ${name}، ${faNumber(POSITIVE_POINTS)} امتیاز`}>
        <span aria-hidden="true">+</span> مثبت
      </Button>
      <span aria-live="polite" className="text-xs font-semibold text-muted-foreground tabular-nums">
        {faNumber(total)} مثبت · {faNumber(total * POSITIVE_POINTS)} امتیاز
      </span>
      {error && <span role="alert" className="basis-full text-xs text-destructive">{error}</span>}
    </div>
  );
});
