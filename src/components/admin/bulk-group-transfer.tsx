"use client";

/**
 * آپدیت ۲۸ — انتقال گروهی هنرجویان (Cut & Move)
 *
 * جریان: انتخاب چند هنرجو → «انتقال گروه» در نوار عملیات گروهی → انتخاب دوره و
 * گروه مقصد → تأیید نهایی → انتقال در تراکنش سمت سرور.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, CheckCircle2, TriangleAlert, Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label, NativeSelect } from "@/components/ui/inputs";
import {
  bulkTransferStudentGroupAction,
  type BulkGroupTransferResult,
} from "@/actions/students";
import { faNumber } from "@/lib/utils";

export interface BulkTransferStudent {
  id: number;
  fullName: string;
  courses: {
    id: number;
    title: string;
    groupId?: number | null;
    groupCode?: string | null;
  }[];
}

export interface BulkTransferCourse {
  id: number;
  title: string;
  isActive: boolean;
  groups: { id: number; code: string; isActive: boolean }[];
}

export function BulkGroupTransfer({
  students,
  courses,
  defaultCourseId,
  onDone,
}: {
  students: BulkTransferStudent[];
  courses: BulkTransferCourse[];
  /** دوره فیلترشده در صفحه هنرجویان — به‌عنوان دوره پیش‌فرض انتقال */
  defaultCourseId?: number | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [stage, setStage] = React.useState<"choose" | "confirm" | "done">("choose");
  const [courseId, setCourseId] = React.useState(0);
  const [groupId, setGroupId] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<BulkGroupTransferResult | null>(null);

  // فقط دوره‌هایی که حداقل یکی از هنرجویان انتخاب‌شده در آن ثبت‌نام دارد
  const options = React.useMemo(() => {
    const rows = courses
      .map((course) => ({
        course,
        enrolled: students.filter((student) =>
          student.courses.some((row) => row.id === course.id)
        ),
      }))
      .filter((row) => row.enrolled.length > 0);
    return rows.sort((a, b) => b.enrolled.length - a.enrolled.length);
  }, [courses, students]);

  const selected = options.find((row) => row.course.id === courseId) ?? options[0];
  const course = selected?.course;
  const enrolled = selected?.enrolled ?? [];

  React.useEffect(() => {
    if (!open) return;
    setStage("choose");
    setError(null);
    setResult(null);
    setGroupId(0);
    // دوره پیش‌فرض: دوره فیلتر فعلی صفحه؛ در غیر این صورت دوره‌ای با بیشترین هنرجو
    const preferred =
      defaultCourseId && options.some((row) => row.course.id === defaultCourseId)
        ? defaultCourseId
        : (options[0]?.course.id ?? 0);
    setCourseId(preferred);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function groupIdOf(student: BulkTransferStudent): number | null {
    return student.courses.find((row) => row.id === course?.id)?.groupId ?? null;
  }
  function groupCodeOf(student: BulkTransferStudent): string {
    return student.courses.find((row) => row.id === course?.id)?.groupCode ?? "بدون گروه";
  }

  // گروهی که همه هنرجویان این دوره در آن هستند، مقصد بی‌معناست و پیشنهاد نمی‌شود
  const targetGroups = React.useMemo(() => {
    if (!course) return [];
    return course.groups.filter((group) => {
      if (!group.isActive) return false;
      if (enrolled.length === 0) return true;
      return !enrolled.every((student) => groupIdOf(student) === group.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course, enrolled]);

  const notEnrolled = students.filter(
    (student) => !student.courses.some((row) => row.id === course?.id)
  );
  const targetGroup = course?.groups.find((group) => group.id === groupId);
  const alreadyInTarget =
    groupId > 0 ? enrolled.filter((student) => groupIdOf(student) === groupId) : [];
  const willMove = enrolled.length - alreadyInTarget.length;
  const canContinue =
    Boolean(course && targetGroup) && notEnrolled.length === 0 && willMove > 0 && !busy;

  async function submit() {
    if (!course || !targetGroup) return;
    setBusy(true);
    setError(null);
    try {
      const res = await bulkTransferStudentGroupAction({
        studentIds: enrolled.map((student) => student.id),
        courseId: course.id,
        groupId: targetGroup.id,
      });
      if (res.error) {
        setError(res.error);
        setStage("choose");
        return;
      }
      setResult(res);
      setStage("done");
    } catch {
      setError("انتقال گروهی ناموفق بود؛ هیچ تغییری ثبت نشد.");
      setStage("choose");
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (busy) return;
    const finished = stage === "done";
    setOpen(false);
    // فهرست پس از بستن پنجره تازه می‌شود تا پیام موفقیت پیش از حذف ردیف‌های
    // منتقل‌شده از نتیجه فیلتر، نمایش داده شود.
    if (finished) {
      onDone();
      router.refresh();
    }
  }

  // پس از انتقال، هنرجویان ممکن است از نتیجه فیلتر فعلی خارج شوند؛ تا وقتی
  // پنجره باز است (برای نمایش پیام موفقیت) نباید حذف شود.
  if (students.length === 0 && !open) return null;

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <ArrowLeftRight />
        انتقال گروه
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) setOpen(true);
          else close();
        }}
      >
        <DialogContent className="max-w-xl">
          {stage === "choose" ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <ArrowLeftRight className="size-4 text-primary" aria-hidden="true" />
                  انتقال گروهی هنرجویان
                </DialogTitle>
                <DialogDescription>
                  {faNumber(students.length)} هنرجو انتخاب شده است. انتقال، عضویت فعال آن‌ها را از
                  گروه فعلی برمی‌دارد و در گروه مقصد ثبت می‌کند؛ سوابق آموزشی و حضور و غیاب قبلی
                  حفظ می‌شود.
                </DialogDescription>
              </DialogHeader>

              {options.length === 0 ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800">
                  هنرجویان انتخاب‌شده در هیچ دوره‌ای ثبت‌نام ندارند؛ انتقال گروه ممکن نیست. ابتدا
                  دوره و گروه آن‌ها را تخصیص دهید.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="bulk-transfer-course">دوره</Label>
                    <NativeSelect
                      id="bulk-transfer-course"
                      value={courseId}
                      onChange={(event) => {
                        setCourseId(Number(event.target.value));
                        setGroupId(0);
                      }}
                    >
                      {options.map((row) => (
                        <option key={row.course.id} value={row.course.id}>
                          {row.course.title} — {faNumber(row.enrolled.length)} هنرجو
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="bulk-transfer-group">گروه مقصد</Label>
                    <NativeSelect
                      id="bulk-transfer-group"
                      value={groupId}
                      onChange={(event) => setGroupId(Number(event.target.value))}
                      disabled={targetGroups.length === 0}
                    >
                      <option value={0}>انتخاب گروه مقصد</option>
                      {targetGroups.map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.code}
                        </option>
                      ))}
                    </NativeSelect>
                    {targetGroups.length === 0 ? (
                      <p className="text-[11px] font-semibold text-amber-700">
                        گروه مقصد فعال دیگری برای این دوره وجود ندارد.
                      </p>
                    ) : null}
                  </div>

                  <div className="rounded-xl bg-surface-inset px-4 py-3">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                      <Users className="size-3.5" aria-hidden="true" />
                      هنرجویان این دوره و گروه فعلی
                    </p>
                    <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto pe-1 text-xs font-semibold text-foreground">
                      {enrolled.map((student) => (
                        <li key={student.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">{student.fullName}</span>
                          <span className="shrink-0 rounded-md bg-card px-1.5 py-0.5 text-[11px] text-muted-foreground">
                            {groupCodeOf(student)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {notEnrolled.length > 0 ? (
                    <div className="space-y-1 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-[11px] font-semibold text-red-700">
                      <p className="flex items-start gap-1.5">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        {faNumber(notEnrolled.length)} هنرجوی انتخاب‌شده در این دوره ثبت‌نام ندارد؛
                        انتقال انجام نمی‌شود. این هنرجویان را از انتخاب خارج کنید.
                      </p>
                      <ul className="space-y-0.5 ps-5">
                        {notEnrolled.slice(0, 5).map((student) => (
                          <li key={student.id}>— {student.fullName}</li>
                        ))}
                        {notEnrolled.length > 5 ? <li>— و ...</li> : null}
                      </ul>
                    </div>
                  ) : null}

                  {alreadyInTarget.length > 0 ? (
                    <p className="rounded-xl bg-surface-inset px-4 py-2.5 text-[11px] font-semibold text-muted-foreground">
                      {faNumber(alreadyInTarget.length)} هنرجو از قبل در گروه مقصد است و بدون تغییر
                      می‌ماند.
                    </p>
                  ) : null}

                  {error ? (
                    <p
                      className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
                      role="alert"
                    >
                      {error}
                    </p>
                  ) : null}
                </div>
              )}

              <DialogFooter>
                <Button variant="outline" onClick={close} disabled={busy}>
                  انصراف
                </Button>
                <Button onClick={() => setStage("confirm")} disabled={!canContinue}>
                  ادامه
                </Button>
              </DialogFooter>
            </>
          ) : stage === "confirm" && course && targetGroup ? (
            <>
              <DialogHeader>
                <DialogTitle>تأیید نهایی انتقال گروهی</DialogTitle>
                <DialogDescription>
                  این عملیات «انتقال» است، نه کپی؛ هنرجویان از گروه فعلی خارج و به گروه مقصد
                  منتقل می‌شوند.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                <div className="space-y-1 rounded-xl bg-surface-inset px-4 py-3 text-xs font-semibold text-foreground">
                  <p>
                    دوره: <b>{course.title}</b>
                  </p>
                  <p>
                    گروه مقصد: <b>{targetGroup.code}</b>
                  </p>
                  <p>
                    تعداد هنرجویان منتقل‌شده: <b>{faNumber(willMove)}</b>
                  </p>
                </div>

                <ul className="max-h-40 space-y-1 overflow-y-auto pe-1 text-xs font-semibold text-foreground">
                  {enrolled
                    .filter((student) => groupIdOf(student) !== targetGroup.id)
                    .map((student) => (
                      <li key={student.id} className="truncate">
                        • {student.fullName}: {groupCodeOf(student)} → {targetGroup.code}
                      </li>
                    ))}
                </ul>

                <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[11px] font-semibold leading-relaxed text-amber-900">
                  سوابق حفظ می‌شود: نمرات، تکالیف، ارسال‌ها، ارزیابی‌ها، نشان‌ها و حضور و غیاب
                  جلسات گذشته با گروه تاریخی خود دست‌نخورده می‌مانند. اطلاعات شخصی و حساب کاربری
                  تغییر نمی‌کند.
                </p>

                {error ? (
                  <p
                    className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
                    role="alert"
                  >
                    {error}
                  </p>
                ) : null}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setStage("choose")} disabled={busy}>
                  بازگشت
                </Button>
                <Button onClick={submit} loading={busy}>
                  تأیید و انتقال
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
                  انتقال انجام شد
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-2">
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                  {result?.success}
                </p>
                {result?.skipped && result.skipped.length > 0 ? (
                  <div className="rounded-xl bg-surface-inset px-4 py-3 text-[11px] font-semibold text-muted-foreground">
                    <p>این هنرجویان از قبل در گروه مقصد بودند:</p>
                    <ul className="mt-1 space-y-0.5">
                      {result.skipped.slice(0, 5).map((row) => (
                        <li key={row.studentId}>— {row.fullName}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              <DialogFooter>
                <Button onClick={close}>بستن</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
