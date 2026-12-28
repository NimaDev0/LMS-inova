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
    <main className="access-page">
      <div className="access-status rise">
        <div className="access-symbol text-destructive" aria-hidden="true">
          <AlertTriangle className="size-10" />
        </div>
        <h1 className="text-2xl font-black">خطایی رخ داد</h1>
        <p className="text-sm leading-7 text-muted-foreground">
          مشکلی در پردازش درخواست شما پیش آمد. لطفاً دوباره تلاش کنید؛ اگر مشکل ادامه
          داشت با مدیریت مرکز تماس بگیرید.
        </p>
        <Button variant="gradient" onClick={reset}>
          تلاش مجدد
        </Button>
      </div>
    </main>
  );
}
