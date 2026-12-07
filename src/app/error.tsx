"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // خطا فقط در کنسول سرور/کلاینت ثبت می‌شود؛ جزئیات فنی به کاربر نشان داده نمی‌شود
    console.error("[inova]", error.message);
  }, [error]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
      <div className="flex size-16 items-center justify-center rounded-2xl bg-red-100 text-red-600">
        <AlertTriangle className="size-8" />
      </div>
      <h1 className="text-2xl font-extrabold text-slate-900">خطایی رخ داد</h1>
      <p className="max-w-sm text-sm leading-relaxed text-slate-500">
        مشکلی در پردازش درخواست شما پیش آمد. لطفاً دوباره تلاش کنید؛ اگر مشکل ادامه
        داشت با مدیریت مرکز تماس بگیرید.
      </p>
      <Button variant="gradient" onClick={reset}>
        تلاش مجدد
      </Button>
    </main>
  );
}
