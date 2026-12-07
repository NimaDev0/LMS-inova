"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/inputs";
import { setAttendanceDefaultDurationAction } from "@/actions/attendance";

/** تنظیم مدت پیش‌فرض جلسه — فقط ادمین (کنترل نهایی در Server Action) */
export function DefaultDurationForm({ defaultMinutes }: { defaultMinutes: number }) {
  const router = useRouter();
  const [value, setValue] = React.useState(String(defaultMinutes));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const minutes = Number(value);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 600) {
      setError("مدت جلسه باید عددی بین ۵ تا ۶۰۰ دقیقه باشد.");
      return;
    }
    setBusy(true);
    try {
      const result = await setAttendanceDefaultDurationAction(minutes);
      if (result.error) setError(result.error);
      else {
        setSuccess(result.success ?? "ذخیره شد.");
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
      <div className="w-40 space-y-1.5">
        <Label htmlFor="default-duration">
          <Timer className="size-4 text-violet-500" />
          مدت پیش‌فرض (دقیقه)
        </Label>
        <Input
          id="default-duration"
          inputMode="numeric"
          dir="ltr"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </div>
      <Button type="submit" variant="gradient" loading={busy}>
        ذخیره تنظیم
      </Button>
      <div className="min-w-40">
        {error ? <FieldError message={error} /> : null}
        {success ? <p className="text-xs font-semibold text-emerald-600">{success}</p> : null}
      </div>
    </form>
  );
}
