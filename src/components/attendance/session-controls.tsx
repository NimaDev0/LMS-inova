"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Play, Square, RefreshCw, Clock, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/inputs";
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import {
  endAttendanceAction,
  rotateAttendanceQrAction,
  startAttendanceAction,
} from "@/actions/attendance";
import { formatJalaliDateTime } from "@/lib/utils";

/**
 * کنترل جلسه: شروع (با مدت اختیاری)، پایان دستی و تولید QR جدید
 * همه تصمیم‌های دسترسی و اعتبار در سرور گرفته می‌شود.
 */
export function SessionControls({
  sessionId,
  status,
  effectiveDuration,
  defaultDuration,
  expiresAtISO,
  isAdmin,
}: {
  sessionId: number;
  status: string;
  effectiveDuration: number;
  defaultDuration: number;
  expiresAtISO: string | null;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [duration, setDuration] = React.useState(String(effectiveDuration || defaultDuration));
  const [busy, setBusy] = React.useState<null | "start" | "rotate">(null);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  async function handleStart() {
    setError(null);
    setSuccess(null);
    const minutes = duration.trim() === "" ? null : Number(duration);
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 5 || minutes > 600)) {
      setError("مدت جلسه باید بین ۵ تا ۶۰۰ دقیقه باشد.");
      return;
    }
    setBusy("start");
    try {
      const result = await startAttendanceAction(sessionId, minutes);
      if (result.error) setError(result.error);
      else {
        setSuccess(result.success ?? "جلسه آغاز شد.");
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleRotate() {
    setError(null);
    setSuccess(null);
    setBusy("rotate");
    try {
      const result = await rotateAttendanceQrAction(sessionId);
      if (result.error) setError(result.error);
      else {
        setSuccess(result.success ?? "QR جدید تولید شد.");
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  }

  const active = status === "ACTIVE";

  return (
    <div className="space-y-4">
      {status === "SCHEDULED" ? (
        <div className="flex flex-col gap-3 rounded-xl border border-violet-100 bg-violet-50/50 p-4 sm:flex-row sm:items-end">
          <div className="w-full space-y-1.5 sm:max-w-48">
            <Label htmlFor="session-duration">مدت جلسه (دقیقه)</Label>
            <Input
              id="session-duration"
              inputMode="numeric"
              value={duration}
              onChange={(event) => setDuration(event.target.value)}
              dir="ltr"
            />
            <p className="text-[11px] text-slate-500">
              پیش‌فرض سامانه: {defaultDuration} دقیقه
            </p>
          </div>
          <Button type="button" variant="gradient" onClick={handleStart} loading={busy === "start"}>
            <Play />
            شروع جلسه
          </Button>
          <p className="text-xs leading-relaxed text-slate-500">
            با شروع جلسه، QR اختصاصی فعال و امکان ثبت دستی وضعیت فراهم می‌شود.
          </p>
        </div>
      ) : null}

      {active ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50/50 p-4">
          <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
            <Clock className="size-4" />
            جلسه فعال است
          </span>
          {expiresAtISO ? (
            <span className="text-xs text-emerald-700">
              پایان خودکار: {formatJalaliDateTime(expiresAtISO)}
            </span>
          ) : null}
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleRotate}
              loading={busy === "rotate"}
            >
              <RefreshCw />
              تولید QR جدید
            </Button>
            <ConfirmActionButton
              action={endAttendanceAction.bind(null, sessionId)}
              title="پایان جلسه"
              description="با پایان جلسه، QR فوراً باطل می‌شود و امکان تغییر وضعیت توسط مدرس بسته می‌شود. وضعیت هنرجویان ثبت‌نشده تغییر نمی‌کند."
              confirmText="بله، جلسه پایان یابد"
              destructive={false}
            >
              <Button type="button" variant="destructive">
                <Square />
                پایان جلسه
              </Button>
            </ConfirmActionButton>
          </div>
        </div>
      ) : null}

      {status === "COMPLETED" ? (
        <p className="flex items-center gap-2 rounded-xl border border-border bg-secondary/40 px-4 py-3 text-xs font-semibold text-slate-600">
          <ShieldCheck className="size-4 text-slate-400" />
          این جلسه پایان یافته است؛ ثبت و تغییر وضعیت توسط مدرس قفل شده
          {isAdmin ? " اما ادمین می‌تواند وضعیت‌ها را اصلاح کند." : " است."}
        </p>
      ) : null}

      {error ? <FieldError message={error} /> : null}
      {success ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
          {success}
        </p>
      ) : null}
    </div>
  );
}
