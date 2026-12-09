"use client";

import { useActionState } from "react";
import { Save, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/inputs";
import { updateAdminProfileAction, type AdminProfileState } from "@/actions/admin-account";

/** فرم ویرایش نام و نام کاربری مدیر — همان حساب وارد‌شده */
export function AdminProfileForm({
  fullName,
  username,
}: {
  fullName: string;
  username: string;
}) {
  const [state, formAction, pending] = useActionState<AdminProfileState | null, FormData>(
    updateAdminProfileAction,
    null
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="fullName" className="gap-1.5">
          <UserRound className="size-4" aria-hidden="true" />
          نام و نام خانوادگی
        </Label>
        <Input
          id="fullName"
          name="fullName"
          type="text"
          autoComplete="name"
          defaultValue={fullName}
          required
          maxLength={100}
        />
        {state?.fieldErrors?.fullName ? (
          <FieldError message={state.fieldErrors.fullName} />
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="username">نام کاربری (ورود به سامانه)</Label>
        <Input
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          defaultValue={username}
          dir="ltr"
          className="text-start font-mono"
          required
          minLength={3}
          maxLength={50}
        />
        <p className="text-xs text-muted-foreground">
          فقط حروف لاتین، عدد، نقطه، خط تیره و زیرخط مجاز است. با نام کاربری جدید وارد شوید.
        </p>
        {state?.fieldErrors?.username ? (
          <FieldError message={state.fieldErrors.username} />
        ) : null}
      </div>

      {state?.error ? <FieldError message={state.error} /> : null}
      {state?.success ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">
          {state.success}
        </p>
      ) : null}

      <Button type="submit" variant="gradient" loading={pending}>
        <Save />
        ذخیره تغییرات
      </Button>
    </form>
  );
}
