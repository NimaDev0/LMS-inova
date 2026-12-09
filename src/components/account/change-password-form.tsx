"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/inputs";
import { changeOwnPasswordAction, type AccountState } from "@/actions/account";

/** فرم تغییر رمز عبور خودِ کاربر (هر سه نقش) — نیازمند رمز فعلی */
export function ChangePasswordForm() {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<AccountState | null, FormData>(
    changeOwnPasswordAction,
    null
  );

  // با تغییر موفق رمز، همه نشست‌ها باطل می‌شود و کاربر به صفحه ورود می‌رود
  React.useEffect(() => {
    if (state?.success) {
      const t = setTimeout(() => router.push("/login"), 1800);
      return () => clearTimeout(t);
    }
  }, [state, router]);

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="currentPassword">رمز عبور فعلی</Label>
        <Input
          id="currentPassword"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          dir="ltr"
          className="text-start"
          required
        />
        {state?.fieldErrors?.currentPassword ? (
          <FieldError message={state.fieldErrors.currentPassword} />
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="newPassword">رمز عبور جدید (حداقل ۸ کاراکتر)</Label>
        <Input
          id="newPassword"
          name="password"
          type="password"
          autoComplete="new-password"
          dir="ltr"
          className="text-start"
          required
          minLength={8}
        />
        {state?.fieldErrors?.password ? <FieldError message={state.fieldErrors.password} /> : null}
      </div>

      {state?.error ? <FieldError message={state.error} /> : null}
      {state?.success ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">
          {state.success}
        </p>
      ) : null}

      <Button type="submit" loading={pending}>
        <KeyRound />
        تغییر رمز عبور
      </Button>
    </form>
  );
}
