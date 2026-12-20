"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { Copy, Check, KeyRound, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Label, Checkbox, FieldError } from "@/components/ui/inputs";
import type { ActionState } from "@/actions/students";
import {
  createStudentAction,
  updateStudentAction,
  resetStudentPasswordAction,
  setStudentCoursesAction,
  transferStudentGroupAction,
} from "@/actions/students";
import { generatePassword, faNumber, formatJalaliDate, cn } from "@/lib/utils";
import { avatarSrc } from "@/lib/avatar-url";
import { UsernameField } from "@/components/admin/username-field";
import { formatToman } from "@/lib/validation";

export interface CourseOption {
  id: number;
  title: string;
  isActive: boolean;
  groups: { id: number; code: string; isActive: boolean }[];
}

export interface StudentRow {
  id: number;
  fullName: string;
  username: string;
  isActive: boolean;
  phone: string | null; // فقط در پنل ادمین
  nationalId: string | null; // فقط در پنل ادمین
  parentPhone: string | null; // فقط در پنل ادمین
  avatarKey: string | null;
  // آپدیت ۱۰ — اطلاعیه غیرفعال‌سازی (فقط پنل ادمین)
  deactivationReason: string | null;
  deactivationAmount: number | null;
  deactivationPayUrl: string | null;
  deactivationPayTitle: string | null;
  deactivatedAt: string | null;
  createdAt: string;
  courses: {
    id: number;
    title: string;
    isActive: boolean;
    groupId?: number | null;
    groupCode?: string | null;
  }[];
}

/** فیلد کد ملی — فقط ادمین؛ ذخیره به‌صورت String برای حفظ صفر ابتدایی */
function NationalIdField({ id, defaultValue }: { id: string; defaultValue?: string | null }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>کد ملی</Label>
      <Input
        id={id}
        name="nationalId"
        type="text"
        inputMode="numeric"
        dir="ltr"
        className="text-start font-mono"
        placeholder="0012345679"
        defaultValue={defaultValue ?? ""}
        maxLength={20}
        autoComplete="off"
      />
      <p className="text-xs text-slate-400">
        ۱۰ رقم؛ اعتبار آن با الگوریتم رسمی کد ملی بررسی می‌شود. فقط مدیریت سامانه آن را
        می‌بیند.
      </p>
    </div>
  );
}

/** فیلد شماره تماس هنرجو (اختیاری) — نمایش انحصاری به ادمین */
function PhoneField({ id, defaultValue }: { id: string; defaultValue?: string | null }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>شماره تماس هنرجو (اختیاری)</Label>
      <Input
        id={id}
        name="phone"
        type="tel"
        dir="ltr"
        className="text-start"
        placeholder="09123456789"
        defaultValue={defaultValue ?? ""}
        maxLength={30}
      />
      <p className="text-xs text-slate-400">
        فقط مدیریت سامانه این شماره را می‌بیند؛ برای مدرس و خود هنرجو نمایش داده نمی‌شود.
      </p>
    </div>
  );
}

/** فیلد شماره تماس والدین (اختیاری) — نمایش انحصاری به ادمین */
function ParentPhoneField({ id, defaultValue }: { id: string; defaultValue?: string | null }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>شماره تماس والدین (اختیاری)</Label>
      <Input
        id={id}
        name="parentPhone"
        type="tel"
        dir="ltr"
        className="text-start"
        placeholder="09123456789"
        defaultValue={defaultValue ?? ""}
        maxLength={30}
      />
      <p className="text-xs text-slate-400">
        خالی گذاشتن این فیلد مانع ثبت هنرجو نیست؛ شماره فقط برای مدیریت سامانه قابل
        مشاهده است.
      </p>
    </div>
  );
}

// ---------- نمایش رمز عبور با دکمه کپی ----------

function CopyablePassword({ password }: { password: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(password);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          /* کلیپ‌بورد در دسترس نیست */
        }
      }}
      className="flex w-full my-10 cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-violet-300 bg-violet-50/70 px-4 py-3 text-start transition-colors hover:bg-violet-100/70"
      dir="ltr"
    >
      <span className="select-all font-mono text-base font-bold tracking-wide text-violet-800">
        {password}
      </span>
      <span className="flex items-center gap-1 text-xs font-bold text-violet-500">
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? "کپی شد" : "کپی"}
      </span>
    </button>
  );
}

// ---------- فیلد رمز عبور با دکمه تولید ----------

function PasswordField({
  name,
  label,
  id,
  value,
  onChange,
  error,
  autoComplete,
}: {
  name: string;
  label: string;
  id: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  autoComplete?: string;
}) {
  return (
    <div className="space-y-2 py-8">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        <button
          type="button"
          onClick={() => onChange(generatePassword())}
          className="flex cursor-pointer items-center gap-1 text-xs font-bold text-violet-600 transition-colors hover:text-violet-800"
        >
          <Sparkles className="size-3.5" />
          تولید رمز قوی
        </button>
      </div>
      <div className="flex gap-2">
        <Input
          id={id}
          name={name}
          type="text"
          dir="ltr"
          className="text-start font-mono"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          required
          minLength={8}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          title="کپی رمز"
          onClick={() => navigator.clipboard?.writeText(value).catch(() => undefined)}
        >
          <Copy />
        </Button>
      </div>
      <FieldError message={error} />
    </div>
  );
}

// ---------- ایجاد هنرجو ----------

export function CreateStudentDialog() {
  const [open, setOpen] = React.useState(false);
  const [formKey, setFormKey] = React.useState(0);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setFormKey((k) => k + 1);
      }}
    >
      <Button variant="gradient" onClick={() => setOpen(true)}>
        <Sparkles />
        هنرجوی جدید
      </Button>
      <DialogContent>
        <CreateStudentForm  key={formKey}
          onDone={() => setFormKey((k) => k + 1)}
          onClose={() => {
            setOpen(false);
            setFormKey((k) => k + 1);
          }} />
      </DialogContent>
    </Dialog>
  );
}

function CreateStudentForm({
  onDone,
  onClose,
}: {
  onDone: () => void; // «مدرس بعدی»: فرم برای مدرس بعدی ریست شود (رفتار فعلی)
  onClose?: () => void; // «تمام شد»: مودال بسته شود
}) {
  const router = useRouter();
  const [password, setPassword] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [state, formAction, pending] = useActionState<
    ActionState | null,
    FormData
  >(createStudentAction, null);

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  if (state?.success) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{state.success}</DialogTitle>
          <DialogDescription>
            مشخصات ورود را در اختیار هنرجو قرار دهید. این رمز فقط همین یک‌بار
            نمایش داده می‌شود.
          </DialogDescription>
        </DialogHeader>
        <CopyablePassword password={state.generatedPassword ?? ""} />
        <DialogFooter>
          <Button variant="outline" onClick={onDone}>
            هنرجوی بعدی
          </Button>
          <Button variant="gradient" onClick={onClose ?? onDone}>
            تمام شد
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form action={formAction} className="space-y-5">
      <DialogHeader>
        <DialogTitle>ایجاد حساب هنرجو</DialogTitle>
        <DialogDescription>
          نام کاربری و رمز عبور را تعیین کنید و در اختیار هنرجو بگذارید.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="new-fullName">نام و نام خانوادگی</Label>
        <Input
          id="new-fullName"
          name="fullName"
          placeholder="مثلاً: علی حسینی"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          required
        />
      </div>

      <UsernameField
        id="new-username"
        value={username}
        onChange={setUsername}
        fullName={fullName}
        role="STUDENT"
      />

      <PasswordField
        id="new-password"
        name="password"
        label="رمز عبور اولیه (حداقل ۸ کاراکتر)"
        value={password}
        onChange={setPassword}
        error={state?.error}
      />

      <NationalIdField id="new-nationalId" />

      <PhoneField id="new-phone" />

      <ParentPhoneField id="new-parentPhone" />

      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
        <Checkbox name="isActive" value="on" defaultChecked />
        <span className="text-sm font-semibold text-slate-700">
          حساب از همان ابتدا فعال باشد
        </span>
      </label>

      {state?.error ? <FieldError message={state.error} /> : null}

      <DialogFooter>
        <Button type="submit" variant="gradient" loading={pending}>
          ایجاد هنرجو
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---------- ویرایش هنرجو ----------

export function EditStudentDialog({
  student,
  trigger,
}: {
  student: StudentRow;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    updateStudentAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) {
      setOpen(false);
      router.refresh();
    }
  }, [state, router]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form action={formAction} className="space-y-5 top-0">
          <input type="hidden" name="id" value={student.id} />
          <DialogHeader>
            <DialogTitle>ویرایش هنرجو</DialogTitle>
            <DialogDescription>{student.fullName}</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor={`edit-name-${student.id}`}>نام و نام خانوادگی</Label>
            <Input
              id={`edit-name-${student.id}`}
              name="fullName"
              defaultValue={student.fullName}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor={`edit-username-${student.id}`}>نام کاربری</Label>
            <Input
              id={`edit-username-${student.id}`}
              name="username"
              dir="ltr"
              className="text-start"
              defaultValue={student.username}
              required
            />
          </div>

          <NationalIdField
            id={`edit-nationalId-${student.id}`}
            defaultValue={student.nationalId}
          />

          <PhoneField id={`edit-phone-${student.id}`} defaultValue={student.phone} />

          <ParentPhoneField
            id={`edit-parentPhone-${student.id}`}
            defaultValue={student.parentPhone}
          />

          <label className="flex cursor-pointer mb-10 items-center gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
            <Checkbox name="isActive" value="on" defaultChecked={student.isActive} />
            <span className="text-sm font-semibold text-slate-700">حساب فعال باشد</span>
          </label>

          {state?.error ? <FieldError message={state.error} /> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" loading={pending}>
              ذخیره تغییرات
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- مشاهده جزئیات هنرجو (فقط ادمین) ----------

function DetailItem({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="rounded-lg border border-border bg-slate-50/60 px-3 py-2.5">
      <dt className="text-[11px] font-semibold text-slate-400">{label}</dt>
      <dd
        className={cn(
          "mt-1 break-words text-sm font-semibold text-slate-800",
          mono && "font-mono"
        )}
        dir={mono ? "ltr" : undefined}
      >
        {value}
      </dd>
    </div>
  );
}

export function StudentDetailsDialog({
  student,
  trigger,
}: {
  student: StudentRow;
  trigger: React.ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>جزئیات هنرجو</DialogTitle>
          <DialogDescription>
            اطلاعات هویتی و تماس — نمایش انحصاری برای مدیر سامانه
          </DialogDescription>
        </DialogHeader>

        <div className="flex mt-8 items-center gap-3 rounded-xl bg-surface-inset px-3 py-2.5">
          <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-gradient text-base font-bold text-white">
            {avatarSrc(student.id, student.avatarKey) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSrc(student.id, student.avatarKey) as string}
                alt={`تصویر پروفایل ${student.fullName}`}
                className="size-full object-cover"
                width={48}
                height={48}
              />
            ) : (
              student.fullName.trim().charAt(0) || "؟"
            )}
          </span>
          <span className="text-xs font-medium text-slate-500">
            تصویر پروفایل هنرجو — مدیریت آن در اختیار خود هنرجو است.
          </span>
        </div>

        <dl className="grid gap-3 sm:grid-cols-2 py-5">
          <DetailItem label="نام و نام خانوادگی" value={student.fullName} />
          <DetailItem label="نام کاربری" value={student.username} mono />
          <DetailItem label="کد ملی" value={student.nationalId ?? "ثبت نشده"} mono />
          <DetailItem label="شماره تماس هنرجو" value={student.phone ?? "ثبت نشده"} mono />
          <DetailItem
            label="شماره تماس والدین"
            value={student.parentPhone ?? "ثبت نشده"}
            mono
          />
          <DetailItem label="تاریخ عضویت" value={formatJalaliDate(student.createdAt)} />
          <DetailItem label="وضعیت حساب" value={student.isActive ? "فعال" : "غیرفعال"} />
          <DetailItem label="تعداد دوره‌ها" value={faNumber(student.courses.length)} />
          {!student.isActive ? (
            <>
              <DetailItem
                label="علت غیرفعال‌سازی"
                value={student.deactivationReason ?? "ثبت نشده (پیام عمومی)"}
              />
              <DetailItem
                label="مبلغ بدهی"
                value={
                  student.deactivationAmount !== null
                    ? formatToman(student.deactivationAmount)
                    : "ثبت نشده"
                }
              />
              <DetailItem
                label="لینک پرداخت"
                value={
                  student.deactivationPayUrl ? (
                    <span dir="ltr" className="block break-all font-mono text-xs">
                      {student.deactivationPayUrl}
                    </span>
                  ) : (
                    "ثبت نشده"
                  )
                }
              />
              <DetailItem
                label="زمان غیرفعال‌سازی"
                value={
                  student.deactivatedAt ? formatJalaliDate(student.deactivatedAt) : "ثبت نشده"
                }
              />
            </>
          ) : null}
        </dl>

        <div className="space-y-2 pb-10">
          <p className="text-xs font-bold text-slate-500">دوره‌های اختصاص‌یافته</p>
          {student.courses.length === 0 ? (
            <p className="text-sm text-slate-400">بدون دوره</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {student.courses.map((course) => (
                <span
                  key={course.id}
                  className="rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700"
                >
                  {course.title}
                </span>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">بستن</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- تغییر رمز عبور ----------

export function ResetPasswordDialog({
  student,
  trigger,
}: {
  student: StudentRow;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [password, setPassword] = React.useState("");
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    resetStudentPasswordAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setPassword(""); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        {state?.success ? (
          <>
            <DialogHeader>
              <DialogTitle>{state.success}</DialogTitle>
              <DialogDescription>
                رمز جدید در ادامه آمده است؛ در اختیار هنرجو قرار دهید. نشست‌های قبلی
                هنرجو باطل شده‌اند.
              </DialogDescription>
            </DialogHeader>
            <CopyablePassword password={state.generatedPassword ?? ""} />
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                تمام شد
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form action={formAction} className="space-y-5">
            <input type="hidden" name="id" value={student.id} />
            <DialogHeader>
              <DialogTitle>تغییر رمز عبور</DialogTitle>
              <DialogDescription>
                {student.fullName} — با ثبت رمز جدید، همه دستگاه‌های واردشده خارج می‌شوند.
              </DialogDescription>
            </DialogHeader>

            <PasswordField
              id={`reset-password-${student.id}`}
              name="password"
              label="رمز عبور جدید (حداقل ۸ کاراکتر)"
              value={password}
              onChange={setPassword}
              error={state?.error}
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" loading={pending}>
                <KeyRound />
                ثبت رمز جدید
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------- انتقال گروه ----------

export function TransferGroupDialog({
  student,
  courses,
  trigger,
}: {
  student: StudentRow;
  courses: CourseOption[];
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    transferStudentGroupAction,
    null
  );
  const enrolled = student.courses.filter((course) => course.groupId != null);
  const [courseId, setCourseId] = React.useState<number>(enrolled[0]?.id ?? 0);
  const current = student.courses.find((course) => course.id === courseId);
  const groups = courses.find((course) => course.id === courseId)?.groups ?? [];

  React.useEffect(() => {
    if (state?.success) {
      setOpen(false);
      router.refresh();
    }
  }, [state, router]);

  if (enrolled.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form action={formAction} className="space-y-5">
          <input type="hidden" name="studentId" value={student.id} />
          <DialogHeader>
            <DialogTitle>انتقال گروه</DialogTitle>
            <DialogDescription>
              {student.fullName} — سوابق گروه قبلی (حضور، نمره و کارنامه) حفظ می‌شود.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor={`transfer-course-${student.id}`}>دوره</Label>
            <select
              id={`transfer-course-${student.id}`}
              name="courseId"
              value={courseId}
              onChange={(event) => setCourseId(Number(event.target.value))}
              className="min-h-10 w-full rounded-lg border border-border bg-card px-3 text-sm font-semibold text-slate-700"
            >
              {enrolled.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title} - {course.groupCode ?? "بدون گروه"}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor={`transfer-group-${student.id}`}>گروه مقصد</Label>
            <select
              id={`transfer-group-${student.id}`}
              name="groupId"
              defaultValue={groups.find((group) => group.id !== current?.groupId)?.id ?? ""}
              className="min-h-10 w-full rounded-lg border border-border bg-card px-3 text-sm font-semibold text-slate-700"
            >
              <option value="">انتخاب گروه</option>
              {groups
                .filter((group) => group.id !== current?.groupId)
                .map((group) => (
                  <option key={group.id} value={group.id} disabled={!group.isActive}>
                    {group.code}
                    {group.isActive ? "" : " (غیرفعال)"}
                  </option>
                ))}
            </select>
            <p className="text-[11px] text-slate-400">گروه فعلی: {current?.groupCode ?? "بدون گروه"}</p>
          </div>

          {state?.error ? <FieldError message={state.error} /> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" loading={pending}>
              ثبت انتقال
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- تخصیص دوره‌ها ----------

export function StudentCoursesDialog({
  student,
  courses,
  trigger,
}: {
  student: StudentRow;
  courses: CourseOption[];
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    setStudentCoursesAction,
    null
  );

  const enrolledIds = new Set(student.courses.map((c) => c.id));
  const groupByCourse = new Map(
    student.courses.map((course) => [course.id, course.groupId ?? null])
  );

  React.useEffect(() => {
    if (state?.success) {
      setOpen(false);
      router.refresh();
    }
  }, [state, router]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form action={formAction} className="space-y-5">
          <input type="hidden" name="id" value={student.id} />
          <DialogHeader>
            <DialogTitle>دوره‌های هنرجو</DialogTitle>
            <DialogDescription>
              دوره‌هایی که باید برای «{student.fullName}» قابل مشاهده باشند را انتخاب کنید.
            </DialogDescription>
          </DialogHeader>

          {courses.length === 0 ? (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-700">
              هنوز دوره‌ای در سامانه ساخته نشده است.
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pe-1 py-10">
              {courses.map((course) => (
                <div
                  key={course.id}
                  className="space-y-2 rounded-lg border border-border px-4 py-3"
                >
                  <label className="flex cursor-pointer items-center gap-3">
                    <Checkbox
                      name="courseIds"
                      value={course.id}
                      defaultChecked={enrolledIds.has(course.id)}
                    />
                    <span
                      className={cn(
                        "text-sm font-semibold",
                        course.isActive ? "text-slate-700" : "text-slate-400"
                      )}
                    >
                      {course.title}
                    </span>
                    {!course.isActive ? (
                      <span className="ms-auto text-[11px] font-bold text-amber-600">
                        دوره غیرفعال
                      </span>
                    ) : null}
                  </label>
                  {course.groups.length > 0 ? (
                    <label className="flex items-center gap-2 ps-7">
                      <span className="text-[11px] font-semibold text-slate-500">گروه:</span>
                      <select
                        name={`group-${course.id}`}
                        defaultValue={groupByCourse.get(course.id) ?? course.groups[0]?.id ?? ""}
                        className="min-h-9 flex-1 rounded-lg border border-border bg-card px-2 text-xs font-semibold text-slate-700"
                      >
                        <option value="">بدون گروه</option>
                        {course.groups.map((group) => (
                          <option key={group.id} value={group.id}>
                            {group.code}
                            {group.isActive ? "" : " (غیرفعال)"}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p className="ps-7 text-[11px] font-semibold text-amber-600">
                      این دوره هنوز گروه ندارد؛ ابتدا گروه بسازید.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {state?.error ? <FieldError message={state.error} /> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" loading={pending}>
              ذخیره دوره‌ها
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
