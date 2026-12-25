"use client";

import { useActionState, useState } from "react";
import { Keyboard, LogIn, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/inputs";
import { loginAction, type LoginState } from "@/actions/auth";

/**
 * حروف و ارقام فارسی و عربی (Script=Arabic) در بازه‌های یونیکد:
 * پایه عربی، مکمل عربی، توسعه‌یافته عربی-A و فرم‌های نمایشی عربی.
 * ارقام فارسی (U+06F0–U+06F9) و ارقام عربی (U+0660–U+0669) هم شامل می‌شوند.
 */
const PERSIAN_ARABIC_CHARACTER =
  /[\u0620-\u064A\u0660-\u0669\u066E-\u06D3\u06D5\u06E5-\u06E6\u06EE-\u06EF\u06F0-\u06F9\u06FA-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function hasPersianArabicCharacters(value: string): boolean {
  return PERSIAN_ARABIC_CHARACTER.test(value);
}

export function LoginForm() {
  const [state, formAction, pending] = useActionState<LoginState | null, FormData>(
    loginAction,
    null
  );
  const [username, setUsername] = useState("");
  const showKeyboardHint = hasPersianArabicCharacters(username);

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
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          aria-describedby={showKeyboardHint ? "username-keyboard-hint" : undefined}
          required
          autoFocus
        />
        {showKeyboardHint ? (
          <p
            id="username-keyboard-hint"
            role="status"
            aria-live="polite"
            className="flex items-start gap-1.5 rounded-xl border border-warning/25 bg-warning/10 px-3 py-2 text-xs font-medium leading-relaxed text-warning"
          >
            <Keyboard className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>کیبورد شما فارسی است؛ لطفاً زبان کیبورد را به انگلیسی تغییر دهید.</span>
          </p>
        ) : null}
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
