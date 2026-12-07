"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { Users, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, FieldError } from "@/components/ui/inputs";
import type { ActionState } from "@/actions/students";
import { setCourseStudentsAction } from "@/actions/courses";
import { cn, faNumber } from "@/lib/utils";

interface StudentOption {
  id: number;
  fullName: string;
  username: string;
  isActive: boolean;
}

/**
 * تخصیص هنرجویان به دوره — فهرست چک‌باکسی با جست‌وجو
 */
export function CourseStudentsManager({
  courseId,
  students,
  enrolledIds,
}: {
  courseId: number;
  students: StudentOption[];
  enrolledIds: number[];
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    setCourseStudentsAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  const enrolled = new Set(enrolledIds);
  const filtered = query.trim()
    ? students.filter(
        (s) =>
          s.fullName.includes(query.trim()) ||
          s.username.toLowerCase().includes(query.trim().toLowerCase())
      )
    : students;

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />

      {students.length === 0 ? (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-700">
          هنوز هنرجویی در سامانه ثبت نشده است.
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{faNumber(enrolled.size)} هنرجو در این دوره</span>
            <span>{faNumber(students.length)} هنرجو در کل سامانه</span>
          </div>

          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جست‌وجوی هنرجو…"
            className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-sm outline-none placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-ring/25"
            aria-label="جست‌وجوی هنرجو"
          />

          {/* relative: محتوای سرریز این جعبهٔ اسکرول نباید ارتفاع اسکرول کل صفحه را بزرگ کند */}
          <div className="relative max-h-72 space-y-1.5 overflow-y-auto overscroll-contain pe-1">
            {filtered.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">نتیجه‌ای یافت نشد.</p>
            ) : (
              filtered.map((student) => (
                <label
                  key={student.id}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-2.5 transition-colors",
                    enrolled.has(student.id)
                      ? "border-violet-200 bg-violet-50/60"
                      : "border-border hover:bg-slate-50"
                  )}
                >
                  <Checkbox
                    name="studentIds"
                    value={student.id}
                    defaultChecked={enrolled.has(student.id)}
                  />
                  <span className="flex size-8 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-white">
                    {student.fullName.trim().charAt(0) || "؟"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-800">
                      {student.fullName}
                    </span>
                    <span dir="ltr" className="block truncate text-start text-[11px] text-slate-400">
                      {student.username}
                    </span>
                  </span>
                  {!student.isActive ? (
                    <span className="text-[11px] font-bold text-amber-600">حساب غیرفعال</span>
                  ) : null}
                </label>
              ))
            )}
          </div>

          {state?.error ? <FieldError message={state.error} /> : null}

          <Button type="submit" loading={pending} className="w-full">
            <UserRoundPlus />
            ذخیره هنرجویان دوره
          </Button>
        </>
      )}
    </form>
  );
}
