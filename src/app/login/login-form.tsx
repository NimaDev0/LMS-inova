"use client";

import { useActionState, useRef, useState } from "react";
import { Eye, EyeOff, Keyboard, LogIn, ShieldCheck } from "lucide-react";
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
  const [showPassword, setShowPassword] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const showKeyboardHint = hasPersianArabicCharacters(username);

  return (
    <form action={formAction} className="mt-6 space-y-5 md:mt-8" noValidate>
      <div className="space-y-2">
        <Label htmlFor="username">نام کاربری</Label>
        <Input
          id="username"
          name="username"
          autoComplete="username"
          dir="ltr"
          className="text-start"
          placeholder="ali.hosseini : مثلا"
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
            className="ui-feedback flex items-start gap-2 text-xs text-warning"
          >
            <Keyboard className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>کیبورد شما فارسی است؛ لطفاً زبان کیبورد را به انگلیسی تغییر دهید.</span>
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">رمز عبور</Label>
        <div className="relative">
          <Input
            ref={passwordInputRef}
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            dir="ltr"
            className="pr-10 text-start"
            placeholder="••••••••"
            required
          />
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setShowPassword((value) => !value);
              passwordInputRef.current?.focus();
            }}
            aria-label={showPassword ? "مخفی کردن رمز عبور" : "نمایش رمز عبور"}
            aria-pressed={showPassword}
            aria-controls="password"
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            {showPassword ? (
              <EyeOff className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <Eye className="size-4 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {state?.error ? <FieldError message={state.error} /> : null}

      <Button type="submit" variant="gradient" size="lg" className="w-full" loading={pending}>
        {pending ? "در حال بررسی…" : "ورود"}
        {!pending ? <LogIn /> : null}
      </Button>

      <p className="access-note">
        <ShieldCheck className="size-4 shrink-0" />
        ثبت‌نام عمومی وجود ندارد؛ حساب‌ها فقط از طرف مدیریت ساخته می‌شوند.
      </p>
    </form>
  );
}
