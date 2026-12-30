"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { PositiveButton } from "./positive-button";
import { Check, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/inputs";
import { AttendanceStatusBadge } from "@/components/attendance/status-badge";
import { setAttendanceStatusAction } from "@/actions/attendance";
import {
  ATTENDANCE_STATUS_LABELS,
  RECORDABLE_ATTENDANCE_STATUSES,
} from "@/lib/validation";
import { formatJalaliDateTime } from "@/lib/utils";

export interface RosterStudent {
  id: number;
  fullName: string;
  positiveCount?: number;
  canReceive?: boolean;
  status: string;
  source: string | null;
  recordedAtISO: string | null;
}

const SOURCE_LABELS: Record<string, string> = {
  MANUAL: "دستی",
  QR: "QR",
  ADMIN: "ادمین",
};

/**
 * فهرست هنرجویان جلسه و ثبت دستی وضعیت
 * قفل‌شدن جلسه از سمت سرور اعمال می‌شود؛ این‌جا فقط بازخورد نمایشی است.
 */
export function AttendanceRoster({
  sessionId,
  students,
  locked,
  lockedReason,
  positiveDeadline,
}: {
  sessionId: number;
  students: RosterStudent[];
  locked: boolean;
  lockedReason?: string;
  positiveDeadline?: number;
}) {
  const router = useRouter();
  const [expired, setExpired] = React.useState(false);
  React.useEffect(() => {
    if (!positiveDeadline) return;
    const remaining = positiveDeadline - Date.now();
    setExpired(remaining <= 0);
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setExpired(true), remaining);
    return () => window.clearTimeout(timer);
  }, [positiveDeadline]);
  const [drafts, setDrafts] = React.useState<Record<number, string>>({});
  const [pendingId, setPendingId] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  async function save(student: RosterStudent) {
    const status = drafts[student.id] ?? student.status;
    setError(null);
    setSuccess(null);
    setPendingId(student.id);
    try {
      const result = await setAttendanceStatusAction(sessionId, student.id, status);
      if (result.error) {
        setError(result.error);
      } else {
        setSuccess(`وضعیت ${student.fullName} ذخیره شد.`);
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[student.id];
          return next;
        });
        router.refresh();
      }
    } finally {
      setPendingId(null);
    }
  }

  if (students.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-card px-4 py-8 text-center text-xs text-slate-400">
        هنوز هنرجویی در این دوره ثبت‌نام نکرده است.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {locked ? (
        <p className="rounded-lg bg-secondary/60 px-3 py-2 text-xs font-semibold text-slate-600">
          {lockedReason ?? "ثبت وضعیت برای این جلسه قفل است."}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {success ? (
        <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
          <Check className="size-3.5" />
          {success}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
        <ul className="divide-y divide-border/70">
          {students.map((student) => {
            const current = drafts[student.id] ?? student.status;
            const changed = current !== student.status;
            return (
              <li
                key={student.id}
                className="flex flex-col gap-3 px-3 py-3 transition-colors hover:bg-violet-50/30 sm:flex-row sm:flex-wrap sm:items-center sm:px-4"
              >
                <div className={positiveDeadline === undefined ? "min-w-0 flex-1" : "min-w-0 flex-1 sm:basis-52"}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="break-words text-sm font-bold leading-snug text-slate-800">
                      {student.fullName}
                    </p>
                    {positiveDeadline !== undefined && (
                      <PositiveButton
                        key={sessionId}
                        sessionId={sessionId}
                        studentId={student.id}
                        name={student.fullName}
                        initialCount={student.positiveCount ?? 0}
                        disabled={locked || !positiveDeadline || expired || !student.canReceive}
                      />
                    )}
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400">
                    <AttendanceStatusBadge status={student.status} />
                    {student.source ? (
                      <span>ثبت {SOURCE_LABELS[student.source] ?? student.source}</span>
                    ) : null}
                    {student.recordedAtISO ? (
                      <span>{formatJalaliDateTime(student.recordedAtISO)}</span>
                    ) : null}
                  </p>
                </div>

                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <NativeSelect
                    aria-label={`وضعیت ${student.fullName}`}
                    className="min-h-10 flex-1 text-xs sm:h-9 sm:min-h-0 sm:w-36 sm:flex-none"
                    value={current}
                    disabled={locked || pendingId === student.id}
                    onChange={(event) =>
                      setDrafts((prev) => ({ ...prev, [student.id]: event.target.value }))
                    }
                  >
                    {student.status === "UNRECORDED" ? (
                      <option value="UNRECORDED">
                        {ATTENDANCE_STATUS_LABELS.UNRECORDED}
                      </option>
                    ) : null}
                    {RECORDABLE_ATTENDANCE_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {ATTENDANCE_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </NativeSelect>
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-10 shrink-0 touch-manipulation sm:min-h-0"
                    variant={changed ? "gradient" : "outline"}
                    disabled={locked || !changed}
                    loading={pendingId === student.id}
                    onClick={() => void save(student)}
                  >
                    <Save />
                    ثبت
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
