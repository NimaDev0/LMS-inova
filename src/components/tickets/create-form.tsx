"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LifeBuoy, SendHorizonal, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Label, NativeSelect, FieldError } from "@/components/ui/inputs";

const ACCEPT = ".jpg,.jpeg,.png,.pdf,.docx,.pptx,.zip";

export interface TicketCourseOption {
  id: number;
  title: string;
  teachers: { id: number; fullName: string }[];
}

/**
 * فرم ثبت تیکت توسط هنرجو
 * مدرس‌ها سمت کلاینت بر اساس دوره انتخابی فیلتر می‌شوند و
 * سمت سرور نیز مجدداً اعتبارسنجی می‌شوند (کنترل نهایی در Route).
 */
export function TicketCreateForm({
  courses,
  maxFiles,
  maxMb,
}: {
  courses: TicketCourseOption[];
  maxFiles: number;
  maxMb: number;
}) {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [courseId, setCourseId] = React.useState<number | "">("");
  const [teacherId, setTeacherId] = React.useState<number | "">("");
  const [subject, setSubject] = React.useState("");
  const [body, setBody] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const selectedCourse = courses.find((c) => c.id === courseId);
  const courseTeachers = selectedCourse?.teachers ?? [];
  const noTeacher = Boolean(courseId) && courseTeachers.length === 0;

  // با تغییر دوره، مدرس انتخاب‌شده ریست می‌شود
  function onCourseChange(value: string) {
    setCourseId(value === "" ? "" : Number(value));
    setTeacherId("");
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!courseId) return setError("دوره موردنظر را انتخاب کنید.");
    if (!teacherId) return setError("مدرس موردنظر را انتخاب کنید.");
    if (subject.trim().length < 2) return setError("عنوان پیام را وارد کنید (حداقل ۲ کاراکتر).");
    if (body.trim().length < 2) return setError("متن پیام را وارد کنید (حداقل ۲ کاراکتر).");

    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("courseId", String(courseId));
      fd.append("teacherId", String(teacherId));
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
      <div className="space-y-2">
        <Label htmlFor="ticket-course">دوره مربوطه</Label>
        <NativeSelect
          id="ticket-course"
          value={courseId === "" ? "" : String(courseId)}
          onChange={(e) => onCourseChange(e.target.value)}
        >
          <option value="">— دوره را انتخاب کنید —</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </NativeSelect>
      </div>

      <div className="space-y-2">
        <Label htmlFor="ticket-teacher">مدرس</Label>
        <NativeSelect
          id="ticket-teacher"
          value={teacherId === "" ? "" : String(teacherId)}
          onChange={(e) => setTeacherId(e.target.value === "" ? "" : Number(e.target.value))}
          disabled={!courseId || noTeacher}
        >
          <option value="">
            {courseId ? (noTeacher ? "—" : "— مدرس را انتخاب کنید —") : "ابتدا دوره را انتخاب کنید"}
          </option>
          {courseTeachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.fullName}
            </option>
          ))}
        </NativeSelect>
        {noTeacher ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold leading-relaxed text-amber-700">
            هنوز مدرسی به این دوره تخصیص نیافته است؛ لطفاً برای پشتیبانی این دوره بعداً مراجعه کنید
            یا از طریق مدیریت مرکز پیگیری کنید.
          </p>
        ) : (
          <p className="text-xs text-slate-400">
            فقط مدرس‌های تخصیص‌یافته به دوره انتخاب‌شده، این‌جا فهرست می‌شوند.
          </p>
        )}
      </div>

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
          disabled={noTeacher}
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
