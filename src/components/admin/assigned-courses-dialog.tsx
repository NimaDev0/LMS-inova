"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CalendarCheck,
  Layers,
  Loader2,
  RotateCcw,
  Users2,
  UserRoundCheck,
} from "lucide-react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ActiveBadge } from "@/components/shared/status-badges";
import { loadUserCoursesAction, type AssignedCoursesResult } from "@/actions/user-admin";
import { cn, faNumber } from "@/lib/utils";

/**
 * پنجره دوره‌های تخصیص‌یافته (قابلیت ۲ — بازبینی آپدیت ۰۶.۱)
 *
 * رفع باگ: پیش از این، داده کاربر قبلی تا رسیدن پاسخ جدید در پنجره باقی می‌ماند؛
 * با کلیک‌های متوالی روی چند کاربر، نام و دوره‌های کاربر قبلی دیده می‌شد.
 * اکنون:
 *  - در لحظه باز شدن، وضعیت قبلی پاک و Loading نمایش داده می‌شود.
 *  - هر درخواست شناسه یکتا دارد؛ پاسخ‌های دیررس یا متعلق به کاربر دیگر نادیده گرفته می‌شوند.
 *  - داده فقط زمانی نمایش داده می‌شود که به همان کاربر تعلق داشته باشد.
 *  - داده‌ها همیشه از Server Action مخصوص ادمین (با کنترل دسترسی سمت سرور) خوانده می‌شوند.
 */
export function AssignedCoursesDialog({
  userId,
  fullName,
  role,
  trigger,
}: {
  userId: number;
  fullName: string;
  role: "STUDENT" | "TEACHER";
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [state, setState] = React.useState<AssignedCoursesResult | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  const requestRef = React.useRef(0);

  const handleOpenChange = React.useCallback((next: boolean) => {
    setOpen(next);
    // هر تغییر وضعیت، درخواست‌های در جریان قبلی را بی‌اعتبار می‌کند
    requestRef.current += 1;
    if (next) {
      // پاک‌سازی فوری داده کاربر قبلی تا هیچ اطلاعاتی از کاربر دیگر دیده نشود
      setState(null);
      setLoading(true);
    } else {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const requestId = ++requestRef.current;
    let active = true;

    setLoading(true);
    setState(null);

    loadUserCoursesAction(userId)
      .then((result) => {
        if (!active || requestRef.current !== requestId) return;
        setState(result);
      })
      .catch(() => {
        if (!active || requestRef.current !== requestId) return;
        setState({ error: "دریافت اطلاعات دوره‌ها ناموفق بود." });
      })
      .finally(() => {
        if (!active || requestRef.current !== requestId) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, userId, attempt]);

  // داده تنها وقتی معتبر است که متعلق به همین کاربر باشد
  const data = state && (!state.user || state.user.id === userId) ? state : null;
  const courses = data?.courses ?? [];
  const courseWord =
    role === "TEACHER" ? "دوره تخصیص‌یافته به این مدرس" : "دوره تخصیص‌یافته به این هنرجو";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="size-4 text-primary" aria-hidden="true" />
            دوره‌های تخصیص‌یافته
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-foreground">{data?.user?.fullName ?? fullName}</span>
            <span className="rounded-full bg-surface-inset px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
              {data?.user?.roleLabel ?? (role === "TEACHER" ? "مدرس" : "هنرجو")}
            </span>
            {data?.user ? <ActiveBadge isActive={data.user.isActive} /> : null}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center justify-center gap-2 rounded-xl bg-surface-inset py-12 text-sm font-medium text-muted-foreground"
          >
            <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
            در حال دریافت دوره‌ها…
          </div>
        ) : state?.error ? (
          <div className="space-y-3" role="alert">
            <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
              {state.error}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAttempt((value) => value + 1)}
            >
              <RotateCcw />
              تلاش دوباره
            </Button>
          </div>
        ) : (
          <div className="space-y-3 py-10">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-inset px-4 py-3">
              <p className="text-xs font-semibold text-muted-foreground">{courseWord}</p>
              <p className="text-sm font-extrabold tabular-nums text-foreground">
                {faNumber(courses.length)} دوره
              </p>
            </div>

            {courses.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="هنوز دوره‌ای تخصیص داده نشده است"
                description={
                  role === "TEACHER"
                    ? "برای این مدرس هیچ دوره‌ای ثبت نشده؛ از دکمه «تخصیص دوره» در ردیف او استفاده کنید."
                    : "برای این هنرجو هیچ دوره‌ای ثبت نشده؛ از دکمه «تخصیص دوره» در ردیف او استفاده کنید."
                }
                className="px-4 py-8"
              />
            ) : (
              <ul
                className="max-h-[50dvh] space-y-2 overflow-y-auto overscroll-contain pe-1"
                aria-label="فهرست دوره‌های تخصیص‌یافته"
              >
                {courses.map((course, index) => (
                  <li
                    key={course.id}
                    style={{ "--i": index } as React.CSSProperties}
                    className="pop rounded-xl border border-border/70 bg-card p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold leading-6 text-foreground">
                          {course.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <CalendarCheck className="size-3" aria-hidden="true" />
                            {faNumber(course.sessionsCount)} جلسه
                          </span>
                          <span className="flex items-center gap-1">
                            <Users2 className="size-3" aria-hidden="true" />
                            {faNumber(course.studentsCount)} هنرجو
                          </span>
                          {course.groupCodes && course.groupCodes.length > 0 ? (
                            <span className="flex items-center gap-1">
                              <Layers className="size-3" aria-hidden="true" />
                              گروه {course.groupCodes.join("، ")}
                            </span>
                          ) : null}
                          {course.teacherNames ? (
                            <span className="flex items-center gap-1">
                              <UserRoundCheck className="size-3" aria-hidden="true" />
                              {course.teacherNames}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                          course.isActive
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-400"
                        )}
                      >
                        {course.isActive ? "فعال" : "غیرفعال"}
                      </span>
                    </div>
                    <div className="mt-2">
                      <Link
                        href={`/admin/courses/${course.id}`}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-primary transition-colors hover:text-primary/80"
                      >
                        جزئیات دوره
                        <ArrowLeft className="size-3" aria-hidden="true" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">بستن</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
