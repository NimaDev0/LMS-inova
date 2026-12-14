"use client";

/**
 * آپدیت ۲۹ — فیلتر دوره، گروه و جست‌وجوی صفحه هنرجویان
 *
 * - فهرست دوره‌ها پویا از دیتابیس می‌آید و گروه‌ها فقط از دوره انتخاب‌شده‌اند.
 * - با تغییر دوره، گروه قبلی پاک می‌شود و درخواست جدید بدون پارامتر `page`
 *   فرستاده می‌شود؛ پس همیشه به صفحه اول برمی‌گردیم.
 * - همه فیلترها در آدرس می‌مانند تا صفحه‌بندی سمت سرور آن‌ها را حفظ کند.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Filter, RotateCcw, Search, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/inputs";
import { faNumber } from "@/lib/utils";

export interface StudentFilterCourse {
  id: number;
  title: string;
  isActive: boolean;
  groups: { id: number; code: string; isActive: boolean }[];
}

export function StudentsFilters({
  courses,
  q,
  courseId,
  groupId,
  total,
}: {
  courses: StudentFilterCourse[];
  q: string;
  courseId: number | null;
  groupId: number | null;
  total: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [term, setTerm] = React.useState(q);
  const [course, setCourse] = React.useState(courseId ? String(courseId) : "");
  const [group, setGroup] = React.useState(groupId ? String(groupId) : "");

  // هم‌گام‌سازی با آدرس (مثلاً پس از «پاک کردن فیلترها» یا رفتن به صفحه قبل)
  React.useEffect(() => {
    setTerm(q);
    setCourse(courseId ? String(courseId) : "");
    setGroup(groupId ? String(groupId) : "");
  }, [q, courseId, groupId]);

  const go = React.useCallback(
    (next: { q?: string; courseId?: string; groupId?: string }) => {
      const params = new URLSearchParams();
      const text = (next.q ?? "").trim();
      if (text) params.set("q", text);
      if (next.courseId) params.set("courseId", next.courseId);
      if (next.courseId && next.groupId) params.set("groupId", next.groupId);
      const query = params.toString();
      startTransition(() => router.push(query ? `/admin/students?${query}` : "/admin/students"));
    },
    [router]
  );

  const activeCourse = courses.find((row) => String(row.id) === course) ?? null;
  const groupOptions = activeCourse?.groups ?? [];
  const activeGroup = groupOptions.find((row) => String(row.id) === group) ?? null;
  const activeCount = Number(Boolean(q)) + Number(Boolean(courseId)) + Number(Boolean(groupId));

  function changeCourse(value: string) {
    setCourse(value);
    setGroup("");
    go({ q: term, courseId: value });
  }

  function changeGroup(value: string) {
    setGroup(value);
    go({ q: term, courseId: course, groupId: value });
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    go({ q: term, courseId: course, groupId: group });
  }

  function reset() {
    setTerm("");
    setCourse("");
    setGroup("");
    go({});
  }

  return (
    <section
      className="rounded-2xl border border-border bg-card p-3.5 shadow-soft sm:p-4"
      aria-label="فیلتر هنرجویان"
    >
      <form
        onSubmit={submit}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end"
      >
        <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
          <Label htmlFor="student-search">جست‌وجو</Label>
          <div className="relative">
            <Search
              className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="student-search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="نام، نام خانوادگی، نام کاربری، کد ملی یا تلفن…"
              className="ps-9"
              inputMode="search"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="student-filter-course">دوره</Label>
          <NativeSelect
            id="student-filter-course"
            value={course}
            onChange={(event) => changeCourse(event.target.value)}
          >
            <option value="">همه دوره‌ها</option>
            {courses.map((row) => (
              <option key={row.id} value={row.id}>
                {row.title}
                {row.isActive ? "" : " (غیرفعال)"}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="student-filter-group">گروه دوره</Label>
          <NativeSelect
            id="student-filter-group"
            value={group}
            onChange={(event) => changeGroup(event.target.value)}
            disabled={!activeCourse}
          >
            <option value="">همه گروه‌ها</option>
            {groupOptions.map((row) => (
              <option key={row.id} value={row.id}>
                {row.code}
                {row.isActive ? "" : " (غیرفعال)"}
              </option>
            ))}
          </NativeSelect>
          {!activeCourse ? (
            <p className="text-[11px] font-semibold text-muted-foreground">
              برای انتخاب گروه، ابتدا دوره را انتخاب کنید.
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-1">
          <Button type="submit" variant="outline" loading={pending} className="flex-1 lg:flex-none">
            اعمال فیلتر
          </Button>
          {activeCount > 0 ? (
            <Button type="button" variant="ghost" onClick={reset} disabled={pending}>
              <RotateCcw />
              پاک کردن
            </Button>
          ) : null}
        </div>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
        <span className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
          <Filter className="size-3.5" aria-hidden="true" />
          {activeCount > 0 ? "فیلترهای فعال:" : "همه هنرجویان"}
        </span>

        {q ? (
          <FilterChip
            label={`جست‌وجو: ${q}`}
            onClear={() => {
              setTerm("");
              go({ courseId: course, groupId: group });
            }}
          />
        ) : null}
        {courseId && activeCourse ? (
          <FilterChip
            label={`دوره: ${activeCourse.title}`}
            onClear={() => {
              setCourse("");
              setGroup("");
              go({ q: term });
            }}
          />
        ) : null}
        {groupId && activeGroup ? (
          <FilterChip
            label={`گروه: ${activeGroup.code}`}
            onClear={() => {
              setGroup("");
              go({ q: term, courseId: course });
            }}
          />
        ) : null}

        <span className="ms-auto flex items-center gap-1.5 text-[11px] font-bold text-foreground">
          <Users className="size-3.5 text-primary" aria-hidden="true" />
          {pending ? "در حال اعمال فیلتر…" : `${faNumber(total)} هنرجو`}
        </span>
      </div>
    </section>
  );
}

function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="flex max-w-full items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[11px] font-bold text-accent-foreground">
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={onClear}
        className="rounded-full p-0.5 transition-colors hover:bg-destructive/10 hover:text-destructive"
        aria-label={`حذف فیلتر ${label}`}
      >
        <X className="size-3" />
      </button>
    </span>
  );
}
