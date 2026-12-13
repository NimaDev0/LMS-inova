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
import { Input, Label, Checkbox, FieldError } from "@/components/ui/inputs";
import type { ActionState } from "@/actions/students";
import {
  createTeacherAction,
  updateTeacherAction,
  resetTeacherPasswordAction,
  setTeacherCoursesAction,
} from "@/actions/teachers";
import { generatePassword, faNumber, formatJalaliDate, cn } from "@/lib/utils";
import { avatarSrc } from "@/lib/avatar-url";
import { UsernameField } from "@/components/admin/username-field";

export interface TeacherRow {
  id: number;
  fullName: string;
  username: string;
  isActive: boolean;
  nationalId: string | null; // فقط در پنل ادمین
  avatarKey: string | null;
  createdAt: string;
  courses: {
    id: number;
    title: string;
    isActive: boolean;
    groupId?: number | null;
    groupCode?: string | null;
  }[];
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

/** فیلد کد ملی — فقط ادمین؛ ذخیره به‌صورت String برای حفظ صفر ابتدایی */
function NationalIdField({
  id,
  defaultValue,
}: {
  id: string;
  defaultValue?: string | null;
}) {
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
        ۱۰ رقم؛ اعتبار آن با الگوریتم رسمی کد ملی بررسی می‌شود. فقط مدیریت
        سامانه آن را می‌بیند.
      </p>
    </div>
  );
}

// ---------- فیلد رمز با تولید خودکار ----------

function PasswordField({
  name,
  label,
  id,
  value,
  onChange,
  error,
}: {
  name: string;
  label: string;
  id: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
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
          required
          minLength={8}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          title="کپی رمز"
          onClick={() =>
            navigator.clipboard?.writeText(value).catch(() => undefined)
          }
        >
          <Copy />
        </Button>
      </div>
      <FieldError message={error} />
    </div>
  );
}

// ---------- ایجاد مدرس ----------

export function CreateTeacherDialog() {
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
        مدرس جدید
      </Button>
      <DialogContent>
        <CreateTeacherForm
          key={formKey}
          onDone={() => setFormKey((k) => k + 1)}
          onClose={() => {
            setOpen(false);
            setFormKey((k) => k + 1);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function CreateTeacherForm({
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
  >(createTeacherAction, null);

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  if (state?.success) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{state.success}</DialogTitle>
          <DialogDescription>
            مشخصات ورود را در اختیار مدرس قرار دهید. این رمز فقط همین یک‌بار
            نمایش داده می‌شود.
          </DialogDescription>
        </DialogHeader>
        <CopyablePassword password={state.generatedPassword ?? ""} />
        <DialogFooter>
          <Button variant="outline" onClick={onDone}>
            مدرس بعدی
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
        <DialogTitle>ایجاد حساب مدرس</DialogTitle>
        <DialogDescription>
          نام کاربری و رمز عبور را تعیین کنید و در اختیار مدرس بگذارید.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="teacher-fullName">نام و نام خانوادگی</Label>
        <Input
          id="teacher-fullName"
          name="fullName"
          placeholder="مثلاً: دکتر سارا رضایی"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          required
        />
      </div>

      <UsernameField
        id="teacher-username"
        value={username}
        onChange={setUsername}
        fullName={fullName}
        role="TEACHER"
      />

      <NationalIdField id="teacher-nationalId" />

      <PasswordField
        id="teacher-password"
        name="password"
        label="رمز عبور اولیه (حداقل ۸ کاراکتر)"
        value={password}
        onChange={setPassword}
        error={state?.error}
      />

      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3 mb-8">
        <Checkbox name="isActive" value="on" defaultChecked />
        <span className="text-sm font-semibold text-slate-700">
          حساب از همان ابتدا فعال باشد
        </span>
      </label>

      {state?.error ? <FieldError message={state.error} /> : null}

      <DialogFooter>
        <Button type="submit" variant="gradient" loading={pending}>
          ایجاد مدرس
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---------- ویرایش مدرس ----------

export function EditTeacherDialog({
  teacher,
  trigger,
}: {
  teacher: TeacherRow;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [state, formAction, pending] = useActionState<
    ActionState | null,
    FormData
  >(updateTeacherAction, null);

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
          <input type="hidden" name="id" value={teacher.id} />
          <DialogHeader>
            <DialogTitle>ویرایش مدرس</DialogTitle>
            <DialogDescription>{teacher.fullName}</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor={`t-name-${teacher.id}`}>نام و نام خانوادگی</Label>
            <Input
              id={`t-name-${teacher.id}`}
              name="fullName"
              defaultValue={teacher.fullName}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor={`t-username-${teacher.id}`}>نام کاربری</Label>
            <Input
              id={`t-username-${teacher.id}`}
              name="username"
              dir="ltr"
              className="text-start"
              defaultValue={teacher.username}
              required
            />
          </div>

          <NationalIdField
            id={`t-nationalId-${teacher.id}`}
            defaultValue={teacher.nationalId}
          />

          <label className="flex mb-8 cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
            <Checkbox
              name="isActive"
              value="on"
              defaultChecked={teacher.isActive}
            />
            <span className="text-sm font-semibold text-slate-700">
              حساب فعال باشد
            </span>
          </label>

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

// ---------- مشاهده جزئیات مدرس (فقط ادمین) ----------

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
          mono && "font-mono",
        )}
        dir={mono ? "ltr" : undefined}
      >
        {value}
      </dd>
    </div>
  );
}

export function TeacherDetailsDialog({
  teacher,
  trigger,
}: {
  teacher: TeacherRow;
  trigger: React.ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>جزئیات مدرس</DialogTitle>
          <DialogDescription>
            اطلاعات هویتی — نمایش انحصاری برای مدیر سامانه
          </DialogDescription>
        </DialogHeader>

        <div className="flex mt-8 mb-4 items-center gap-3 rounded-xl bg-surface-inset px-3 py-2.5">
          <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-base font-bold text-blue-700">
            {avatarSrc(teacher.id, teacher.avatarKey) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSrc(teacher.id, teacher.avatarKey) as string}
                alt={`تصویر پروفایل ${teacher.fullName}`}
                className="size-full object-cover"
                width={48}
                height={48}
              />
            ) : (
              teacher.fullName.trim().charAt(0) || "؟"
            )}
          </span>
          <span className="text-xs font-medium text-slate-500">
            تصویر پروفایل مدرس — مدیریت آن در اختیار خود مدرس است.
          </span>
        </div>

        <dl className="grid gap-3 sm:grid-cols-2">
          <DetailItem label="نام و نام خانوادگی" value={teacher.fullName} />
          <DetailItem label="نام کاربری" value={teacher.username} mono />
          <DetailItem
            label="کد ملی"
            value={teacher.nationalId ?? "ثبت نشده"}
            mono
          />
          <DetailItem
            label="تاریخ عضویت"
            value={formatJalaliDate(teacher.createdAt)}
          />
          <DetailItem
            label="وضعیت حساب"
            value={teacher.isActive ? "فعال" : "غیرفعال"}
          />
          <DetailItem
            label="تعداد گروه‌ها"
            value={faNumber(teacher.courses.length)}
          />
        </dl>

        <div className="space-y-2 pt-6 pb-10">
          <p className="text-xs font-bold text-slate-500">
            دوره‌ها و گروه‌های تخصیص‌یافته
          </p>
          {teacher.courses.length === 0 ? (
            <p className="text-sm text-slate-400">بدون دوره</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {teacher.courses.map((course) => (
                <span
                  key={`${course.id}:${course.groupId ?? "none"}`}
                  className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700"
                >
                  {course.groupCode ? `${course.title} - ${course.groupCode}` : course.title}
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

// ---------- تغییر رمز مدرس ----------

export function ResetTeacherPasswordDialog({
  teacher,
  trigger,
}: {
  teacher: TeacherRow;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [password, setPassword] = React.useState("");
  const [state, formAction, pending] = useActionState<
    ActionState | null,
    FormData
  >(resetTeacherPasswordAction, null);

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setPassword("");
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        {state?.success ? (
          <>
            <DialogHeader>
              <DialogTitle>{state.success}</DialogTitle>
              <DialogDescription>
                رمز جدید در ادامه آمده است؛ در اختیار مدرس قرار دهید. نشست‌های
                قبلی او باطل شده‌اند.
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
            <input type="hidden" name="id" value={teacher.id} />
            <DialogHeader>
              <DialogTitle>تغییر رمز عبور مدرس</DialogTitle>
              <DialogDescription>
                {teacher.fullName} — با ثبت رمز جدید، همه دستگاه‌های واردشده او
                خارج می‌شوند.
              </DialogDescription>
            </DialogHeader>

            <PasswordField
              id={`t-reset-password-${teacher.id}`}
              name="password"
              label="رمز عبور جدید (حداقل ۸ کاراکتر)"
              value={password}
              onChange={setPassword}
              error={state?.error}
            />

            <DialogFooter>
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

// ---------- تخصیص دوره‌ها به مدرس ----------

export function TeacherCoursesDialog({
  teacher,
  courses,
  trigger,
}: {
  teacher: TeacherRow;
  courses: {
    id: number;
    title: string;
    isActive: boolean;
    groups: { id: number; code: string; isActive: boolean }[];
  }[];
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [state, formAction, pending] = useActionState<
    ActionState | null,
    FormData
  >(setTeacherCoursesAction, null);

  // کلید تخصیص «دوره:گروه» است؛ یک مدرس می‌تواند چند گروه از یک دوره داشته باشد
  const assignedKeys = new Set(
    teacher.courses
      .filter((c) => c.groupId)
      .map((c) => `${c.id}:${c.groupId}`)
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
          <input type="hidden" name="id" value={teacher.id} />
          <DialogHeader>
            <DialogTitle>دوره‌ها و گروه‌های مدرس</DialogTitle>
            <DialogDescription>
              گروه‌هایی که «{teacher.fullName}» باید ببیند و مدیریت‌شان را بر
              عهده بگیرد را انتخاب کنید. دسترسی فقط به همان گروه است.
            </DialogDescription>
          </DialogHeader>

          {courses.length === 0 ? (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-700">
              هنوز دوره‌ای در سامانه ساخته نشده است.
            </p>
          ) : (
            <div className="max-h-72 space-y-3 overflow-y-auto pe-1 py-8">
              {courses.map((course) => (
                <div key={course.id} className="space-y-1.5 rounded-lg border border-border p-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "text-sm font-bold",
                        course.isActive ? "text-slate-700" : "text-slate-400",
                      )}
                    >
                      {course.title}
                    </span>
                    {!course.isActive ? (
                      <span className="text-[11px] font-bold text-amber-600">
                        دوره غیرفعال
                      </span>
                    ) : null}
                  </div>
                  {course.groups.length === 0 ? (
                    <p className="px-1 text-[11px] font-medium text-amber-700">
                      این دوره گروه ندارد؛ ابتدا در صفحه دوره گروه بسازید.
                    </p>
                  ) : (
                    course.groups.map((group) => (
                      <label
                        key={group.id}
                        className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 transition-colors hover:bg-slate-50"
                      >
                        <Checkbox
                          name="assignments"
                          value={`${course.id}:${group.id}`}
                          defaultChecked={assignedKeys.has(`${course.id}:${group.id}`)}
                        />
                        <span className="text-xs font-semibold text-slate-700">
                          {course.title} - {group.code}
                        </span>
                        {!group.isActive ? (
                          <span className="ms-auto text-[10px] font-bold text-amber-600">
                            غیرفعال
                          </span>
                        ) : null}
                      </label>
                    ))
                  )}
                </div>
              ))}
            </div>
          )}

          {state?.error ? <FieldError message={state.error} /> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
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
