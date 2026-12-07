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
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    adjustScoreAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="studentScoreId" value={studentScoreId} />
      <div className="space-y-1">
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
          className="h-8 w-20 text-xs"
        />
      </div>
      <div className="min-w-40 flex-1 space-y-1">
        <Label htmlFor={`reason-${studentScoreId}`} className="text-[11px]">
          علت اصلاح
        </Label>
        <Input
          id={`reason-${studentScoreId}`}
          name="reason"
          placeholder="علت تغییر نمره"
          maxLength={500}
          className="h-8 text-xs"
        />
      </div>
      <Button type="submit" size="sm" variant="outline" loading={pending}>
        <PenLine />
        اصلاح
      </Button>
      {state?.error ? <FieldError message={state.error} /> : null}
      {state?.success ? (
        <p className="w-full text-[11px] font-semibold text-emerald-600">
          {state.success} (سقف {faNumber(maxScore)})
        </p>
      ) : null}
    </form>
  );
}
