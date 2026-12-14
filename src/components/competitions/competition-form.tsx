"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Coins, FileUp, Save, Send, Trophy, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, FieldError, Input, Label, NativeSelect, Textarea } from "@/components/ui/inputs";
import {
  COMPETITION_ALLOWED_EXTENSIONS,
  COMPETITION_EXTENSION_LABELS,
  COMPETITION_SOURCE_EXTENSIONS,
  COMPETITION_AUDIENCE_LABELS,
} from "@/lib/validation";
import { cn, faNumber } from "@/lib/utils";
import { JalaliDateTimeField } from "@/components/competitions/jalali-datetime-field";

export interface CompetitionFormGroup {
  id: number;
  code: string;
  students: Array<{ id: number; fullName: string }>;
}

export interface CompetitionFormCourse {
  id: number;
  title: string;
  students: Array<{ id: number; fullName: string }>;
  groups?: CompetitionFormGroup[];
}

export interface CompetitionFormInitial {
  title: string;
  description: string;
  rules: string;
  audienceType: string;
  courseId: number | null;
  groupId?: number | null;
  startsAt: string;
  endsAt: string;
  resultsAt: string | null;
  maxFileSizeMb: number;
  allowedExtensions: string[];
  maxScore: number;
  gamificationEnabled: boolean;
  isActive: boolean;
  studentIds: number[];
}

const BASE_EXTENSIONS = [...COMPETITION_ALLOWED_EXTENSIONS];
const SOURCE_EXTENSIONS = [...COMPETITION_SOURCE_EXTENSIONS];

/** فرم ایجاد/ویرایش مسابقه (ادمین و مدرس) */
export function CompetitionForm({
  mode,
  competitionId,
  courses,
  initial,
  submitUrl,
  successRedirect,
}: {
  mode: "create" | "edit";
  competitionId?: number;
  courses: CompetitionFormCourse[];
  initial?: Partial<CompetitionFormInitial>;
  submitUrl: string;
  successRedirect: string;
}) {
  const router = useRouter();
  const fileRefs = {
    cover: React.useRef<HTMLInputElement>(null),
    problem: React.useRef<HTMLInputElement>(null),
    guide: React.useRef<HTMLInputElement>(null),
  };

  const [title, setTitle] = React.useState(initial?.title ?? "");
  const [description, setDescription] = React.useState(initial?.description ?? "");
  const [rules, setRules] = React.useState(initial?.rules ?? "");
  const [audienceType, setAudienceType] = React.useState(initial?.audienceType ?? "COURSE");
  const [courseId, setCourseId] = React.useState<string>(
    initial?.courseId ? String(initial.courseId) : courses[0] ? String(courses[0].id) : ""
  );
  const [groupId, setGroupId] = React.useState<string>(
    initial?.groupId ? String(initial.groupId) : ""
  );
  // تاریخ‌ها به‌صورت ISO/UTC نگهداری می‌شوند؛ انتخاب و نمایش به تقویم شمسی و ساعت تهران است
  const [startsAt, setStartsAt] = React.useState(initial?.startsAt ?? "");
  const [endsAt, setEndsAt] = React.useState(initial?.endsAt ?? "");
  const [resultsAt, setResultsAt] = React.useState(initial?.resultsAt ?? "");
  const [maxFileSizeMb, setMaxFileSizeMb] = React.useState(String(initial?.maxFileSizeMb ?? 20));
  const [maxScore, setMaxScore] = React.useState(String(initial?.maxScore ?? 100));
  const [allowed, setAllowed] = React.useState<string[]>(
    initial?.allowedExtensions?.length
      ? initial.allowedExtensions
      : ["zip", "pdf", "jpg", "png", "webp"]
  );
  const [gamification, setGamification] = React.useState(Boolean(initial?.gamificationEnabled));
  const [isActive, setIsActive] = React.useState(initial?.isActive ?? true);
  const [studentIds, setStudentIds] = React.useState<number[]>(initial?.studentIds ?? []);
  const [studentQuery, setStudentQuery] = React.useState("");

  const [cover, setCover] = React.useState<File | null>(null);
  const [problemFiles, setProblemFiles] = React.useState<File[]>([]);
  const [guideFiles, setGuideFiles] = React.useState<File[]>([]);

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const selectedCourse = courses.find((c) => String(c.id) === courseId) ?? null;
  const courseGroups = selectedCourse?.groups ?? [];
  const selectedGroup = courseGroups.find((g) => String(g.id) === groupId) ?? null;
  // هنرجویان قابل انتخاب: هنرجویان گروه انتخاب‌شده؛ اگر گروهی نباشد، کل دوره
  const studentPool = React.useMemo(() => {
    const map = new Map<number, { id: number; fullName: string; courseTitle: string }>();
    const scoped = selectedGroup
      ? [{ title: `${selectedCourse?.title ?? ""} - ${selectedGroup.code}`, students: selectedGroup.students }]
      : courses;
    for (const course of scoped) {
      for (const student of course.students) {
        if (!map.has(student.id)) {
          map.set(student.id, { ...student, courseTitle: course.title });
        }
      }
    }
    return Array.from(map.values());
  }, [courses, selectedGroup, selectedCourse]);

  const filteredStudents = studentPool.filter((student) =>
    studentQuery.trim()
      ? student.fullName.includes(studentQuery.trim())
      : true
  );

  function toggleExtension(ext: string) {
    setAllowed((current) =>
      current.includes(ext) ? current.filter((item) => item !== ext) : [...current, ext]
    );
  }

  function toggleStudent(id: number) {
    setStudentIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!startsAt || !endsAt) return setError("زمان شروع و پایان مسابقه را وارد کنید.");
    if (allowed.length === 0) return setError("حداقل یک فرمت فایل مجاز انتخاب کنید.");
    if (audienceType === "COURSE" && !courseId) return setError("دوره مسابقه را انتخاب کنید.");
    if (audienceType === "COURSE" && courseGroups.length > 0 && !groupId) {
      return setError("گروه مسابقه را انتخاب کنید.");
    }
    if (audienceType === "SELECTED" && studentIds.length === 0) {
      return setError("حداقل یک هنرجو برای مسابقه انتخاب کنید.");
    }

    setBusy(true);
    try {
      const form = new FormData();
      form.append("title", title.trim());
      form.append("description", description.trim());
      form.append("rules", rules.trim());
      form.append("audienceType", audienceType);
      if (audienceType === "COURSE" && courseId) {
        form.append("courseId", courseId);
        if (groupId) form.append("groupId", groupId);
      }
      form.append("startsAt", startsAt);
      form.append("endsAt", endsAt);
      if (resultsAt) form.append("resultsAt", resultsAt);
      form.append("maxFileSizeMb", maxFileSizeMb);
      form.append("maxScore", maxScore);
      for (const ext of allowed) form.append("allowedExtensions", ext);
      if (gamification) form.append("gamificationEnabled", "on");
      if (isActive) form.append("isActive", "on");
      if (audienceType === "SELECTED") {
        for (const id of studentIds) form.append("studentIds", String(id));
      }
      if (cover) form.append("cover", cover);
      for (const file of problemFiles) form.append("problemFiles", file);
      for (const file of guideFiles) form.append("guideFiles", file);

      const res = await fetch(submitUrl, {
        method: mode === "create" ? "POST" : "PUT",
        body: form,
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; id?: number; error?: string }
        | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "ثبت مسابقه ناموفق بود.");

      router.push(
        mode === "create" && data.id
          ? successRedirect.replace("{id}", String(data.id))
          : successRedirect.replace("{id}", String(competitionId ?? ""))
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره رخ داد.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Trophy className="size-4 text-primary" aria-hidden="true" />
            اطلاعات اصلی مسابقه
          </CardTitle>
          <CardDescription>عنوان، توضیحات، قوانین و تصویر کاور مسابقه.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="competition-title">عنوان مسابقه</Label>
            <Input
              id="competition-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder="مثال: مسابقه ساخت چت‌بات هوشمند"
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="competition-description">توضیحات</Label>
              <Textarea
                id="competition-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                maxLength={8000}
                placeholder="معرفی کوتاه مسابقه…"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="competition-rules">قوانین</Label>
              <Textarea
                id="competition-rules"
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                rows={4}
                maxLength={8000}
                placeholder="شرایط شرکت، معیارهای داوری و قوانین ارسال…"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>تصویر کاور (اختیاری)</Label>
            <input
              ref={fileRefs.cover}
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              className="hidden"
              onChange={(e) => setCover(e.target.files?.[0] ?? null)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileRefs.cover.current?.click()}
              >
                <FileUp />
                انتخاب تصویر
              </Button>
              <span className="text-[11px] text-muted-foreground" dir="ltr">
                {cover ? cover.name : "JPG / PNG / WebP — حداکثر ۵ مگابایت"}
              </span>
              {cover ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => setCover(null)}>
                  حذف
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <CalendarClock className="size-4 text-primary" aria-hidden="true" />
            زمان‌بندی و انتشار
          </CardTitle>
          <CardDescription>
            مسابقه در زمان شروع به‌صورت خودکار فعال و در زمان پایان قفل می‌شود؛ مبنای زمانی ساعت سرور است.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <JalaliDateTimeField
              idPrefix="competition-starts"
              label="تاریخ و ساعت شروع"
              value={startsAt}
              onChange={setStartsAt}
              required
            />
            <JalaliDateTimeField
              idPrefix="competition-ends"
              label="تاریخ و ساعت پایان"
              value={endsAt}
              onChange={setEndsAt}
              required
              hint="زمان پایان مسابقه بر اساس ساعت تهران محاسبه می‌شود."
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <JalaliDateTimeField
              idPrefix="competition-results"
              label="زمان انتشار نتیجه (اختیاری)"
              value={resultsAt}
              onChange={setResultsAt}
              hint="خالی بماند تا نتیجه بلافاصله پس از داوری نمایش داده شود."
            />
            <div className="space-y-2">
              <Label>وضعیت انتشار</Label>
              <label className="flex items-center gap-2 rounded-xl bg-surface-inset px-3 py-2.5">
                <Checkbox checked={isActive} onCheckedChange={(v) => setIsActive(v === true)} />
                <span className="text-xs font-semibold text-foreground">
                  انتشار برای مخاطبان مجاز (در غیر این صورت پیش‌نویس می‌ماند)
                </span>
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Users className="size-4 text-primary" aria-hidden="true" />
            مخاطبان مسابقه
          </CardTitle>
          <CardDescription>مسابقه دوره‌ای، انتخابی یا سراسری.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-3">
            {(["COURSE", "SELECTED", "GLOBAL"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setAudienceType(type)}
                aria-pressed={audienceType === type}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-start text-xs font-semibold transition-colors",
                  audienceType === type
                    ? "border-primary/40 bg-primary/8 text-foreground"
                    : "border-border bg-card text-muted-foreground hover:border-primary/25"
                )}
              >
                {COMPETITION_AUDIENCE_LABELS[type]}
              </button>
            ))}
          </div>

          {audienceType === "COURSE" ? (
            <div className="space-y-2">
              <Label htmlFor="competition-course">دوره</Label>
              <NativeSelect
                id="competition-course"
                value={courseId}
                onChange={(e) => {
                  setCourseId(e.target.value);
                  setGroupId("");
                }}
              >
                {courses.length === 0 ? <option value="">دوره‌ای یافت نشد</option> : null}
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title} ({faNumber(course.students.length)} هنرجو)
                  </option>
                ))}
              </NativeSelect>
              <Label htmlFor="competition-group">گروه</Label>
              <NativeSelect
                id="competition-group"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
              >
                <option value="">
                  {courseGroups.length === 0 ? "گروهی برای این دوره ثبت نشده" : "گروه را انتخاب کنید"}
                </option>
                {courseGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {selectedCourse?.title} - {group.code} ({faNumber(group.students.length)} هنرجو)
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : null}

          {audienceType === "SELECTED" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  placeholder="جست‌وجوی نام هنرجو…"
                  className="max-w-64"
                  aria-label="جست‌وجوی هنرجو"
                />
                <span className="text-[11px] font-semibold text-muted-foreground">
                  {faNumber(studentIds.length)} هنرجو انتخاب شده
                </span>
                {selectedCourse ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setStudentIds(
                        Array.from(
                          new Set([...studentIds, ...selectedCourse.students.map((s) => s.id)])
                        )
                      )
                    }
                  >
                    انتخاب همه هنرجویان دوره
                  </Button>
                ) : null}
              </div>
              <ul className="max-h-64 space-y-1 overflow-y-auto rounded-xl bg-surface-inset p-2">
                {filteredStudents.length === 0 ? (
                  <li className="px-2 py-3 text-center text-xs text-muted-foreground">
                    هنرجویی برای انتخاب وجود ندارد.
                  </li>
                ) : (
                  filteredStudents.map((student) => (
                    <li key={student.id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-secondary/60">
                        <Checkbox
                          checked={studentIds.includes(student.id)}
                          onCheckedChange={() => toggleStudent(student.id)}
                        />
                        <span className="text-xs font-semibold text-foreground">
                          {student.fullName}
                        </span>
                        <span className="ms-auto text-[10px] text-muted-foreground">
                          {student.courseTitle}
                        </span>
                      </label>
                    </li>
                  ))
                )}
              </ul>
            </div>
          ) : null}

          {audienceType === "GLOBAL" ? (
            <p className="rounded-xl bg-surface-inset px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
              مسابقه سراسری برای تمام هنرجویان فعال سامانه نمایش داده می‌شود. ایجاد مسابقه سراسری توسط
              مدرس، دسترسی مدیریتی جدیدی برای او ایجاد نمی‌کند و مسابقه در پنل ادمین قابل مشاهده است.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <FileUp className="size-4 text-primary" aria-hidden="true" />
            فایل‌ها و محدودیت ارسال
          </CardTitle>
          <CardDescription>صورت‌مسئله، فایل‌های راهنما، فرمت‌ها و حجم مجاز پاسخ.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>فایل صورت‌مسئله</Label>
              <input
                ref={fileRefs.problem}
                type="file"
                className="hidden"
                multiple
                accept=".pdf,.zip,.jpg,.jpeg,.png,.docx,.pptx"
                onChange={(e) =>
                  setProblemFiles((prev) =>
                    [...prev, ...Array.from(e.target.files ?? [])].slice(0, 5)
                  )
                }
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileRefs.problem.current?.click()}
              >
                <FileUp />
                افزودن فایل ({faNumber(problemFiles.length)}/۵)
              </Button>
              <FileList files={problemFiles} onRemove={(i) => setProblemFiles(problemFiles.filter((_, idx) => idx !== i))} />
            </div>
            <div className="space-y-2">
              <Label>فایل‌های راهنما و منابع</Label>
              <input
                ref={fileRefs.guide}
                type="file"
                className="hidden"
                multiple
                accept=".pdf,.zip,.jpg,.jpeg,.png,.docx,.pptx"
                onChange={(e) =>
                  setGuideFiles((prev) =>
                    [...prev, ...Array.from(e.target.files ?? [])].slice(0, 6)
                  )
                }
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileRefs.guide.current?.click()}
              >
                <FileUp />
                افزودن فایل ({faNumber(guideFiles.length)}/۶)
              </Button>
              <FileList files={guideFiles} onRemove={(i) => setGuideFiles(guideFiles.filter((_, idx) => idx !== i))} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="competition-max-size">حداکثر حجم هر فایل پاسخ (مگابایت)</Label>
              <Input
                id="competition-max-size"
                type="number"
                min={1}
                max={200}
                value={maxFileSizeMb}
                onChange={(e) => setMaxFileSizeMb(e.target.value)}
              />
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-foreground">فرمت‌های مجاز پاسخ</legend>
            <div className="flex flex-wrap gap-1.5">
              {BASE_EXTENSIONS.map((ext) => (
                <ExtensionChip
                  key={ext}
                  ext={ext}
                  active={allowed.includes(ext)}
                  onToggle={() => toggleExtension(ext)}
                />
              ))}
            </div>
            <p className="pt-1 text-[11px] font-semibold text-muted-foreground">
              فایل‌های سورس‌کد (Allowlist — فقط محتوای متنی معتبر پذیرفته می‌شود):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SOURCE_EXTENSIONS.map((ext) => (
                <ExtensionChip
                  key={ext}
                  ext={ext}
                  active={allowed.includes(ext)}
                  onToggle={() => toggleExtension(ext)}
                />
              ))}
            </div>
          </fieldset>

          {mode === "edit" ? (
            <p className="rounded-xl bg-surface-inset px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
              فایل‌های جدید به فایل‌های فعلی افزوده می‌شوند و کاور جدید جایگزین کاور قبلی می‌شود.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Coins className="size-4 text-primary" aria-hidden="true" />
            امتیاز و گیمیفیکیشن
          </CardTitle>
          <CardDescription>سقف امتیاز داوری و اتصال اختیاری به سیستم امتیاز کلی.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="competition-max-score">سقف امتیاز داوری</Label>
              <Input
                id="competition-max-score"
                type="number"
                min={1}
                max={1000}
                value={maxScore}
                onChange={(e) => setMaxScore(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>محاسبه در گیمیفیکیشن</Label>
              <label className="flex items-start gap-2 rounded-xl bg-surface-inset px-3 py-2.5">
                <Checkbox
                  checked={gamification}
                  onCheckedChange={(v) => setGamification(v === true)}
                  className="mt-0.5"
                />
                <span className="text-xs leading-relaxed text-foreground">
                  امتیاز این مسابقه پس از داوری به امتیاز، مقام، نشان و رتبه‌های هنرجو اضافه شود.
                </span>
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      {error ? <FieldError message={error} /> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="gradient" loading={busy}>
          {mode === "create" ? <Send /> : <Save />}
          {mode === "create" ? "ثبت مسابقه" : "ذخیره تغییرات"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => router.back()} disabled={busy}>
          انصراف
        </Button>
      </div>
    </form>
  );
}

function ExtensionChip({
  ext,
  active,
  onToggle,
}: {
  ext: string;
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors",
        active
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-border bg-card text-muted-foreground hover:border-primary/25"
      )}
    >
      {COMPETITION_EXTENSION_LABELS[ext] ?? ext}
    </button>
  );
}

function FileList({ files, onRemove }: { files: File[]; onRemove: (index: number) => void }) {
  if (files.length === 0) return null;
  return (
    <ul className="space-y-1">
      {files.map((file, index) => (
        <li
          key={`${file.name}-${file.size}-${index}`}
          className="flex items-center gap-2 rounded-lg bg-surface-inset px-2 py-1 text-[11px]"
        >
          <span dir="ltr" className="min-w-0 flex-1 truncate">
            {file.name}
          </span>
          <button
            type="button"
            onClick={() => onRemove(index)}
            className="cursor-pointer text-muted-foreground hover:text-destructive"
            aria-label={`حذف ${file.name}`}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
