"use client";

import * as React from "react";
import { RefreshCw, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/inputs";
import { generateUsernameAction } from "@/actions/username";

/**
 * آپدیت ۱۰ — فیلد نام کاربری با دکمه «تولید نام کاربری هوشمند»
 *
 * - پیشنهاد از سرور و با بررسی یکتایی واقعی دیتابیس گرفته می‌شود
 * - فیلد قابل ویرایش است و تولید هرگز حساب را ذخیره نمی‌کند
 * - دکمه دوباره، پیشنهاد تازه می‌سازد
 */
export function UsernameField({
  id,
  value,
  onChange,
  fullName,
  role,
  error,
  required = true,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  fullName: string;
  role: "STUDENT" | "TEACHER";
  error?: string | null;
  required?: boolean;
}) {
  const [pending, startTransition] = React.useTransition();
  const [generateError, setGenerateError] = React.useState<string | null>(null);

  function handleGenerate() {
    startTransition(async () => {
      const result = await generateUsernameAction({ fullName, role });
      if (result.error) {
        setGenerateError(result.error);
        return;
      }
      setGenerateError(null);
      onChange(result.username ?? "");
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id}>نام کاربری</Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={pending}
          onClick={handleGenerate}
          className="gap-1.5 border-primary/30 bg-accent/60 text-accent-foreground hover:border-primary/60"
          title="ساخت پیشنهاد خوانا و یکتا بر اساس نام"
        >
          {pending ? null : value ? <RefreshCw /> : <Wand2 />}
          {pending ? "در حال تولید…" : value ? "تولید مجدد" : "تولید نام کاربری هوشمند"}
        </Button>
      </div>

      <Input
        id={id}
        name="username"
        dir="ltr"
        className="text-start font-mono"
        placeholder={role === "TEACHER" ? "sara.teacher482" : "ali.student482"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        pattern="[a-zA-Z0-9._\-]{3,50}"
        autoComplete="off"
      />
      <p className="text-xs leading-relaxed text-slate-400">
        پیشنهاد هوشمند از نام شما ساخته می‌شود، اما قابل ویرایش است. نام کاربری باید در کل
        سامانه یکتا باشد: فقط حروف لاتین، عدد، نقطه، خط تیره و زیرخط.
      </p>
      <FieldError message={generateError ?? error} />
    </div>
  );
}
