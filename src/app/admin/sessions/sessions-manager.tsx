"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Laptop, LogOut, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  revokeAdminSessionAction,
  revokeOtherAdminSessionsAction,
} from "@/actions/admin-sessions";
import { formatJalaliDateTime } from "@/lib/utils";

export interface AdminSessionItem {
  id: number;
  createdAtLabel: string;
  expiresAtLabel: string;
  isCurrent: boolean;
}

/** فهرست نشست‌های فعال ادمین با امکان خروج از دستگاه‌های دیگر */
export function SessionsManager({
  rows,
  hasCurrentSession,
}: {
  rows: AdminSessionItem[];
  hasCurrentSession: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirmId, setConfirmId] = React.useState<number | null>(null);
  const [confirmAll, setConfirmAll] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  const otherCount = rows.filter((row) => !row.isCurrent).length;

  function revokeOne(id: number) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await revokeAdminSessionAction(id);
      if (result.error) {
        setError(result.error);
        setConfirmId(null);
        return;
      }
      setConfirmId(null);
      setMessage(result.success ?? "نشست بسته شد.");
      router.refresh();
    });
  }

  function revokeAll() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await revokeOtherAdminSessionsAction();
      if (result.error) {
        setError(result.error);
        setConfirmAll(false);
        return;
      }
      setConfirmAll(false);
      setMessage(result.success ?? "از دستگاه‌های دیگر خارج شدید.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {rows.length === 0
            ? "نشست فعالی برای حساب شما وجود ندارد."
            : "برای خروج هر دستگاه دیگر، دکمه همان ردیف را بزنید."}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="text-red-600"
          disabled={!hasCurrentSession || otherCount === 0 || pending}
          onClick={() => setConfirmAll(true)}
        >
          <LogOut />
          خروج از همه دستگاه‌های دیگر
        </Button>
      </div>

      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {message && !error ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700" role="status">
          {message}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-10 text-center">
          <Laptop className="size-8 text-slate-300" />
          <p className="text-xs font-semibold text-slate-500">نشست فعالی یافت نشد.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-card">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-4"
            >
              <div className="min-w-0 space-y-1">
                <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  {row.isCurrent ? (
                    <>
                      <ShieldCheck className="size-4 text-emerald-600" aria-hidden="true" />
                      نشست فعلی
                    </>
                  ) : (
                    <>
                      <Laptop className="size-4 text-slate-400" aria-hidden="true" />
                      دستگاه دیگر
                    </>
                  )}
                </p>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  <span>زمان ورود: {formatJalaliDateTime(row.createdAtLabel)}</span>
                  <span>انقضا: {formatJalaliDateTime(row.expiresAtLabel)}</span>
                </p>
              </div>

              {row.isCurrent ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                  قابل لغو نیست
                </span>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-red-600"
                  disabled={pending}
                  onClick={() => setConfirmId(row.id)}
                >
                  <LogOut />
                  خروج از این دستگاه
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <AlertDialog
        open={confirmId !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirmId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-destructive" />
              خروج از این دستگاه
            </AlertDialogTitle>
            <AlertDialogDescription>
              نشست انتخاب‌شده بسته می‌شود و آن دستگاه برای ادامه باید دوباره وارد حساب شود.
              نشست فعلی شما باز می‌ماند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                if (confirmId !== null) revokeOne(confirmId);
              }}
            >
              {pending ? "در حال خروج…" : "بله، خارج شود"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmAll}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirmAll(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-destructive" />
              خروج از همه دستگاه‌های دیگر
            </AlertDialogTitle>
            <AlertDialogDescription>
              همه نشست‌های دیگر حساب شما بسته می‌شوند و فقط نشست فعلی باز می‌ماند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                revokeAll();
              }}
            >
              {pending ? "در حال خروج…" : "بله، همه بسته شوند"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
