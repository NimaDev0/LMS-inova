"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import {
  CalendarPlus,
  CalendarClock,
  Loader2,
  MapPin,
  Pencil,
  Power,
  Search,
  Trash2,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Label, Checkbox, NativeSelect, FieldError } from "@/components/ui/inputs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import { LoadMoreButton } from "@/components/shared/load-more-button";
import { JalaliDateField } from "@/components/schedule/jalali-date-field";
import {
  ScheduleStatusBadge,
  type ScheduleClassView,
} from "@/components/schedule/weekly-schedule";
import {
  createScheduleAction,
  deleteScheduleAction,
  loadMoreAdminSchedulesAction,
  setScheduleActiveAction,
  updateScheduleAction,
} from "@/actions/schedule";
import type { ActionState } from "@/actions/students";
import type { ScheduleChunk, ScheduleStatusFilter } from "@/lib/schedule-listing-types";
import {
  faDigits,
  formatClock,
  formatJalaliRange,
  storageDateToJalaliString,
  todayInAcademy,
  WEEKDAY_NAMES,
} from "@/lib/jalali";
import { cn } from "@/lib/utils";

export interface ScheduleCourseOption {
  id: number;
  title: string;
  isActive: boolean;
  groups?: { id: number; code: string; isActive: boolean }[];
}

export interface CourseTeacherOption {
  courseId: number;
  groupId?: number | null;
  teacherId: number;
  teacherName: string;
}

const STATUS_FILTERS = [
  { value: "all", label: "همه وضعیت‌ها" },
  { value: "ACTIVE", label: "فعال" },
  { value: "INACTIVE", label: "غیرفعال" },
  { value: "EXPIRED", label: "منقضی‌شده" },
  { value: "UPCOMING", label: "در انتظار شروع" },
] as const;

function defaultJalaliDates() {
  const today = todayInAcademy();
  const later = new Date(today.storageDate.getTime() + 90 * 86_400_000);
  return {
    from: storageDateToJalaliString(today.storageDate),
    to: storageDateToJalaliString(later),
  };
}

const pad2 = (value: number) => String(value).padStart(2, "0");

/** ساعت ۲۴ساعته با انتخاب صریح ساعت و دقیقه (مستقل از قالب locale مرورگر) */
function TimeField({
  name,
  label,
  defaultValue,
  idPrefix,
}: {
  name: string;
  label: string;
  defaultValue: string;
  idPrefix: string;
}) {
  const [initialHour, initialMinute] = defaultValue.split(":");
  const [hour, setHour] = React.useState(Number(initialHour) || 0);
  const [minute, setMinute] = React.useState(Number(initialMinute) || 0);

  return (
    <div className="space-y-2">
      <Label htmlFor={`${idPrefix}-hour`}>{label}</Label>
      <input type="hidden" name={name} value={`${pad2(hour)}:${pad2(minute)}`} />
      <div className="grid grid-cols-2 gap-2">
        <NativeSelect
          id={`${idPrefix}-hour`}
          aria-label={`${label} — ساعت`}
          value={hour}
          onChange={(event) => setHour(Number(event.target.value))}
        >
          {Array.from({ length: 24 }, (_, index) => index).map((value) => (
            <option key={value} value={value}>
              {faDigits(pad2(value))}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={`${label} — دقیقه`}
          value={minute}
          onChange={(event) => setMinute(Number(event.target.value))}
        >
          {Array.from({ length: 60 }, (_, index) => index).map((value) => (
            <option key={value} value={value}>
              {faDigits(pad2(value))}
            </option>
          ))}
        </NativeSelect>
      </div>
    </div>
  );
}

function ScheduleFormFields({
  courses,
  courseTeachers,
  slot,
  idPrefix,
}: {
  courses: ScheduleCourseOption[];
  courseTeachers: CourseTeacherOption[];
  slot?: ScheduleClassView;
  idPrefix: string;
}) {
  const defaults = React.useMemo(() => defaultJalaliDates(), []);
  const [courseId, setCourseId] = React.useState<number>(
    slot?.courseId ?? courses.find((course) => course.isActive)?.id ?? 0
  );
  const [groupId, setGroupId] = React.useState<number>(slot?.groupId ?? 0);
  const [teacherId, setTeacherId] = React.useState<string>(
    slot?.teacherId ? String(slot.teacherId) : ""
  );

  const selectableCourses = React.useMemo(() => {
    const active = courses.filter((course) => course.isActive);
    if (slot && !active.some((course) => course.id === slot.courseId)) {
      const current = courses.find((course) => course.id === slot.courseId);
      if (current) return [current, ...active];
    }
    return active;
  }, [courses, slot]);

  const groups = React.useMemo(
    () => (courses.find((course) => course.id === courseId)?.groups ?? []).filter((g) => g.isActive),
    [courses, courseId]
  );
  // فقط مدرسان فعال همان دوره و همان گروه؛ هر مدرس بر اساس teacherId یک بار
  const teachers = React.useMemo(() => {
    if (!courseId || !groupId) return [];
    const seen = new Set<number>();
    const list: CourseTeacherOption[] = [];
    for (const item of courseTeachers) {
      if (item.courseId !== courseId || item.groupId !== groupId) continue;
      if (seen.has(item.teacherId)) continue;
      seen.add(item.teacherId);
      list.push(item);
    }
    return list;
  }, [courseTeachers, courseId, groupId]);

  const validFrom = slot ? storageDateToJalaliString(new Date(slot.validFromISO)) : defaults.from;
  const validTo = slot ? storageDateToJalaliString(new Date(slot.validToISO)) : defaults.to;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-course`}>دوره</Label>
          <NativeSelect
            id={`${idPrefix}-course`}
            name="courseId"
            value={courseId}
            onChange={(event) => {
              setCourseId(Number(event.target.value));
              setGroupId(0);
              setTeacherId("");
            }}
            required
          >
            <option value={0} disabled>
              انتخاب دوره…
            </option>
            {selectableCourses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
                {course.isActive ? "" : " (غیرفعال)"}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-group`}>گروه</Label>
          <NativeSelect
            id={`${idPrefix}-group`}
            name="groupId"
            value={groupId}
            onChange={(event) => {
              setGroupId(Number(event.target.value));
              setTeacherId("");
            }}
            required
            disabled={groups.length === 0}
          >
            <option value={0} disabled>
              {groups.length === 0 ? "برای این دوره گروهی ثبت نشده" : "انتخاب گروه…"}
            </option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {courses.find((course) => course.id === courseId)?.title} - {group.code}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-teacher`}>مدرس</Label>
          <NativeSelect
            id={`${idPrefix}-teacher`}
            name="teacherId"
            value={teacherId}
            onChange={(event) => setTeacherId(event.target.value)}
            required
            disabled={teachers.length === 0}
          >
            <option value="" disabled>
              {teachers.length === 0
                ? courseId && groupId
                  ? "برای این گروه مدرس فعالی تخصیص نیافته"
                  : "ابتدا دوره و گروه را انتخاب کنید"
                : "انتخاب مدرس…"}
            </option>
            {teachers.map((teacher) => (
              <option key={teacher.teacherId} value={teacher.teacherId}>
                {teacher.teacherName}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-weekday`}>روز هفته</Label>
          <NativeSelect
            id={`${idPrefix}-weekday`}
            name="weekday"
            defaultValue={slot?.weekday ?? 0}
          >
            {WEEKDAY_NAMES.map((name, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <TimeField
          name="start"
          label="ساعت شروع"
          defaultValue={
            slot
              ? `${pad2(Math.floor(slot.startMinutes / 60))}:${pad2(slot.startMinutes % 60)}`
              : "10:00"
          }
          idPrefix={`${idPrefix}-start`}
        />
        <TimeField
          name="end"
          label="ساعت پایان"
          defaultValue={
            slot
              ? `${pad2(Math.floor(slot.endMinutes / 60))}:${pad2(slot.endMinutes % 60)}`
              : "12:00"
          }
          idPrefix={`${idPrefix}-end`}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <JalaliDateField
          name="validFrom"
          label="تاریخ شروع اعتبار"
          defaultValue={validFrom}
          idPrefix={`${idPrefix}-from`}
        />
        <JalaliDateField
          name="validTo"
          label="تاریخ پایان اعتبار"
          defaultValue={validTo}
          idPrefix={`${idPrefix}-to`}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-location`}>محل برگزاری (اختیاری)</Label>
        <Input
          id={`${idPrefix}-location`}
          name="location"
          defaultValue={slot?.location ?? ""}
          maxLength={150}
          placeholder="مثلاً: کلاس ۳ — طبقه دوم یا کلاس آنلاین"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-description`}>توضیحات (اختیاری)</Label>
        <Textarea
          id={`${idPrefix}-description`}
          name="description"
          defaultValue={slot?.description ?? ""}
          maxLength={1000}
          rows={2}
          placeholder="یادداشت کوتاه برای این نوبت کلاس…"
        />
      </div>

      <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-surface-inset/70 px-4 py-3">
        <Checkbox name="isActive" value="on" defaultChecked={slot?.isActive ?? true} />
        <span className="text-sm font-semibold text-foreground">برنامه فعال باشد</span>
      </label>
    </div>
  );
}

function CreateScheduleDialog({
  courses,
  courseTeachers,
}: {
  courses: ScheduleCourseOption[];
  courseTeachers: CourseTeacherOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [formKey, setFormKey] = React.useState(0);
  const [state, setState] = React.useState<ActionState | null>(null);
  const [pending, startTransition] = useTransition();

  // ارسال دستی FormData: React فرم را پس از خطا بازنشانی نمی‌کند و
  // مقادیر واردشده کاربر هنگام نمایش پیام تداخل حفظ می‌شوند.
  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await createScheduleAction(null, formData);
      setState(result);
      if (result.success) {
        setOpen(false);
        setFormKey((key) => key + 1);
        router.refresh();
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setState(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="gradient">
          <CalendarPlus />
          برنامه جدید
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>ایجاد برنامه هفتگی</DialogTitle>
            <DialogDescription>
              یک نوبت کلاس تکرارشونده تعریف کنید؛ این برنامه در همه هفته‌های بازه اعتبار
              نمایش داده می‌شود.
            </DialogDescription>
          </DialogHeader>

          <ScheduleFormFields
            key={formKey}
            courses={courses}
            courseTeachers={courseTeachers}
            idPrefix="new-schedule"
          />

          {state?.error ? <FieldError message={state.error} /> : null}

          <DialogFooter>
            <Button type="submit" variant="gradient" loading={pending}>
              ثبت برنامه
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditScheduleDialog({
  slot,
  courses,
  courseTeachers,
  trigger,
}: {
  slot: ScheduleClassView;
  courses: ScheduleCourseOption[];
  courseTeachers: CourseTeacherOption[];
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [state, setState] = React.useState<ActionState | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updateScheduleAction(null, formData);
      setState(result);
      if (result.success) {
        setOpen(false);
        router.refresh();
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setState(null);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-2xl">
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <input type="hidden" name="id" value={slot.id} />
          <DialogHeader>
            <DialogTitle>ویرایش برنامه هفتگی</DialogTitle>
            <DialogDescription>
              {slot.groupCode ? `${slot.courseTitle} - ${slot.groupCode}` : slot.courseTitle} —{" "}
              {WEEKDAY_NAMES[slot.weekday]}
            </DialogDescription>
          </DialogHeader>

          <ScheduleFormFields
            courses={courses}
            courseTeachers={courseTeachers}
            slot={slot}
            idPrefix={`edit-schedule-${slot.id}`}
          />

          {state?.error ? <FieldError message={state.error} /> : null}

          <DialogFooter>
            <Button type="submit" loading={pending}>
              ذخیره تغییرات
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ToggleScheduleButton({ slot }: { slot: ScheduleClassView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          await setScheduleActiveAction(slot.id, !slot.isActive);
          router.refresh();
        })
      }
      title={slot.isActive ? "غیرفعال کردن برنامه" : "فعال کردن دوباره برنامه"}
    >
      <Power />
      <span className="hidden sm:inline">{slot.isActive ? "غیرفعال" : "فعال"}</span>
    </Button>
  );
}

function ScheduleActions({
  slot,
  courses,
  courseTeachers,
}: {
  slot: ScheduleClassView;
  courses: ScheduleCourseOption[];
  courseTeachers: CourseTeacherOption[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <EditScheduleDialog
        slot={slot}
        courses={courses}
        courseTeachers={courseTeachers}
        trigger={
          <Button type="button" variant="ghost" size="sm">
            <Pencil />
            <span className="hidden sm:inline">ویرایش</span>
          </Button>
        }
      />
      <ToggleScheduleButton slot={slot} />
      <ConfirmActionButton
        action={deleteScheduleAction.bind(null, slot.id)}
        title="حذف برنامه هفتگی"
        description="این نوبت کلاس از برنامه هفتگی حذف می‌شود. سوابق جلسات، حضور و غیاب و اطلاعات دوره دست‌نخورده باقی می‌مانند. برای نگه‌داشتن سابقه می‌توانید به‌جای حذف، برنامه را غیرفعال کنید."
        confirmText="بله، برنامه حذف شود"
      >
        <Button
          type="button"
          variant="ghost"
          size="iconSm"
          className="text-red-500 hover:bg-red-50 hover:text-red-600"
          title="حذف برنامه"
        >
          <Trash2 />
        </Button>
      </ConfirmActionButton>
    </div>
  );
}

interface ScheduleFiltersState {
  course: string;
  teacher: string;
  status: string;
  query: string;
}

/**
 * «بارگذاری بیشتر» برنامه‌های هفتگی — پنل ادمین
 *
 * - بار اول فقط ۸ برنامه از سرور می‌آید؛ هر کلیک «بارگذاری بیشتر» ۸ برنامه بعدی
 *   را اضافه می‌کند و موارد قبلی دست‌نخورده می‌مانند.
 * - فیلترها و جست‌وجو سمت سرور اعمال می‌شوند؛ با تغییر هر فیلتر، فهرست از ابتدا
 *   بارگذاری می‌شود.
 */
export function ScheduleManager({
  initial,
  totalCount,
  courses,
  courseTeachers,
}: {
  initial: ScheduleChunk;
  totalCount: number;
  courses: ScheduleCourseOption[];
  courseTeachers: CourseTeacherOption[];
}) {
  const [courseFilter, setCourseFilter] = React.useState("all");
  const [teacherFilter, setTeacherFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [query, setQuery] = React.useState("");
  const [appliedQuery, setAppliedQuery] = React.useState("");

  const [slots, setSlots] = React.useState<ScheduleChunk["rows"]>(initial.rows);
  const [total, setTotal] = React.useState(initial.total);
  const [nextOffset, setNextOffset] = React.useState<number | null>(initial.nextOffset);
  const [error, setError] = React.useState<string | null>(initial.error ?? null);
  const [loading, setLoading] = React.useState(false);
  const [loadingMore, startLoadMore] = React.useTransition();
  const requestRef = React.useRef(0);
  const firstRenderRef = React.useRef(true);

  const teacherOptions = React.useMemo(() => {
    const map = new Map<number, string>();
    for (const item of courseTeachers) map.set(item.teacherId, item.teacherName);
    for (const slot of slots) map.set(slot.teacherId, slot.teacherName);
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [courseTeachers, slots]);

  // پس از هر تغییر سمت سرور (ایجاد/ویرایش/حذف + router.refresh) فهرست تازه می‌شود
  React.useEffect(() => {
    requestRef.current += 1;
    setSlots(initial.rows);
    setTotal(initial.total);
    setNextOffset(initial.nextOffset);
    setError(initial.error ?? null);
    setLoading(false);
    setQuery("");
    setAppliedQuery("");
    setCourseFilter("all");
    setTeacherFilter("all");
    setStatusFilter("all");
  }, [initial.rows, initial.total, initial.nextOffset, initial.error]);

  // جست‌وجو با تاخیر کوتاه تا هر کاراکتر یک درخواست نسازد
  React.useEffect(() => {
    const nextQuery = query.trim();
    if (nextQuery === appliedQuery) return;
    const timer = setTimeout(() => setAppliedQuery(nextQuery), 350);
    return () => clearTimeout(timer);
  }, [query, appliedQuery]);

  const fetchFirstPage = React.useCallback(async (filters: ScheduleFiltersState) => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoading(true);
    setError(null);
    setSlots([]);
    setTotal(0);
    setNextOffset(null);
    try {
      const chunk = await loadMoreAdminSchedulesAction({
        courseId: filters.course === "all" ? null : Number(filters.course),
        teacherId: filters.teacher === "all" ? null : Number(filters.teacher),
        status: filters.status as ScheduleStatusFilter,
        q: filters.query,
        offset: 0,
      });
      if (requestRef.current !== requestId) return;
      if (chunk.error) {
        setError(chunk.error);
        return;
      }
      setSlots(chunk.rows);
      setTotal(chunk.total);
      setNextOffset(chunk.nextOffset);
    } catch {
      if (requestRef.current === requestId) {
        setError("بارگذاری برنامه‌های هفتگی ناموفق بود.");
      }
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  }, []);

  // با تغییر هر فیلتر، فهرست از ابتدا و سمت سرور بارگذاری می‌شود
  React.useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    void fetchFirstPage({
      course: courseFilter,
      teacher: teacherFilter,
      status: statusFilter,
      query: appliedQuery,
    });
  }, [courseFilter, teacherFilter, statusFilter, appliedQuery, fetchFirstPage]);

  /** فقط ۸ برنامه بعدی خوانده و اضافه می‌شود؛ موارد قبلی دوباره دریافت نمی‌شوند */
  function loadMore() {
    if (nextOffset === null || loading || loadingMore) return;
    const requestId = requestRef.current;
    const offset = nextOffset;
    setError(null);
    startLoadMore(async () => {
      try {
        const chunk = await loadMoreAdminSchedulesAction({
          courseId: courseFilter === "all" ? null : Number(courseFilter),
          teacherId: teacherFilter === "all" ? null : Number(teacherFilter),
          status: statusFilter as ScheduleStatusFilter,
          q: appliedQuery,
          offset,
        });
        if (requestRef.current !== requestId) return;
        if (chunk.error) {
          setError(chunk.error);
          return;
        }
        setSlots((prev) => {
          const seen = new Set(prev.map((slot) => slot.id));
          const additions = chunk.rows.filter((slot) => !seen.has(slot.id));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
        setTotal(chunk.total);
        setNextOffset(chunk.nextOffset);
      } catch {
        if (requestRef.current === requestId) {
          setError("بارگذاری برنامه‌های بیشتر ناموفق بود.");
        }
      }
    });
  }

  function retry() {
    void fetchFirstPage({
      course: courseFilter,
      teacher: teacherFilter,
      status: statusFilter,
      query: appliedQuery,
    });
  }

  const hasActiveFilter =
    courseFilter !== "all" ||
    teacherFilter !== "all" ||
    statusFilter !== "all" ||
    appliedQuery !== "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
            <CalendarClock className="size-5 text-violet-500" />
            مدیریت نوبت‌های هفتگی
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {faDigits(totalCount)} برنامه ثبت‌شده — ایجاد، ویرایش، فعال/غیرفعال و حذف
          </p>
        </div>
        <CreateScheduleDialog courses={courses} courseTeachers={courseTeachers} />
      </div>

      <div className="grid gap-2 rounded-2xl border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr]">
        <div className="relative">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="جست‌وجوی دوره، مدرس، محل…"
            className="ps-9"
            aria-label="جست‌وجو در برنامه‌ها"
          />
        </div>
        <NativeSelect
          value={courseFilter}
          onChange={(event) => setCourseFilter(event.target.value)}
          aria-label="فیلتر دوره"
        >
          <option value="all">همه دوره‌ها</option>
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.title}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={teacherFilter}
          onChange={(event) => setTeacherFilter(event.target.value)}
          aria-label="فیلتر مدرس"
        >
          <option value="all">همه مدرس‌ها</option>
          {teacherOptions.map((teacher) => (
            <option key={teacher.id} value={teacher.id}>
              {teacher.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          aria-label="فیلتر وضعیت"
        >
          {STATUS_FILTERS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </NativeSelect>
      </div>

      {loading ? (
        <div
          className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-card/60 px-4 py-10 text-xs font-semibold text-muted-foreground"
          role="status"
        >
          <Loader2 className="size-4 animate-spin" />
          در حال بارگذاری برنامه‌ها…
        </div>
      ) : error && slots.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-red-200 bg-red-50/60 px-4 py-8 text-center">
          <p className="text-sm font-bold text-red-600" role="alert">
            {error}
          </p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={retry}>
            تلاش دوباره
          </Button>
        </div>
      ) : slots.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-4 py-10 text-center">
          <p className="text-sm font-bold text-foreground">
            {hasActiveFilter ? "برنامه‌ای مطابق فیلتر پیدا نشد." : "هنوز برنامه‌ای ثبت نشده است."}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {hasActiveFilter
              ? "فیلترها را تغییر دهید یا یک برنامه جدید بسازید."
              : "از دکمه «برنامه جدید» اولین نوبت کلاس هفتگی را بسازید."}
          </p>
        </div>
      ) : (
        <>
          {/* دسکتاپ: جدول مدیریت */}
          <div className="hidden overflow-hidden rounded-2xl border border-border bg-card md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-inset">
                  <tr className="text-start text-[11px] font-bold text-muted-foreground">
                    <th className="px-4 py-3 text-start">دوره / مدرس</th>
                    <th className="px-4 py-3 text-start">روز و ساعت</th>
                    <th className="px-4 py-3 text-start">بازه اعتبار</th>
                    <th className="px-4 py-3 text-start">وضعیت</th>
                    <th className="px-4 py-3 text-start">عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {slots.map((slot) => (
                    <tr
                      key={slot.id}
                      className={cn(
                        "border-t border-border/70 align-top transition-colors hover:bg-accent/40",
                        slot.status !== "ACTIVE" && "opacity-80"
                      )}
                    >
                      <td className="px-4 py-3">
                        <p className="font-bold text-foreground">
                          {slot.groupCode ? `${slot.courseTitle} - ${slot.groupCode}` : slot.courseTitle}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                          <UserRound className="size-3" />
                          {slot.teacherName}
                        </p>
                        {slot.location ? (
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                            <MapPin className="size-3" />
                            {slot.location}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-bold text-foreground">
                          {WEEKDAY_NAMES[slot.weekday]}
                        </p>
                        <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                          {formatClock(slot.startMinutes)} تا {formatClock(slot.endMinutes)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
                        {formatJalaliRange(
                          new Date(slot.validFromISO),
                          new Date(slot.validToISO)
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <ScheduleStatusBadge status={slot.status} />
                      </td>
                      <td className="px-4 py-3">
                        <ScheduleActions
                          slot={slot}
                          courses={courses}
                          courseTeachers={courseTeachers}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* موبایل: کارت‌های مدیریت */}
          <ul className="space-y-2.5 md:hidden">
            {slots.map((slot) => (
              <li
                key={slot.id}
                className="rounded-2xl border border-border bg-card p-3.5 shadow-soft"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-foreground">
                      {slot.groupCode ? `${slot.courseTitle} - ${slot.groupCode}` : slot.courseTitle}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                      <UserRound className="size-3" />
                      {slot.teacherName}
                    </p>
                  </div>
                  <ScheduleStatusBadge status={slot.status} />
                </div>

                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                  <Badge variant="secondary" className="rounded-full bg-surface-inset">
                    {WEEKDAY_NAMES[slot.weekday]}
                  </Badge>
                  <Badge variant="secondary" className="rounded-full bg-surface-inset tabular-nums">
                    {formatClock(slot.startMinutes)} تا {formatClock(slot.endMinutes)}
                  </Badge>
                  {slot.location ? (
                    <Badge variant="secondary" className="rounded-full bg-surface-inset">
                      <MapPin className="size-3" />
                      {slot.location}
                    </Badge>
                  ) : null}
                </div>

                <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
                  اعتبار:{" "}
                  {formatJalaliRange(new Date(slot.validFromISO), new Date(slot.validToISO))}
                </p>

                <div className="mt-3 border-t border-border/60 pt-2">
                  <ScheduleActions
                    slot={slot}
                    courses={courses}
                    courseTeachers={courseTeachers}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {!loading && nextOffset !== null ? (
        <LoadMoreButton
          loaded={slots.length}
          total={total}
          loading={loadingMore}
          onClick={loadMore}
          error={error}
          label="بارگذاری بیشتر"
        />
      ) : null}

      {!loading && nextOffset === null && error && slots.length > 0 ? (
        <p className="text-center text-[11px] font-semibold text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
