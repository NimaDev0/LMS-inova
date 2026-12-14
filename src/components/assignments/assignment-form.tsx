"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarClock, Paperclip, Save, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Input,
  Textarea,
  Label,
  NativeSelect,
  Checkbox,
  FieldError,
} from "@/components/ui/inputs";
import { JalaliDateTimeField } from "@/components/competitions/jalali-datetime-field";
import { ASSIGNMENT_SCORE_OPTIONS } from "@/lib/validation";
import { faNumber } from "@/lib/utils";

const ACCEPT = ".jpg,.jpeg,.png,.pdf,.docx,.pptx";

export interface AssignmentCourseOption {
  id: number;
  title: string;
  groups: { id: number; code: string; isActive?: boolean }[];
  students: { id: number; fullName: string; groupId?: number | null }[];
}

export interface AssignmentFormValues {
  id?: number;
  title: string;
  description: string;
  courseId: number;
  groupId?: number | null;
  maxScore: number;
  publishedAt: string; // ISO
  dueAt: string; // ISO
  allowLate: boolean;
  audienceAll: boolean;
  isActive: boolean;
  recipientIds: number[];
}

/** فرم ایجاد/ویرایش تکلیف — کنترل نهایی در Route سمت سرور انجام می‌شود */
export function AssignmentForm({
  mode,
  courses,
  basePath,
  initial,
}: {
  mode: "create" | "edit";
  courses: AssignmentCourseOption[];
  basePath: string;
  initial?: AssignmentFormValues;
}) {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);

  const now = new Date();
  const weekLater = new Date(now.getTime() + 7 * 24 * 3600 * 1000);

  const [courseId, setCourseId] = React.useState<number | "">(
    initial?.courseId ?? courses[0]?.id ?? ""
  );
  const [groupId, setGroupId] = React.useState<number | "">(
    initial?.groupId ?? ""
  );
  const [title, setTitle] = React.useState(initial?.title ?? "");
  const [description, setDescription] = React.useState(initial?.description ?? "");
  const [maxScore, setMaxScore] = React.useState(String(initial?.maxScore ?? 20));
  // تاریخ‌ها به‌صورت ISO/UTC نگهداری می‌شوند و با تقویم شمسی و ساعت تهران انتخاب می‌شوند
  const [publishedAt, setPublishedAt] = React.useState(
    initial?.publishedAt ?? now.toISOString()
  );
  const [dueAt, setDueAt] = React.useState(initial?.dueAt ?? weekLater.toISOString());
  const [allowLate, setAllowLate] = React.useState(initial?.allowLate ?? false);
  const [audienceAll, setAudienceAll] = React.useState(initial?.audienceAll ?? true);
  const [isActive, setIsActive] = React.useState(initial?.isActive ?? true);
  const [selectedStudents, setSelectedStudents] = React.useState<number[]>(
    initial?.recipientIds ?? []
  );
  const [files, setFiles] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const selectedCourse = courses.find((c) => c.id === courseId);
  const groups = selectedCourse?.groups ?? [];
  const students = selectedCourse?.students ?? [];

  React.useEffect(() => {
    if (groups.length === 1 && groupId === "") {
      setGroupId(groups[0]!.id);
    }
  }, [groups, groupId]);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const file of Array.from(list)) {
      if (next.length >= 5) break;
      if (!next.some((f) => f.name === file.name && f.size === file.size)) next.push(file);
    }
    setFiles(next.slice(0, 5));
  }

  function toggleStudent(id: number) {
    setSelectedStudents((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!courseId) return setError("دوره مربوطه را انتخاب کنید.");
    if (!groupId) return setError("گروه مربوطه را انتخاب کنید.");
    if (title.trim().length < 2) return setError("عنوان تکلیف را وارد کنید (حداقل ۲ کاراکتر).");
    const score = Number(maxScore);
    if (!Number.isFinite(score) || score <= 0) return setError("سقف امتیاز معتبر نیست.");
    const publishDate = new Date(publishedAt);
    const dueDate = new Date(dueAt);
    if (Number.isNaN(publishDate.getTime()) || Number.isNaN(dueDate.getTime())) {
      return setError("تاریخ انتشار یا پایان مهلت معتبر نیست.");
    }
    if (dueDate.getTime() <= publishDate.getTime()) {
      return setError("زمان پایان مهلت باید بعد از زمان انتشار باشد.");
    }
    if (!audienceAll && selectedStudents.length === 0) {
      return setError("برای انتشار اختصاصی، حداقل یک هنرجو را انتخاب کنید.");
    }

    setBusy(true);
    try {
      const form = new FormData();
      form.append("courseId", String(courseId));
      if (typeof groupId === "number") form.append("groupId", String(groupId));
      form.append("title", title.trim());
      form.append("description", description.trim());
      form.append("maxScore", String(score));
      form.append("publishedAt", publishedAt);
      form.append("dueAt", dueAt);
      form.append("allowLate", allowLate ? "true" : "false");
      form.append("audienceAll", audienceAll ? "true" : "false");
      form.append("isActive", isActive ? "true" : "false");
      for (const id of selectedStudents) form.append("studentIds", String(id));
      for (const file of files) form.append("files", file);

      const url =
        mode === "edit" && initial?.id
          ? `/api/assignments/${initial.id}`
          : "/api/assignments";
      const res = await fetch(url, { method: "POST", body: form });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; id?: number; error?: string }
        | null;
      if (!res.ok || !data?.ok || !data.id) {
        throw new Error(data?.error ?? "ثبت تکلیف ناموفق بود.");
      }

      router.push(`${basePath}/${data.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره رخ داد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <section className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-soft">
        <h2 className="text-sm font-bold text-slate-900">اطلاعات تکلیف</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="assignment-title">عنوان تکلیف</Label>
            <Input
              id="assignment-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثلاً: تمرین پیاده‌سازی شبکه عصبی"
              maxLength={200}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="assignment-course">دوره مربوطه</Label>
            <NativeSelect
              id="assignment-course"
              value={courseId === "" ? "" : String(courseId)}
              onChange={(e) => {
                setCourseId(e.target.value === "" ? "" : Number(e.target.value));
                setGroupId("");
                setSelectedStudents([]);
              }}
              disabled={mode === "edit"}
            >
              <option value="">— انتخاب دوره —</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </NativeSelect>
            {mode === "edit" ? (
              <p className="text-[11px] text-slate-400">دوره تکلیف پس از ایجاد قابل تغییر نیست.</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="assignment-group">گروه (ترم)</Label>
            <NativeSelect
              id="assignment-group"
              value={groupId === "" ? "" : String(groupId)}
              onChange={(e) => setGroupId(e.target.value === "" ? "" : Number(e.target.value))}
              disabled={mode === "edit" && false}
            >
              <option value="">— انتخاب گروه —</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.code}{group.isActive === false ? " (غیرفعال)" : ""}
                </option>
              ))}
            </NativeSelect>
            {mode === "edit" ? (
              <p className="text-[11px] text-slate-400">گروه تکلیف قابل تغییر است.</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="assignment-score">سقف امتیاز</Label>
            <Input
              id="assignment-score"
              type="number"
              min={1}
              max={1000}
              step="0.5"
              value={maxScore}
              onChange={(e) => setMaxScore(e.target.value)}
              dir="ltr"
            />
            <div className="flex flex-wrap gap-1.5">
              {ASSIGNMENT_SCORE_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setMaxScore(String(option))}
                  className="cursor-pointer rounded-full border border-border px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 transition-colors hover:border-violet-300 hover:text-violet-700"
                >
                  {faNumber(option)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="assignment-description">توضیحات کامل</Label>
            <Textarea
              id="assignment-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={6}
              placeholder="شرح تکلیف، معیارهای ارزیابی و نکات مهم…"
              maxLength={8000}
            />
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-soft">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <CalendarClock className="size-4 text-violet-500" />
          زمان‌بندی انتشار و مهلت
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <JalaliDateTimeField
            idPrefix="assignment-publish"
            label="تاریخ و ساعت انتشار"
            value={publishedAt}
            onChange={setPublishedAt}
          />
          <JalaliDateTimeField
            idPrefix="assignment-due"
            label="تاریخ و ساعت پایان مهلت"
            value={dueAt}
            onChange={setDueAt}
            hint="مهلت ارسال بر اساس ساعت تهران محاسبه می‌شود."
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
            <Checkbox
              checked={allowLate}
              onCheckedChange={(checked) => setAllowLate(checked === true)}
              className="mt-0.5"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-700">
                اجازه ارسال دیرهنگام
              </span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-400">
                پس از پایان مهلت، پاسخ ثبت و به‌عنوان «دیرهنگام» مشخص می‌شود.
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
            <Checkbox
              checked={isActive}
              onCheckedChange={(checked) => setIsActive(checked === true)}
              className="mt-0.5"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-700">تکلیف فعال باشد</span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-400">
                تکلیف غیرفعال برای هنرجویان قابل مشاهده نیست.
              </span>
            </span>
          </label>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-soft">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Users className="size-4 text-blue-500" />
          مخاطبان تکلیف
        </h2>

        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setAudienceAll(true)}
            className={`cursor-pointer rounded-lg border px-4 py-3 text-start transition-colors ${
              audienceAll
                ? "border-violet-300 bg-violet-50"
                : "border-border bg-slate-50/60 hover:border-violet-200"
            }`}
          >
            <span className="block text-sm font-bold text-slate-800">تمام هنرجویان دوره</span>
            <span className="mt-0.5 block text-[11px] text-slate-400">
              همه هنرجویان ثبت‌نام‌شده این دوره تکلیف را می‌بینند.
            </span>
          </button>
          <button
            type="button"
            onClick={() => setAudienceAll(false)}
            className={`cursor-pointer rounded-lg border px-4 py-3 text-start transition-colors ${
              !audienceAll
                ? "border-violet-300 bg-violet-50"
                : "border-border bg-slate-50/60 hover:border-violet-200"
            }`}
          >
            <span className="block text-sm font-bold text-slate-800">هنرجویان انتخاب‌شده</span>
            <span className="mt-0.5 block text-[11px] text-slate-400">
              فقط افراد انتخاب‌شده به تکلیف دسترسی دارند.
            </span>
          </button>
        </div>

        {!audienceAll ? (
          <div className="space-y-2 rounded-lg border border-border bg-slate-50/50 p-3">
            {(groupId ? students.filter((s) => s.groupId === groupId || s.groupId == null) : students).length === 0 ? (
              <p className="py-2 text-center text-xs text-slate-400">
                هنرجویی در این دوره ثبت‌نام نکرده است.
              </p>
            ) : (
              <div className="grid max-h-56 gap-1 overflow-y-auto sm:grid-cols-2">
                {(groupId ? students.filter((s) => s.groupId === groupId || s.groupId == null) : students).map((student) => (
                  <label
                    key={student.id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-600 hover:bg-secondary"
                  >
                    <Checkbox
                      checked={selectedStudents.includes(student.id)}
                      onCheckedChange={() => toggleStudent(student.id)}
                    />
                    <span className="truncate">{student.fullName}</span>
                  </label>
                ))}
              </div>
            )}
            <p className="text-[11px] font-semibold text-violet-600">
              {faNumber(selectedStudents.length)} هنرجو انتخاب شده است
            </p>
          </div>
        ) : null}
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-soft">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Paperclip className="size-4 text-slate-400" />
          فایل‌های راهنما
        </h2>
        <p className="text-[11px] text-slate-400">
          JPG، JPEG، PNG، PDF، DOCX، PPTX — حداکثر ۵ فایل برای هر تکلیف.
        </p>

        {files.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {files.map((file, index) => (
              <li
                key={`${file.name}-${file.size}`}
                className="flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50/70 px-3 py-1 text-xs font-semibold text-violet-700"
              >
                <span dir="ltr" className="max-w-40 truncate">
                  {file.name}
                </span>
                <button
                  type="button"
                  onClick={() => setFiles(files.filter((_, i) => i !== index))}
                  className="cursor-pointer rounded-full p-0.5 text-violet-400 hover:bg-violet-100 hover:text-violet-700"
                  aria-label={`حذف ${file.name}`}
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <input
          ref={fileRef}
          type="file"
          className="hidden"
          accept={ACCEPT}
          multiple
          onChange={(e) => addFiles(e.target.files)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileRef.current?.click()}
          disabled={busy || files.length >= 5}
        >
          <Paperclip />
          افزودن فایل ({faNumber(files.length)}/۵)
        </Button>
      </section>

      {error ? (
        <div className="flex items-start gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="gradient" loading={busy}>
          <Save />
          {mode === "create" ? "ایجاد تکلیف" : "ذخیره تغییرات"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => router.push(basePath)}
          disabled={busy}
        >
          انصراف
        </Button>
      </div>
    </form>
  );
}
