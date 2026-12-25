"use client";

import * as React from "react";
import { NativeSelect } from "@/components/ui/inputs";
import {
  faDigits,
  gregorianToJalali,
  jalaliMonthName,
  jalaliToGregorian,
  todayInAcademy,
} from "@/lib/jalali";

const pad = (value: number) => String(value).padStart(2, "0");

/** تبدیل انتخاب شمسی (سال و ماه) به کلید ماه میلادی فیلتر گزارش — مثال: ۲۰۲۶-۱۱ */
export function jalaliMonthToKey(jy: number, jm: number): string {
  const g = jalaliToGregorian(jy, jm, 15);
  return `${g.gy}-${pad(g.gm)}`;
}

/** تبدیل کلید ماه میلادی فیلتر به سال و ماه شمسی برای نمایش انتخابگر */
export function monthKeyToJalali(monthKey: string): { jy: number; jm: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return null;
  const gy = Number(match[1]);
  const gm = Number(match[2]);
  if (gm < 1 || gm > 12) return null;
  const { jy, jm } = gregorianToJalali(gy, gm, 15);
  return { jy, jm };
}

/**
 * انتخابگر «ماه گزارش» به تقویم شمسی.
 * نام ماه‌ها فارسی و سال با ارقام فارسی نمایش داده می‌شود؛ مقدار ارسالی به
 * فیلتر گزارش همان کلید ماه میلادی قبلی (YYYY-MM) است تا منطق فیلتر تغییر نکند.
 */
export function ReportMonthFilter({ defaultValue }: { defaultValue: string }) {
  const initial = React.useMemo(() => monthKeyToJalali(defaultValue), [defaultValue]);
  const today = React.useMemo(() => todayInAcademy().parts, []);
  const [jm, setJm] = React.useState(initial?.jm ?? 0);
  const [jy, setJy] = React.useState(initial?.jy ?? today.jy);

  const years = React.useMemo(() => {
    const list = new Set<number>();
    for (let year = today.jy - 5; year <= today.jy + 1; year += 1) list.add(year);
    list.add(jy);
    return Array.from(list).sort((a, b) => a - b);
  }, [jy, today.jy]);

  const monthValue = jm ? jalaliMonthToKey(jy, jm) : "";

  return (
    <div className="grid min-w-0 gap-1.5">
      <span className="text-[11px] font-semibold text-slate-500">ماه گزارش</span>
      <input type="hidden" name="month" value={monthValue} />
      <div className="grid grid-cols-2 gap-1.5">
        <NativeSelect
          aria-label="ماه گزارش — ماه"
          value={jm}
          onChange={(event) => setJm(Number(event.target.value))}
        >
          <option value={0}>همه ماه‌ها</option>
          {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
            <option key={month} value={month}>
              {jalaliMonthName(month)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="ماه گزارش — سال"
          value={jy}
          disabled={!jm}
          onChange={(event) => setJy(Number(event.target.value))}
        >
          {years.map((year) => (
            <option key={year} value={year}>
              {faDigits(year)}
            </option>
          ))}
        </NativeSelect>
      </div>
    </div>
  );
}
