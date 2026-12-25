"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/inputs";
import { adjustScoreAction } from "@/actions/evaluations";
import type { ActionState } from "@/actions/students";
import { faNumber } from "@/lib/utils";

/** اصلاح امتیاز ثبت‌شده توسط ادمین — با ثبت علت و تاریخچه */
export function AdminScoreForm({
  studentScoreId,
  currentScore,
  maxScore,
}: {
  studentScoreId: number;
  currentScore: number;
  maxScore: number;
}) {
  const router = useRouter();
  // قفل همگام برای جلوگیری از ارسال دوباره پیش از به‌روزرسانی وضعیت pending
  const lockRef = React.useRef(false);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    adjustScoreAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  // آزادسازی قفل پس از پایان درخواست (حتی اگر pending تغییر نکند)
  React.useEffect(() => {
    if (!pending) lockRef.current = false;
  }, [pending, state]);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        // جلوگیری از ارسال دوباره تا پایان درخواست جاری
        if (pending || lockRef.current) {
          event.preventDefault();
          return;
        }
        lockRef.current = true;
      }}
      className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
      aria-busy={pending}
    >
      <input type="hidden" name="studentScoreId" value={studentScoreId} />
      <div className="min-w-0 space-y-1 sm:w-24 sm:shrink-0">
        <Label htmlFor={`score-${studentScoreId}`} className="text-[11px]">
          امتیاز
        </Label>
        <Input
          id={`score-${studentScoreId}`}
          name="score"
          type="number"
          min={0}
          max={maxScore}
          step="0.5"
          defaultValue={currentScore}
          dir="ltr"
          disabled={pending}
          className="h-11 w-full text-sm sm:h-8 sm:text-xs"
        />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <Label htmlFor={`reason-${studentScoreId}`} className="text-[11px]">
          علت اصلاح
        </Label>
        <Input
          id={`reason-${studentScoreId}`}
          name="reason"
          placeholder="علت تغییر نمره"
          maxLength={500}
          disabled={pending}
          className="h-11 w-full text-sm sm:h-8 sm:text-xs"
        />
      </div>
      <Button
        type="submit"
        size="sm"
        variant="outline"
        loading={pending}
        className="h-11 w-full sm:h-8 sm:w-auto"
      >
        <PenLine />
        اصلاح
      </Button>
      {state?.error ? (
        <div className="w-full min-w-0">
          <FieldError message={state.error} />
        </div>
      ) : null}
      {state?.success ? (
        <p
          role="status"
          aria-live="polite"
          className="w-full min-w-0 break-words text-[11px] font-semibold text-emerald-600"
        >
          {state.success} (سقف {faNumber(maxScore)})
        </p>
      ) : null}
    </form>
  );
}
