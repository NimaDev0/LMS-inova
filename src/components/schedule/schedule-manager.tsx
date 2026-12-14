"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import {
  CalendarPlus,
  CalendarClock,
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
import { JalaliDateField } from "@/components/schedule/jalali-date-field";
import {
  ScheduleStatusBadge,
  type ScheduleClassView,
} from "@/components/schedule/weekly-schedule";
import {
  createScheduleAction,
  deleteScheduleAction,
  setScheduleActiveAction,
  updateScheduleAction,
} from "@/actions/schedule";
import type { ActionState } from "@/actions/students";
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
  const teachers = React.useMemo(
    () =>
      courseTeachers.filter(
        (item) =>
          item.courseId === courseId && (!item.groupId || !groupId || item.groupId === groupId)
      ),
    [courseTeachers, courseId, groupId]
  );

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
            onChange={(event) => setGroupId(Number(event.target.value))}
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
            defaultValue={slot?.teacherId ?? ""}
            required
            disabled={teachers.length === 0}
          >
            <option value="" disabled>
              {teachers.length === 0 ? "برای این دوره مدرسی تخصیص نیافته" : "انتخاب مدرس…"}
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

export function ScheduleManager({
  slots,
  courses,
  courseTeachers,
}: {
  slots: ScheduleClassView[];
  courses: ScheduleCourseOption[];
  courseTeachers: CourseTeacherOption[];
}) {
  const [courseFilter, setCourseFilter] = React.useState("all");
  const [teacherFilter, setTeacherFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [query, setQuery] = React.useState("");

  const teacherOptions = React.useMemo(() => {
    const map = new Map<number, string>();
    for (const item of courseTeachers) map.set(item.teacherId, item.teacherName);
    for (const slot of slots) map.set(slot.teacherId, slot.teacherName);
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [courseTeachers, slots]);

  const filtered = React.useMemo(() => {
    const needle = query.trim();
    return slots.filter((slot) => {
      if (courseFilter !== "all" && String(slot.courseId) !== courseFilter) return false;
      if (teacherFilter !== "all" && String(slot.teacherId) !== teacherFilter) return false;
      if (statusFilter !== "all" && slot.status !== statusFilter) return false;
      if (needle) {
        const haystack = `${slot.courseTitle} ${slot.teacherName} ${slot.location ?? ""}`;
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [slots, courseFilter, teacherFilter, statusFilter, query]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
            <CalendarClock className="size-5 text-violet-500" />
            مدیریت نوبت‌های هفتگی
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {faDigits(slots.length)} برنامه ثبت‌شده — ایجاد، ویرایش، فعال/غیرفعال و حذف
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

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-4 py-10 text-center">
          <p className="text-sm font-bold text-foreground">برنامه‌ای مطابق فیلتر پیدا نشد.</p>
          <p className="mt-1 text-xs text-muted-foreground">
            فیلترها را تغییر دهید یا یک برنامه جدید بسازید.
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
                  {filtered.map((slot) => (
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
            {filtered.map((slot) => (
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
    </div>
  );
}
