"use client";

import { useActionState } from "react";
import { LogIn, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/inputs";
import { loginAction, type LoginState } from "@/actions/auth";

export function LoginForm() {
  const [state, formAction, pending] = useActionState<LoginState | null, FormData>(
    loginAction,
    null
  );

  return (
    <form action={formAction} className="mt-8 space-y-5" noValidate>
      <div className="space-y-2">
        <Label htmlFor="username">نام کاربری</Label>
        <Input
          id="username"
          name="username"
          autoComplete="username"
          dir="ltr"
          className="text-start placeholder:text-right"
          placeholder="مثلاً: ali.hosseini"
          required
          autoFocus
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">رمز عبور</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          dir="ltr"
          className="text-start placeholder:text-right"
          placeholder="••••••••"
          required
        />
      </div>

      {state?.error ? <FieldError message={state.error} /> : null}

      <Button type="submit" variant="gradient" size="lg" className="w-full" loading={pending}>
        {pending ? "در حال بررسی…" : "ورود"}
        {!pending ? <LogIn /> : null}
      </Button>

      <p className="flex items-center justify-center gap-1.5 pt-2 text-center text-xs leading-relaxed text-slate-400">
        <ShieldCheck className="size-3.5" />
        ثبت‌نام عمومی وجود ندارد؛ حساب‌ها فقط از طرف مدیریت ساخته می‌شوند.
      </p>
    </form>
  );
}
