"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState, useTransition } from "react";
import {
  AlertCircle,
  Image as ImageIcon,
  Pencil,
  PlusCircle,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Input,
  Label,
  NativeSelect,
  Checkbox,
  Textarea,
  FieldError,
} from "@/components/ui/inputs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  saveRankAction,
  deleteRankAction,
  saveBadgeAction,
  toggleBadgeActiveAction,
  saveGamificationSettingsAction,
} from "@/actions/gamification";
import { recalculateScoresAction } from "@/actions/evaluations";
import { BADGE_KIND_LABELS, RANK_COLORS } from "@/lib/validation";
import { BadgeIcon, BADGE_PRESET_ICONS } from "@/components/gamification/badge-icon";
import {
  BADGE_ICON_ACCEPT,
  BADGE_ICON_FORMATS_LABEL,
  BADGE_ICON_PRESETS,
  badgeIconSrc,
  isBadgeIconPreset,
} from "@/lib/badge-icon-shared";
import type { ActionState } from "@/actions/students";
import { faNumber } from "@/lib/utils";

export interface RankRow {
  id: number;
  title: string;
  minScore: number;
  color: string;
  isActive: boolean;
}

export interface BadgeRow {
  id: number;
  code: string;
  title: string;
  description: string;
  kind: string;
  threshold: number;
  repeatable: boolean;
  isActive: boolean;
  // آپدیت ۱۷ — آیکون اختصاصی/انتخابی Badge
  iconName: string | null;
  iconKey: string | null;
}

// ---------- تأیید حذف ----------

function DangerConfirm({
  title,
  description,
  confirmLabel,
  onConfirm,
  children,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<ActionState>;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  function confirm() {
    setError(null);
    startTransition(async () => {
      const result = await onConfirm();
      if (result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="cursor-pointer rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
        aria-label={title}
      >
        {children}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-red-500" />
              {title}
            </DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {error ? <FieldError message={error} /> : null}
          <DialogFooter>
            <Button variant="destructive" loading={pending} onClick={confirm}>
              {confirmLabel}
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---------- فرم مقام ----------

function RankForm({
  rank,
  onDone,
}: {
  rank: RankRow | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    saveRankAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) {
      onDone();
      router.refresh();
    }
  }, [state, router, onDone]);

  return (
    <form action={formAction} className="space-y-4">
      {rank ? <input type="hidden" name="id" value={rank.id} /> : null}
      <div className="space-y-2">
        <Label htmlFor="rank-title">عنوان مقام</Label>
        <Input id="rank-title" name="title" defaultValue={rank?.title ?? ""} maxLength={50} required />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="rank-min">حداقل امتیاز</Label>
          <Input
            id="rank-min"
            name="minScore"
            type="number"
            min={0}
            step="1"
            defaultValue={rank?.minScore ?? 0}
            dir="ltr"
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="rank-color">رنگ نشان</Label>
          <NativeSelect id="rank-color" name="color" defaultValue={rank?.color ?? "violet"}>
            {RANK_COLORS.map((color) => (
              <option key={color} value={color}>
                {color}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
        <Checkbox name="isActive" value="on" defaultChecked={rank?.isActive ?? true} />
        <span className="text-sm font-semibold text-slate-700">مقام فعال باشد</span>
      </label>
      {state?.error ? <FieldError message={state.error} /> : null}
      <DialogFooter>
        <Button type="submit" variant="gradient" loading={pending}>
          <Save />
          ذخیره مقام
        </Button>
      </DialogFooter>
    </form>
  );
}

export function RanksManager({ ranks }: { ranks: RankRow[] }) {
  const [editing, setEditing] = React.useState<RankRow | null>(null);
  const [open, setOpen] = React.useState(false);

  function close() {
    setOpen(false);
    setEditing(null);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs leading-relaxed text-slate-400">
          آستانه‌ها و عنوان مقام‌ها را تغییر دهید؛ مقام‌ها بلافاصله برای همه هنرجویان بازمحاسبه
          می‌شوند.
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          <PlusCircle />
          مقام جدید
        </Button>
      </div>

      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-slate-50/80 text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 text-start font-bold">عنوان</th>
              <th className="px-3 py-2 text-start font-bold">حداقل امتیاز</th>
              <th className="px-3 py-2 text-start font-bold">وضعیت</th>
              <th className="px-3 py-2 text-end font-bold">عملیات</th>
            </tr>
          </thead>
          <tbody>
            {ranks.map((rank) => (
              <tr key={rank.id} className="border-t border-border/70">
                <td className="px-3 py-2 font-semibold text-slate-800">{rank.title}</td>
                <td className="px-3 py-2 text-slate-600">{faNumber(rank.minScore)}</td>
                <td className="px-3 py-2">
                  <span
                    className={
                      rank.isActive
                        ? "rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700"
                        : "rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500"
                    }
                  >
                    {rank.isActive ? "فعال" : "غیرفعال"}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(rank);
                        setOpen(true);
                      }}
                      className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-violet-50 hover:text-violet-600"
                      aria-label={`ویرایش ${rank.title}`}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <DangerConfirm
                      title="حذف مقام"
                      description="این مقام حذف می‌شود. هنرجویان با بازمحاسبه، مقام دیگری دریافت می‌کنند."
                      confirmLabel="حذف مقام"
                      onConfirm={() => deleteRankAction(rank.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </DangerConfirm>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={(value) => (value ? setOpen(true) : close())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "ویرایش مقام" : "مقام جدید"}</DialogTitle>
            <DialogDescription>
              مقام بر اساس مجموع امتیاز قطعی هنرجو محاسبه می‌شود.
            </DialogDescription>
          </DialogHeader>
          <RankForm rank={editing} onDone={close} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------- فرم Badge ----------

function BadgeForm({ badge, onDone }: { badge: BadgeRow | null; onDone: () => void }) {
  const router = useRouter();
  const [kind, setKind] = React.useState(badge?.kind ?? "SUCCESS_COUNT");
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    saveBadgeAction,
    null
  );

  // ---------- آپدیت ۱۷: انتخاب/آپلود آیکون با پیش‌نمایش ----------
  const [iconName, setIconName] = React.useState(badge?.iconName ?? "");
  const [filePreview, setFilePreview] = React.useState<string | null>(null);
  const [removeIcon, setRemoveIcon] = React.useState(false);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    return () => {
      if (filePreview) URL.revokeObjectURL(filePreview);
    };
  }, [filePreview]);

  const currentIconSrc = badge?.iconKey ? badgeIconSrc(badge.id, badge.iconKey) : null;
  const previewSrc = filePreview ?? (removeIcon ? null : currentIconSrc);
  const PreviewPresetIcon =
    iconName && isBadgeIconPreset(iconName) ? BADGE_PRESET_ICONS[iconName] : null;

  function pickFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setFileError(null);
    if (!file) {
      setFilePreview(null);
      return;
    }
    if (file.type !== "image/png" && file.type !== "image/webp") {
      setFileError(`فقط فایل تصویری ${BADGE_ICON_FORMATS_LABEL} پذیرفته می‌شود.`);
      event.target.value = "";
      setFilePreview(null);
      return;
    }
    if (file.size > 512 * 1024) {
      setFileError("حجم آیکون حداکثر ۵۱۲ کیلوبایت است.");
      event.target.value = "";
      setFilePreview(null);
      return;
    }
    setFilePreview(URL.createObjectURL(file));
    setRemoveIcon(false);
  }

  React.useEffect(() => {
    if (state?.success) {
      onDone();
      router.refresh();
    }
  }, [state, router, onDone]);

  const thresholdLabel =
    kind === "SCORE_RANK"
      ? "حداقل مجموع امتیاز"
      : kind === "SUCCESS_COUNT"
        ? "تعداد تکلیف موفق"
        : "رتبه لازم در جدول (مثلاً ۱)";

  return (
    <form action={formAction} className="space-y-4">
      {badge ? <input type="hidden" name="id" value={badge.id} /> : null}
      <div className="space-y-2">
        <Label htmlFor="badge-title">عنوان Badge</Label>
        <Input
          id="badge-title"
          name="title"
          defaultValue={badge?.title ?? ""}
          maxLength={60}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="badge-desc">توضیحات و شرایط دریافت</Label>
        <Textarea
          id="badge-desc"
          name="description"
          defaultValue={badge?.description ?? ""}
          rows={3}
          maxLength={300}
        />
      </div>

      {/* آیکون Badge: انتخاب از آیکون‌های سیستم + آپلود فایل اختصاصی + پیش‌نمایش */}
      <div className="space-y-2 rounded-xl border border-border bg-slate-50/60 p-3">
        <Label htmlFor="badge-icon-preset">آیکون Badge</Label>
        <input type="hidden" name="iconName" value={iconName} />
        {removeIcon ? <input type="hidden" name="removeIcon" value="on" /> : null}

        <div className="flex items-center gap-3">
          <span
            className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card"
            aria-hidden="true"
          >
            {previewSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewSrc} alt="" className="size-10 object-contain" />
            ) : PreviewPresetIcon ? (
              <PreviewPresetIcon className="size-7 text-violet-600" />
            ) : (
              <ImageIcon className="size-6 text-slate-300" />
            )}
          </span>
          <p className="min-w-0 text-[11px] leading-relaxed text-slate-500">
            پیش‌نمایش آیکون. در صورت نبود آیکون اختصاصی، آیکون پیش‌فرض همان نوع Badge
            نمایش داده می‌شود.
          </p>
        </div>

        <NativeSelect
          id="badge-icon-preset"
          value={removeIcon ? "" : iconName}
          onChange={(event) => {
            setIconName(event.target.value);
            if (event.target.value) setRemoveIcon(false);
          }}
          disabled={Boolean(filePreview)}
        >
          <option value="">آیکون پیش‌فرض (بر اساس نوع)</option>
          {Object.entries(BADGE_ICON_PRESETS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>

        <div className="space-y-1.5">
          <Label htmlFor="badge-icon-file" className="text-[11px] font-semibold text-slate-600">
            یا آپلود آیکون اختصاصی ({BADGE_ICON_FORMATS_LABEL}، حداکثر ۵۱۲ کیلوبایت)
          </Label>
          <input
            ref={fileInputRef}
            id="badge-icon-file"
            name="icon"
            type="file"
            accept={BADGE_ICON_ACCEPT}
            onChange={pickFile}
            className="block w-full cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-xs text-slate-600 file:me-2 file:rounded-md file:border-0 file:bg-violet-50 file:px-2.5 file:py-1.5 file:text-[11px] file:font-bold file:text-violet-700"
          />
          <p className="text-[10.5px] leading-relaxed text-slate-400">
            محتوای واقعی فایل سمت سرور بررسی می‌شود. SVG برای امنیت پذیرفته نمی‌شود.
          </p>
        </div>

        {filePreview ? (
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-emerald-700">
            <Upload className="size-3.5" aria-hidden="true" />
            فایل جدید انتخاب شد؛ با ذخیره جایگزین می‌شود.
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-500 hover:bg-slate-200"
              onClick={() => {
                setFilePreview(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
            >
              <X className="size-3" aria-hidden="true" />
              انصراف از فایل
            </button>
          </div>
        ) : null}

        {badge?.iconKey && !removeIcon && !filePreview ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-destructive hover:underline"
            onClick={() => {
              setRemoveIcon(true);
              setIconName("");
              if (fileInputRef.current) fileInputRef.current.value = "";
              setFilePreview(null);
            }}
          >
            <Trash2 className="size-3" aria-hidden="true" />
            حذف آیکون اختصاصی فعلی
          </button>
        ) : null}
        {removeIcon ? (
          <p className="text-[11px] font-semibold text-destructive">
            آیکون اختصاصی فعلی هنگام ذخیره حذف می‌شود و آیکون پیش‌فرض جای آن می‌آید.{" "}
            <button
              type="button"
              className="text-slate-500 hover:underline"
              onClick={() => setRemoveIcon(false)}
            >
              بازگردانی
            </button>
          </p>
        ) : null}
        {fileError ? <FieldError message={fileError} /> : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="badge-kind">نوع شرط</Label>
          <NativeSelect
            id="badge-kind"
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            {Object.entries(BADGE_KIND_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-2">
          <Label htmlFor="badge-threshold">{thresholdLabel}</Label>
          <Input
            id="badge-threshold"
            name="threshold"
            type="number"
            min={0}
            step="1"
            defaultValue={badge?.threshold ?? 0}
            dir="ltr"
            required
          />
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
          <Checkbox name="repeatable" value="on" defaultChecked={badge?.repeatable ?? false} />
          <span className="text-xs font-semibold text-slate-700">قابل دریافت مجدد</span>
        </label>
        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
          <Checkbox name="isActive" value="on" defaultChecked={badge?.isActive ?? true} />
          <span className="text-xs font-semibold text-slate-700">Badge فعال باشد</span>
        </label>
      </div>
      {state?.error ? <FieldError message={state.error} /> : null}
      <DialogFooter>
        <Button type="submit" variant="gradient" loading={pending}>
          <Save />
          ذخیره Badge
        </Button>
      </DialogFooter>
    </form>
  );
}

export function BadgesManager({ badges }: { badges: BadgeRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<BadgeRow | null>(null);
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  function close() {
    setOpen(false);
    setEditing(null);
  }

  function toggle(id: number) {
    startTransition(async () => {
      await toggleBadgeActiveAction(id);
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs leading-relaxed text-slate-400">
          قوانین دریافت Badgeها را تعریف کنید. Badgeهای «امتیازی» با تغییر جدول مقام‌ها همگام
          می‌شوند.
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          <PlusCircle />
          Badge جدید
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {badges.map((badge) => (
          <div
            key={badge.id}
            className="flex items-start justify-between gap-2 rounded-lg border border-border bg-slate-50/50 p-3"
          >
            <div className="flex min-w-0 items-start gap-2">
              <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-card text-violet-600">
                <BadgeIcon
                  badgeId={badge.id}
                  iconKey={badge.iconKey}
                  iconName={badge.iconName}
                  kind={badge.kind}
                  className="size-5 text-violet-600"
                />
              </span>
              <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-slate-800">{badge.title}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  {BADGE_KIND_LABELS[badge.kind] ?? badge.kind} — آستانه{" "}
                  {faNumber(badge.threshold)}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <span
                    className={
                      badge.isActive
                        ? "rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700"
                        : "rounded-full bg-slate-200 px-2 py-0.5 text-[9px] font-bold text-slate-500"
                    }
                  >
                    {badge.isActive ? "فعال" : "غیرفعال"}
                  </span>
                  {badge.repeatable ? (
                    <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[9px] font-bold text-violet-600">
                      تکرارپذیر
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                disabled={pending}
                onClick={() => toggle(badge.id)}
                className="cursor-pointer rounded-md px-1.5 py-1 text-[10px] font-bold text-slate-500 hover:bg-slate-200 disabled:opacity-50"
              >
                {badge.isActive ? "غیرفعال" : "فعال"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(badge);
                  setOpen(true);
                }}
                className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-violet-50 hover:text-violet-600"
                aria-label={`ویرایش ${badge.title}`}
              >
                <Pencil className="size-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={open} onOpenChange={(value) => (value ? setOpen(true) : close())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "ویرایش Badge" : "Badge جدید"}</DialogTitle>
            <DialogDescription>
              شرط دریافت را مشخص کنید؛ تغییرات باعث بازمحاسبه نشان‌های هنرجویان می‌شود.
            </DialogDescription>
          </DialogHeader>
          <BadgeForm badge={editing} onDone={close} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------- تنظیمات امتیازدهی ----------

export function GamificationSettingsForm({ passPercent }: { passPercent: number }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    saveGamificationSettingsAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  return (
    <form action={formAction} className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="pass-percent">حداقل درصد نمره برای «تکلیف موفق»</Label>
        <Input
          id="pass-percent"
          name="passPercent"
          type="number"
          min={0}
          max={100}
          step="1"
          defaultValue={passPercent}
          dir="ltr"
          className="max-w-32"
        />
        <p className="text-[11px] leading-relaxed text-slate-400">
          مثلاً با ۵۰٪، تکلیفی با سقف ۲۰ امتیاز در صورت کسب ۱۰ امتیاز یا بیشتر «موفق» محسوب
          می‌شود. ارسال بدون ارزیابی هرگز موفق حساب نمی‌شود.
        </p>
      </div>
      {state?.error ? <FieldError message={state.error} /> : null}
      {state?.success ? (
        <p className="text-[11px] font-semibold text-emerald-600">{state.success}</p>
      ) : null}
      <Button type="submit" size="sm" variant="outline" loading={pending}>
        <Save />
        ذخیره تنظیمات
      </Button>
    </form>
  );
}

// ---------- بازمحاسبه ----------

export function RecalculateButton() {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  function run() {
    setMessage(null);
    setError(null);
    startTransition(async () => {
      const result = await recalculateScoresAction();
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage(result.success ?? "بازمحاسبه انجام شد.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-2">
      <Button variant="gradient" loading={pending} onClick={run}>
        <RefreshCw />
        بازسازی کامل امتیازها و رتبه‌ها
      </Button>
      {message ? (
        <p className="text-[11px] font-semibold text-emerald-600">{message}</p>
      ) : null}
      {error ? (
        <p className="flex items-center gap-1 text-[11px] font-semibold text-red-600">
          <AlertCircle className="size-3.5" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
