"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LifeBuoy, Paperclip, ShieldCheck, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Label, NativeSelect, FieldError } from "@/components/ui/inputs";
import { cn } from "@/lib/utils";

const ACCEPT = ".jpg,.jpeg,.png,.pdf,.docx,.pptx,.zip";
const MANAGEMENT_LABEL = "مدیریت سامانه";

interface CourseOption {
  id: number;
  title: string;
}

interface TeacherOption {
  id: number;
  fullName: string;
}

interface RecipientsResponse {
  ok?: boolean;
  courses?: CourseOption[];
  teachers?: TeacherOption[];
  management?: { available: boolean; label: string };
  error?: string;
}

/**
 * فرم ثبت پیام توسط هنرجو
 * فهرست گیرندگان فقط از API سمت سرور و فیلترشده بر اساس گروه هنرجو گرفته می‌شود.
 * گزینه «مدیریت سامانه» مستقل از دوره و مدرس قابل انتخاب است.
 */
export function TicketCreateForm({
  maxFiles,
  maxMb,
}: {
  maxFiles: number;
  maxMb: number;
}) {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const teacherRequestSeq = React.useRef(0);

  const [courses, setCourses] = React.useState<CourseOption[]>([]);
  const [coursesLoading, setCoursesLoading] = React.useState(true);
  const [coursesError, setCoursesError] = React.useState<string | null>(null);
  const [management, setManagement] = React.useState({
    available: true,
    label: MANAGEMENT_LABEL,
  });

  const [recipientType, setRecipientType] = React.useState<"TEACHER" | "MANAGEMENT">(
    "TEACHER"
  );
  const [courseId, setCourseId] = React.useState<number | "">("");
  const [teachers, setTeachers] = React.useState<TeacherOption[]>([]);
  const [teachersLoading, setTeachersLoading] = React.useState(false);
  const [teachersError, setTeachersError] = React.useState<string | null>(null);
  const [teacherId, setTeacherId] = React.useState<number | "">("");

  const [subject, setSubject] = React.useState("");
  const [body, setBody] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const applyRecipientsMeta = React.useCallback((data: RecipientsResponse) => {
    if (Array.isArray(data.courses)) setCourses(data.courses);
    if (data.management && typeof data.management.available === "boolean") {
      setManagement({
        available: data.management.available,
        label: data.management.label || MANAGEMENT_LABEL,
      });
    }
  }, []);

  // بارگذاری اولیه: دوره‌های فعال هنرجو + وضعیت گیرنده مدیریت
  React.useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      setCoursesLoading(true);
      setCoursesError(null);
      try {
        const res = await fetch("/api/tickets/recipients", { cache: "no-store" });
        const data = (await res.json().catch(() => null)) as RecipientsResponse | null;
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error ?? "دریافت فهرست گیرندگان ناموفق بود.");
        }
        if (cancelled) return;
        applyRecipientsMeta(data);
      } catch (err) {
        if (cancelled) return;
        setCoursesError(
          err instanceof Error ? err.message : "دریافت فهرست گیرندگان ناموفق بود."
        );
      } finally {
        if (!cancelled) setCoursesLoading(false);
      }
    }
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [applyRecipientsMeta]);

  // با تغییر دوره: پاک‌کردن مدرس قبلی و بارگذاری مدرس‌های گروه همان دوره
  function onCourseChange(value: string) {
    const nextCourseId = value === "" ? "" : Number(value);
    setCourseId(nextCourseId);
    setTeacherId("");
    setTeachers([]);
    setTeachersError(null);
    setError(null);

    const seq = ++teacherRequestSeq.current;
    if (nextCourseId === "") {
      setTeachersLoading(false);
      return;
    }

    setTeachersLoading(true);
    fetch(`/api/tickets/recipients?courseId=${nextCourseId}`, { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as RecipientsResponse | null;
        if (seq !== teacherRequestSeq.current) return;
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error ?? "دریافت فهرست مدرس‌ها ناموفق بود.");
        }
        applyRecipientsMeta(data);
        setTeachers(Array.isArray(data.teachers) ? data.teachers : []);
      })
      .catch((err) => {
        if (seq !== teacherRequestSeq.current) return;
        setTeachers([]);
        setTeachersError(
          err instanceof Error ? err.message : "دریافت فهرست مدرس‌ها ناموفق بود."
        );
      })
      .finally(() => {
        if (seq === teacherRequestSeq.current) setTeachersLoading(false);
      });
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (next.length >= maxFiles) break;
      if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setFiles(next.slice(0, maxFiles));
  }

  const noTeacher =
    Boolean(courseId) && !teachersLoading && !teachersError && teachers.length === 0;
  const managementUnavailable = !management.available;

  const canSubmit =
    recipientType === "MANAGEMENT"
      ? !managementUnavailable
      : Boolean(courseId) &&
        Boolean(teacherId) &&
        !teachersLoading &&
        !teachersError &&
        !noTeacher;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (recipientType === "MANAGEMENT") {
      if (managementUnavailable) {
        return setError("در حال حاضر مدیریت سامانه برای دریافت پیام در دسترس نیست.");
      }
    } else {
      if (!courseId) return setError("دوره موردنظر را انتخاب کنید.");
      if (teachersLoading) return setError("فهرست مدرس‌ها در حال بارگذاری است.");
      if (noTeacher) {
        return setError(
          "برای گروه شما در این دوره مدرسی تخصیص نیافته است؛ می‌توانید پیام را به مدیریت سامانه ارسال کنید."
        );
      }
      if (!teacherId) return setError("مدرس گروه خود را انتخاب کنید.");
    }

    if (subject.trim().length < 2) return setError("عنوان پیام را وارد کنید (حداقل ۲ کاراکتر).");
    if (body.trim().length < 2) return setError("متن پیام را وارد کنید (حداقل ۲ کاراکتر).");

    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("recipientType", recipientType);
      if (recipientType === "TEACHER") {
        fd.append("courseId", String(courseId));
        fd.append("teacherId", String(teacherId));
      }
      fd.append("subject", subject.trim());
      fd.append("messageBody", body.trim());
      for (const f of files) fd.append("files", f);

      const res = await fetch("/api/tickets", { method: "POST", body: fd });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; ticketId?: number; error?: string }
        | null;

      if (!res.ok || !data?.ticketId) {
        throw new Error(data?.error ?? "ارسال پیام ناموفق بود.");
      }
      router.push(`/dashboard/tickets/${data.ticketId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {/* انتخاب نوع گیرنده */}
      <div className="space-y-2">
        <Label>گیرنده پیام</Label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={recipientType === "TEACHER"}
            onClick={() => {
              setRecipientType("TEACHER");
              setError(null);
            }}
            className={cn(
              "flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors",
              recipientType === "TEACHER"
                ? "border-transparent bg-brand-gradient text-white shadow-sm"
                : "border-border bg-card text-foreground/80 hover:bg-secondary/60"
            )}
          >
            <UserRound className="size-4" aria-hidden="true" />
            مدرس گروه من
          </button>
          <button
            type="button"
            aria-pressed={recipientType === "MANAGEMENT"}
            onClick={() => {
              setRecipientType("MANAGEMENT");
              setError(null);
            }}
            className={cn(
              "flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors",
              recipientType === "MANAGEMENT"
                ? "border-transparent bg-brand-gradient text-white shadow-sm"
                : "border-border bg-card text-foreground/80 hover:bg-secondary/60"
            )}
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            {management.label}
          </button>
        </div>
        {recipientType === "MANAGEMENT" ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            پیام شما مستقیماً به صندوق مدیریت سامانه ارسال می‌شود؛ نیازی به انتخاب دوره یا
            مدرس نیست. پاسخ مدیریت در همین صفحه قابل مشاهده است.
          </p>
        ) : (
          <p className="text-xs text-slate-400">
            برای هر دوره فقط مدرس‌های گروه تخصیص‌یافته به خودتان نمایش داده می‌شوند.
          </p>
        )}
        {managementUnavailable ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold leading-relaxed text-amber-700">
            در حال حاضر حساب مدیریت فعالی برای دریافت پیام وجود ندارد.
          </p>
        ) : null}
      </div>

      {recipientType === "TEACHER" ? (
        <>
          <div className="space-y-2">
            <Label htmlFor="ticket-course">دوره مربوطه</Label>
            <NativeSelect
              id="ticket-course"
              value={courseId === "" ? "" : String(courseId)}
              onChange={(e) => onCourseChange(e.target.value)}
              disabled={coursesLoading || busy}
            >
              <option value="">
                {coursesLoading
                  ? "در حال بارگذاری دوره‌ها…"
                  : courses.length === 0
                    ? "دوره فعالی وجود ندارد"
                    : "— دوره را انتخاب کنید —"}
              </option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </NativeSelect>
            {coursesError ? (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-semibold leading-relaxed text-destructive">
                {coursesError}
              </p>
            ) : courses.length === 0 && !coursesLoading ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold leading-relaxed text-amber-700">
                هنوز دوره فعالی به شما تخصیص نیافته است؛ اما می‌توانید با انتخاب «
                {management.label}» پیام ارسال کنید.
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="ticket-teacher">مدرس گروه شما</Label>
            <NativeSelect
              id="ticket-teacher"
              value={teacherId === "" ? "" : String(teacherId)}
              onChange={(e) =>
                setTeacherId(e.target.value === "" ? "" : Number(e.target.value))
              }
              disabled={!courseId || teachersLoading || Boolean(teachersError) || noTeacher || busy}
            >
              <option value="">
                {!courseId
                  ? "ابتدا دوره را انتخاب کنید"
                  : teachersLoading
                    ? "در حال بارگذاری مدرس‌ها…"
                    : teachersError
                      ? "خطا در دریافت مدرس‌ها"
                      : noTeacher
                        ? "—"
                        : "— مدرس گروه خود را انتخاب کنید —"}
              </option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </NativeSelect>

            {!courseId ? (
              <p className="text-xs text-slate-400">
                برای مشاهده فهرست مدرس‌ها، ابتدا دوره را انتخاب کنید.
              </p>
            ) : teachersLoading ? (
              <p className="text-xs text-slate-400" role="status">
                در حال بارگذاری فهرست مدرس‌های گروه شما…
              </p>
            ) : teachersError ? (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-semibold leading-relaxed text-destructive">
                {teachersError}
              </p>
            ) : noTeacher ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold leading-relaxed text-amber-700">
                برای گروه شما در این دوره مدرسی تخصیص نیافته است؛ لطفاً پیام خود را از گزینه «
                {management.label}» ارسال کنید.
              </p>
            ) : (
              <p className="text-xs text-slate-400">
                فقط مدرس‌های گروه شما در دوره انتخاب‌شده نمایش داده می‌شوند.
              </p>
            )}
          </div>
        </>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="ticket-subject">عنوان پیام</Label>
        <Input
          id="ticket-subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="مثلاً: سؤال درباره تمرین جلسه دوم"
          maxLength={150}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="ticket-body">متن پیام</Label>
        <Textarea
          id="ticket-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={5}
          placeholder="پرسش خود را به‌طور کامل شرح دهید…"
          maxLength={5000}
        />
      </div>

      {/* پیوست‌ها */}
      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${f.size}`}
              className="flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50/70 px-3 py-1 text-xs font-semibold text-violet-700"
            >
              <span dir="ltr" className="max-w-40 truncate">{f.name}</span>
              <button
                type="button"
                onClick={() => setFiles(files.filter((_, idx) => idx !== i))}
                className="cursor-pointer rounded-full p-0.5 text-violet-400 transition-colors hover:bg-violet-100 hover:text-violet-700"
                aria-label={`حذف ${f.name}`}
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

      {error ? <FieldError message={error} /> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          variant="gradient"
          loading={busy}
          disabled={!canSubmit || busy}
        >
          <LifeBuoy />
          ارسال پیام
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => fileRef.current?.click()}
          disabled={busy || files.length >= maxFiles}
        >
          <Paperclip />
          پیوست ({files.length}/{maxFiles})
        </Button>
        <span className="text-xs text-slate-400">
          هر فایل تا {maxMb} مگابایت — JPG، PNG، PDF، DOCX، PPTX، ZIP
        </span>
      </div>
    </form>
  );
}
