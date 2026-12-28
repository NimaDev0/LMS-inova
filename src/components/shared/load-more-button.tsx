"use client";

import { Loader2, PlusCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { faNumber } from "@/lib/utils";

/**
 * آپدیت ۱۹ — دکمه «بارگذاری بیشتر»
 *
 * فقط رکوردهای بعدی را به فهرست فعلی اضافه می‌کند؛ موارد قبلی دوباره خوانده
 * نمی‌شوند و در همان وضعیت (انتخاب‌شده/فیلترشده) باقی می‌مانند.
 */
export function LoadMoreButton({
  loaded,
  total,
  loading,
  onClick,
  error,
  label = "بارگذاری بیشتر",
}: {
  loaded: number;
  total: number;
  loading: boolean;
  onClick: () => void;
  error?: string | null;
  label?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 pt-1">
      <Button type="button" variant="outline" onClick={onClick} disabled={loading} className="gap-1.5">
        {loading ? <Loader2 className="animate-spin" /> : <PlusCircle />}
        {label}
      </Button>
      <p className="text-xs font-medium text-muted-foreground tabular-nums">
        نمایش {faNumber(loaded)} از {faNumber(total)} مورد
      </p>
      {error ? (
        <p className="ui-feedback text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
