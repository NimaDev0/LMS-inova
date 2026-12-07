"use client";

import * as React from "react";
import { Label, NativeSelect } from "@/components/ui/inputs";
import {
  dateToJalaliClock,
  faDigits,
  jalaliMonthLength,
  jalaliMonthName,
  jalaliPartsToTehranDate,
  todayInAcademy,
} from "@/lib/jalali";

const pad = (value: number) => String(value).padStart(2, "0");

function initialFromValue(value: string) {
  const date = value ? new Date(value) : null;
  if (date && !Number.isNaN(date.getTime())) return dateToJalaliClock(date);
  const today = todayInAcademy().parts;
  return { ...today, hour: 9, minute: 0 };
}

/**
 * انتخابگر تاریخ شمسی + ساعت به وقت تهران.
 * مقدار خروجی یک لحظه ISO (UTC) است که مستقیماً در دیتابیس ذخیره می‌شود؛
 * ساعت انتخاب‌شده همیشه ساعت دیواری تهران است، نه ساعت دستگاه کاربر.
 */
export function JalaliDateTimeField({
  label,
  value,
  onChange,
  idPrefix,
  hint,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  idPrefix: string;
  hint?: string;
  required?: boolean;
}) {
  const [state, setState] = React.useState(() => initialFromValue(value));
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;

  React.useEffect(() => {
    const date = jalaliPartsToTehranDate(
      { jy: state.jy, jm: state.jm, jd: state.jd },
      state.hour,
      state.minute
    );
    const iso = date.toISOString();
    // در اولین رندر، مقدار معتبر موجود والد بازنویسی نمی‌شود
    if (value && iso.slice(0, 16) === value.slice(0, 16)) return;
    onChangeRef.current(iso);
  }, [state.jy, state.jm, state.jd, state.hour, state.minute, value]);

  const today = React.useMemo(() => todayInAcademy().parts, []);
  const years = React.useMemo(() => {
    const list = new Set<number>();
    for (let year = today.jy - 1; year <= today.jy + 3; year += 1) list.add(year);
    list.add(state.jy);
    return Array.from(list).sort((a, b) => a - b);
  }, [state.jy, today.jy]);

  const monthLength = jalaliMonthLength(state.jy, state.jm);
  React.useEffect(() => {
    if (state.jd > monthLength) {
      setState((current) => ({ ...current, jd: monthLength }));
    }
  }, [state.jd, monthLength]);

  const update = (patch: Partial<typeof state>) =>
    setState((current) => ({ ...current, ...patch }));

  const preview = `${faDigits(
    `${state.jy}/${pad(state.jm)}/${pad(state.jd)}`
  )} — ${faDigits(`${pad(state.hour)}:${pad(state.minute)}`)} به وقت تهران`;

  return (
    <div className="space-y-2">
      <Label htmlFor={`${idPrefix}-year`}>
        {label}
        {required ? <span className="text-destructive">*</span> : null}
      </Label>
      <div className="grid grid-cols-5 gap-2">
        <NativeSelect
          id={`${idPrefix}-year`}
          aria-label={`${label} — سال`}
          value={state.jy}
          onChange={(event) => update({ jy: Number(event.target.value) })}
        >
          {years.map((year) => (
            <option key={year} value={year}>
              {faDigits(year)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={`${label} — ماه`}
          value={state.jm}
          onChange={(event) => update({ jm: Number(event.target.value) })}
        >
          {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
            <option key={month} value={month}>
              {jalaliMonthName(month)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={`${label} — روز`}
          value={Math.min(state.jd, monthLength)}
          onChange={(event) => update({ jd: Number(event.target.value) })}
        >
          {Array.from({ length: monthLength }, (_, index) => index + 1).map((day) => (
            <option key={day} value={day}>
              {faDigits(day)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={`${label} — ساعت`}
          value={state.hour}
          onChange={(event) => update({ hour: Number(event.target.value) })}
        >
          {Array.from({ length: 24 }, (_, index) => index).map((hour) => (
            <option key={hour} value={hour}>
              {faDigits(pad(hour))}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={`${label} — دقیقه`}
          value={state.minute}
          onChange={(event) => update({ minute: Number(event.target.value) })}
        >
          {Array.from({ length: 60 }, (_, index) => index).map((minute) => (
            <option key={minute} value={minute}>
              {faDigits(pad(minute))}
            </option>
          ))}
        </NativeSelect>
      </div>
      <p className="text-[11px] text-muted-foreground">{hint ?? preview}</p>
    </div>
  );
}
