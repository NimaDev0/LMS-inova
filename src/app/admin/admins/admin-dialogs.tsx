"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { Copy, Check, Eye, EyeOff, Sparkles, UserPlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Checkbox, FieldError } from "@/components/ui/inputs";
import {
  createAdminAction,
  updateAdminAction,
  type AdminActionState,
} from "@/actions/admins";
import type { AdminManagerRow } from "@/lib/admin-managers";
import { generatePassword } from "@/lib/utils";

// ---------- فیلد رمز عبور با نمایش/مخفی‌سازی و تولید رمز قوی ----------

function PasswordField({
  id,
  name,
  label,
  value,
  onChange,
  error,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
}) {
  const [show, setShow] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* کلیپ‌بورد در دسترس نیست */
    }
  }

  return (
    <div className="space-y-2 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <button
          type="button"
          onClick={() => onChange(generatePassword())}
          className="ui-button min-h-control-sm bg-accent px-2.5 text-xs text-primary hover:underline"
        >
          <Sparkles className="size-3.5" />
          تولید رمز قوی
        </button>
      </div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input
            id={id}
            name={name}
            type={show ? "text" : "password"}
            dir="ltr"
            className="pe-10 text-start font-mono"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={200}
            aria-describedby={`${id}-hint`}
          />
          <button
            type="button"
            onClick={() => setShow((current) => !current)}
            aria-label={show ? "مخفی کردن رمز عبور" : "نمایش رمز عبور"}
            aria-pressed={show}
            aria-controls={id}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            {show ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
          </button>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          title="کپی رمز"
          aria-label="کپی رمز عبور"
          disabled={!value}
          onClick={copy}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
      <p id={`${id}-hint`} className="text-[11px] text-muted-foreground">
        حداقل ۸ کاراکتر. رمز با الگوریتم امن Argon2id هش می‌شود و در لاگ‌ها ذخیره نمی‌شود.
      </p>
      <FieldError message={error} />
    </div>
  );
}

// ---------- ایجاد ادمین جدید ----------

export function CreateAdminDialog() {
  const [open, setOpen] = React.useState(false);
  const [formKey, setFormKey] = React.useState(0);

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setFormKey((key) => key + 1);
      }}
    >
      <Button variant="gradient" onClick={() => setOpen(true)}>
        <UserPlus />
        ادمین جدید
      </Button>
      <DialogContent>
        <CreateAdminForm
          key={formKey}
          onReset={() => setFormKey((key) => key + 1)}
          onClose={() => {
            setOpen(false);
            setFormKey((key) => key + 1);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function CreateAdminForm({
  onReset,
  onClose,
}: {
  onReset: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [fullName, setFullName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [state, formAction, pending] = useActionState<AdminActionState | null, FormData>(
    createAdminAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state?.success, router]);

  if (state?.success) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>ادمین جدید ساخته شد</DialogTitle>
          <DialogDescription>{state.success}</DialogDescription>
        </DialogHeader>
        <p className="ui-feedback rounded-lg bg-success/10 px-3 py-2 text-sm font-medium text-success" role="status">
          نقش این حساب در سامانه «مدیر سامانه» ثبت شد و می‌تواند با نام کاربری و رمز عبور وارد شود.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onReset}>
            ادمین بعدی
          </Button>
          <Button variant="gradient" onClick={onClose}>
            تمام شد
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <DialogHeader>
        <DialogTitle>ایجاد حساب ادمین</DialogTitle>
        <DialogDescription>
          نام، نام کاربری و رمز عبور را تعیین کنید. نقش حساب همیشه «مدیر سامانه» است.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="admin-fullName">نام و نام خانوادگی</Label>
        <Input
          id="admin-fullName"
          name="fullName"
          placeholder="مثلاً: مریم احمدی"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          autoComplete="off"
          required
          minLength={2}
          maxLength={100}
        />
        <FieldError message={state?.fieldErrors?.fullName} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="admin-username">نام کاربری</Label>
        <Input
          id="admin-username"
          name="username"
          dir="ltr"
          className="text-start font-mono"
          placeholder="maryam.admin"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="off"
          required
          minLength={3}
          maxLength={50}
          pattern="[a-zA-Z0-9._\-]+"
          title="فقط حروف لاتین، عدد، نقطه، خط تیره و زیرخط"
        />
        <p className="text-[11px] text-muted-foreground">
          فقط حروف لاتین، عدد، نقطه، خط تیره و زیرخط؛ حداقل ۳ کاراکتر.
        </p>
        <FieldError message={state?.fieldErrors?.username} />
      </div>

      <PasswordField
        id="admin-password"
        name="password"
        label="رمز عبور (حداقل ۸ کاراکتر)"
        value={password}
        onChange={setPassword}
        error={state?.fieldErrors?.password}
      />

      <label className="admin-account-toggle">
        <Checkbox name="isActive" value="on" defaultChecked />
        <span className="text-sm font-semibold text-foreground">حساب از همان ابتدا فعال باشد</span>
      </label>

      {state?.error ? <FieldError message={state.error} /> : null}

      <DialogFooter>
        <Button type="submit" variant="gradient" loading={pending}>
          ایجاد ادمین
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---------- ویرایش ادمین ----------

export function EditAdminDialog({
  admin,
  currentAdminId,
  trigger,
}: {
  admin: AdminManagerRow;
  currentAdminId: number;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [formKey, setFormKey] = React.useState(0);
  const isSelf = admin.id === currentAdminId;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setFormKey((key) => key + 1);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <EditAdminForm
          key={formKey}
          admin={admin}
          isSelf={isSelf}
          onClose={() => {
            setOpen(false);
            setFormKey((key) => key + 1);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function EditAdminForm({
  admin,
  isSelf,
  onClose,
}: {
  admin: AdminManagerRow;
  isSelf: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<AdminActionState | null, FormData>(
    updateAdminAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state?.success, router]);

  if (state?.success) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>تغییرات ذخیره شد</DialogTitle>
          <DialogDescription>{state.success}</DialogDescription>
        </DialogHeader>
        <p className="ui-feedback rounded-lg bg-success/10 px-3 py-2 text-sm font-medium text-success" role="status">
          {state.success}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            بستن
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="id" value={admin.id} />
      <DialogHeader>
        <DialogTitle>ویرایش ادمین</DialogTitle>
        <DialogDescription>{admin.fullName}</DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor={`admin-edit-name-${admin.id}`}>نام و نام خانوادگی</Label>
        <Input
          id={`admin-edit-name-${admin.id}`}
          name="fullName"
          defaultValue={admin.fullName}
          autoComplete="off"
          required
          minLength={2}
          maxLength={100}
        />
        <FieldError message={state?.fieldErrors?.fullName} />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`admin-edit-username-${admin.id}`}>نام کاربری</Label>
        <Input
          id={`admin-edit-username-${admin.id}`}
          name="username"
          dir="ltr"
          className="text-start font-mono"
          defaultValue={admin.username}
          autoComplete="off"
          required
          minLength={3}
          maxLength={50}
          pattern="[a-zA-Z0-9._\-]+"
          title="فقط حروف لاتین، عدد، نقطه، خط تیره و زیرخط"
        />
        <FieldError message={state?.fieldErrors?.username} />
      </div>

      <label className="admin-account-toggle">
        <Checkbox
          name="isActive"
          value="on"
          defaultChecked={admin.isActive}
          disabled={isSelf}
        />
        <span className="text-sm font-semibold text-foreground">
          حساب فعال باشد
          {isSelf ? (
            <span className="block text-[11px] font-normal text-muted-foreground">
              حساب خودتان را نمی‌توانید غیرفعال کنید.
            </span>
          ) : null}
        </span>
      </label>
      {isSelf ? <input type="hidden" name="isActive" value="on" /> : null}

      {state?.error ? <FieldError message={state.error} /> : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          انصراف
        </Button>
        <Button type="submit" loading={pending}>
          ذخیره تغییرات
        </Button>
      </DialogFooter>
    </form>
  );
}
