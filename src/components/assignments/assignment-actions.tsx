"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Power, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/inputs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  toggleAssignmentActiveAction,
  archiveAssignmentAction,
  restoreAssignmentAction,
} from "@/actions/assignments";

/** مدیریت چرخه عمر تکلیف: فعال/غیرفعال، آرشیو و بازیابی */
export function AssignmentActions({
  assignmentId,
  isActive,
  isArchived,
}: {
  assignmentId: number;
  isActive: boolean;
  isArchived: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [excludeScores, setExcludeScores] = React.useState(false);

  function run(action: () => Promise<{ error?: string; success?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        setError(result.error);
        return;
      }
      setArchiveOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {isArchived ? (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => run(() => restoreAssignmentAction(assignmentId, true))}
          >
            <ArchiveRestore />
            بازیابی تکلیف
          </Button>
        ) : (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => run(() => toggleAssignmentActiveAction(assignmentId))}
            >
              <Power />
              {isActive ? "غیرفعال کردن" : "فعال کردن"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              disabled={pending}
              onClick={() => setArchiveOpen(true)}
            >
              <Archive />
              حذف / آرشیو
            </Button>
          </>
        )}
      </div>

      {error ? (
        <p className="flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          <AlertCircle className="size-3.5" />
          {error}
        </p>
      ) : null}

      <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>آرشیو تکلیف</DialogTitle>
            <DialogDescription>
              اطلاعات، فایل‌ها و پاسخ‌های هنرجویان حفظ می‌شود؛ تکلیف فقط از دسترس خارج می‌گردد و
              بعداً قابل بازیابی است.
            </DialogDescription>
          </DialogHeader>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
            <Checkbox
              checked={excludeScores}
              onCheckedChange={(checked) => setExcludeScores(checked === true)}
              className="mt-0.5"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-700">
                امتیازهای این تکلیف از محاسبات خارج شود
              </span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-400">
                با انتخاب این گزینه، رتبه‌ها، مقام‌ها و جدول‌های ماهانه بازمحاسبه می‌شوند. تاریخچه
                امتیازها همچنان حفظ می‌شود.
              </span>
            </span>
          </label>

          <DialogFooter>
            <Button
              variant="destructive"
              loading={pending}
              onClick={() => run(() => archiveAssignmentAction(assignmentId, excludeScores))}
            >
              <Archive />
              تأیید آرشیو
            </Button>
            <Button variant="ghost" onClick={() => setArchiveOpen(false)} disabled={pending}>
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
