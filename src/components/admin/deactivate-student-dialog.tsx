"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import {
  BellRing,
  CreditCard,
  Eye,
  LifeBuoy,
  Lock,
  Wallet,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect, FieldError } from "@/components/ui/inputs";
import { deactivateStudentAction } from "@/actions/students";
import type { ActionState } from "@/actions/students";
import {
  DEACTIVATION_REASON_PRESETS,
  DEFAULT_DEACTIVATION_MESSAGE,
  formatToman,
  isSafeHttpsUrl,
  normalizeDigits,
} from "@/lib/validation";
import { cn } from "@/lib/utils";

const CUSTOM_REASON = "__custom__";

function groupDigits(value: string): string {
  if (!value) return "";
  return new Intl.NumberFormat("en-US").format(Number(value));
}

/** پیش‌نمایش اطلاعیه‌ای که هنرجو پس از ورود می‌بیند */
function NoticePreview({
  reason,
  amount,
  payTitle,
  payUrl,
}: {
  reason: string | null;
  amount: number | null;
  payTitle: string;
  payUrl: string;
}) {
  const safePayUrl = payUrl && isSafeHttpsUrl(payUrl) ? payUrl : null;

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
        <Eye className="size-3.5" />
        پیش‌نمایش اطلاعیه هنرجو
      </p>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface-inset">
        <div className="bg-brand-gradient px-4 py-3.5 text-white">
          <p className="flex items-center gap-2 text-sm font-extrabold">
            <Lock className="size-4" aria-hidden="true" />
            حساب کاربری شما غیرفعال شده است
          </p>
        </div>
        <div className="space-y-3 px-4 py-3.5">
          <p className="rounded-xl bg-card px-3 py-2.5 text-[12.5px] font-semibold leading-6 text-foreground">
            {reason?.trim() || DEFAULT_DEACTIVATION_MESSAGE}
          </p>

          {amount !== null ? (
            <p className="flex items-center justify-between gap-2 rounded-xl border border-achievement/30 bg-achievement/10 px-3 py-2 text-xs font-bold text-foreground">
              <span className="flex items-center gap-1.5">
                <Wallet className="size-3.5 text-achievement" />
                مانده شهریه
              </span>
              <span className="tabular-nums">{formatToman(amount)}</span>
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {safePayUrl ? (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-gradient px-3 text-[11px] font-bold text-white">
                <CreditCard className="size-3.5" />
                {payTitle.trim() || "پرداخت شهریه"}
              </span>
            ) : null}
            <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-[11px] font-bold text-foreground">
              <LifeBuoy className="size-3.5" />
              ارتباط با پشتیبانی
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DeactivateStudentDialog({
  student,
  trigger,
}: {
  student: { id: number; fullName: string; username: string };
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [preset, setPreset] = React.useState("");
  const [customReason, setCustomReason] = React.useState("");
  const [amountDigits, setAmountDigits] = React.useState("");
  const [payUrl, setPayUrl] = React.useState("");
  const [payTitle, setPayTitle] = React.useState("");

  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    deactivateStudentAction,
    null
  );

  // علت نهایی: توضیح اختصاصی در اولویت است، سپس دلیل آماده
  const finalReason = customReason.trim()
    ? customReason.trim()
    : preset && preset !== CUSTOM_REASON
      ? preset
      : "";
  const amountNumber = amountDigits ? Number(amountDigits) : null;

  function reset() {
    setPreset("");
    setCustomReason("");
    setAmountDigits("");
    setPayUrl("");
    setPayTitle("");
  }

  React.useEffect(() => {
    if (state?.success) {
      setOpen(false);
      reset();
      router.refresh();
    }
  }, [state, router]);

  const showCustom = preset === CUSTOM_REASON;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) reset();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="id" value={student.id} />
          <input type="hidden" name="reason" value={finalReason} />

          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BellRing className="size-4 text-primary" />
              غیرفعال‌سازی حساب هنرجو
            </DialogTitle>
            <DialogDescription>
              {student.fullName} — <span dir="ltr" className="font-mono">{student.username}</span>
              <br />
              پس از ثبت، هنرجو به‌جای داشبورد صفحه اطلاعیه را می‌بیند و همه نشست‌های فعال او باطل
              می‌شوند.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor={`deact-reason-${student.id}`}>علت غیرفعال‌سازی (اختیاری)</Label>
            <NativeSelect
              id={`deact-reason-${student.id}`}
              value={preset}
              onChange={(event) => setPreset(event.target.value)}
            >
              <option value="">بدون ثبت علت — پیام عمومی نمایش داده می‌شود</option>
              {DEACTIVATION_REASON_PRESETS.filter((item) => item !== "سایر موارد").map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
              <option value={CUSTOM_REASON}>سایر موارد / توضیح اختصاصی</option>
            </NativeSelect>
          </div>

          <div className={cn("space-y-2", !showCustom && "opacity-90")}>
            <Label htmlFor={`deact-custom-${student.id}`}>
              توضیح اختصاصی {showCustom ? "" : "(اختیاری)"}
            </Label>
            <textarea
              id={`deact-custom-${student.id}`}
              value={customReason}
              onChange={(event) => setCustomReason(event.target.value)}
              maxLength={500}
              rows={2}
              placeholder="مثلاً: تا تسویه شهریه ترم جاری دسترسی موقتاً بسته است."
              className="flex w-full resize-y rounded-xl border border-transparent bg-surface-inset px-3 py-2 text-sm leading-relaxed text-foreground neu-inset-sm transition-[box-shadow,border-color] duration-150 placeholder:text-muted-foreground/70 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
            />
            <p className="text-[11px] text-slate-400">
              اگر توضیح اختصاصی وارد شود، جای دلیل انتخاب‌شده نمایش داده می‌شود.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`deact-amount-${student.id}`}>مبلغ بدهی (تومان — اختیاری)</Label>
              <input type="hidden" name="amount" value={amountDigits} />
              <Input
                id={`deact-amount-${student.id}`}
                inputMode="numeric"
                dir="ltr"
                className="text-start font-mono tabular-nums"
                placeholder="2,500,000"
                value={groupDigits(amountDigits)}
                onChange={(event) => {
                  const digits = normalizeDigits(event.target.value).replace(/\D/g, "").slice(0, 15);
                  setAmountDigits(digits);
                }}
              />
              <p className="text-[11px] text-slate-400">
                {amountNumber !== null
                  ? `پیش‌نمایش: ${formatToman(amountNumber)}`
                  : "خالی بماند، بخش مبلغ در صفحه هنرجو نمایش داده نمی‌شود."}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor={`deact-title-${student.id}`}>عنوان دکمه پرداخت (اختیاری)</Label>
              <Input
                id={`deact-title-${student.id}`}
                name="payTitle"
                value={payTitle}
                onChange={(event) => setPayTitle(event.target.value)}
                maxLength={60}
                placeholder="پرداخت شهریه"
              />
              <p className="text-[11px] text-slate-400">
                در صورت خالی بودن، «پرداخت شهریه» نمایش داده می‌شود.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor={`deact-url-${student.id}`}>لینک پرداخت اختصاصی (اختیاری)</Label>
            <Input
              id={`deact-url-${student.id}`}
              name="payUrl"
              type="url"
              dir="ltr"
              className="text-start font-mono text-xs"
              value={payUrl}
              onChange={(event) => setPayUrl(event.target.value)}
              maxLength={1000}
              placeholder="https://pay.example.com/invoice/1234"
            />
            <p className="text-[11px] text-slate-400">
              فقط نشانی معتبر HTTPS پذیرفته می‌شود؛ لینک برای همین هنرجو ذخیره و فقط به خود او
              نمایش داده می‌شود.
            </p>
            {payUrl && !isSafeHttpsUrl(payUrl) ? (
              <FieldError message="لینک پرداخت باید با https:// شروع شود و معتبر باشد." />
            ) : null}
          </div>

          <NoticePreview
            reason={finalReason || null}
            amount={amountNumber}
            payTitle={payTitle}
            payUrl={payUrl}
          />

          {state?.error ? <FieldError message={state.error} /> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" variant="destructive" loading={pending}>
              ثبت غیرفعال‌سازی
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
