"use client";

import * as React from "react";
import { Label, NativeSelect } from "@/components/ui/inputs";
import {
  faDigits,
  jalaliMonthLength,
  jalaliMonthName,
  parseJalaliParts,
  todayInAcademy,
} from "@/lib/jalali";

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * انتخابگر تاریخ شمسی (سال/ماه/روز) برای فرم‌های ادمین.
 * مقدار نهایی به‌صورت YYYY-MM-DD در یک input مخفی به Server Action ارسال می‌شود.
 */
export function JalaliDateField({
  name,
  label,
  defaultValue,
  hint,
  idPrefix,
}: {
  name: string;
  label: string;
  defaultValue: string;
  hint?: string;
  idPrefix: string;
}) {
  const initial = React.useMemo(() => {
    return parseJalaliParts(defaultValue) ?? todayInAcademy().parts;
  }, [defaultValue]);

  const today = React.useMemo(() => todayInAcademy().parts, []);
  const years = React.useMemo(() => {
    const list = new Set<number>();
    for (let year = today.jy - 1; year <= today.jy + 3; year += 1) list.add(year);
    list.add(initial.jy);
    return Array.from(list).sort((a, b) => a - b);
  }, [initial.jy, today.jy]);

  const [jy, setJy] = React.useState(initial.jy);
  const [jm, setJm] = React.useState(initial.jm);
  const [jd, setJd] = React.useState(initial.jd);

  const monthLength = jalaliMonthLength(jy, jm);
  const days = React.useMemo(
    () => Array.from({ length: monthLength }, (_, index) => index + 1),
    [monthLength]
  );

  React.useEffect(() => {
    if (jd > monthLength) setJd(monthLength);
  }, [jd, monthLength]);

  const value = `${jy}-${pad(jm)}-${pad(jd)}`;

  return (
    <div className="space-y-2">
      <Label htmlFor={`${idPrefix}-year`}>{label}</Label>
      <input type="hidden" name={name} value={value} />
      <div className="grid grid-cols-3 gap-2">
        <NativeSelect
          id={`${idPrefix}-year`}
          aria-label={`${label} — سال`}
          value={jy}
          onChange={(event) => setJy(Number(event.target.value))}
        >
          {years.map((year) => (
            <option key={year} value={year}>
              {faDigits(year)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={`${label} — ماه`}
          value={jm}
          onChange={(event) => setJm(Number(event.target.value))}
        >
          {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
            <option key={month} value={month}>
              {jalaliMonthName(month)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={`${label} — روز`}
          value={Math.min(jd, monthLength)}
          onChange={(event) => setJd(Number(event.target.value))}
        >
          {days.map((day) => (
            <option key={day} value={day}>
              {faDigits(day)}
            </option>
          ))}
        </NativeSelect>
      </div>
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
