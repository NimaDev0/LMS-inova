"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  CheckCircle2,
  Database,
  Loader2,
  ShieldAlert,
  Trash2,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";
import {
  bulkAnonymizeAction,
  bulkDeletePreviewAction,
  bulkFullDeleteAction,
  bulkSetActiveAction,
  type DeletePreviewUser,
} from "@/actions/user-admin";
import { cn, faNumber } from "@/lib/utils";

type Mode = "deactivate" | "activate" | "anonymize" | "full";

const MODE_TITLES: Record<Mode, string> = {
  deactivate: "غیرفعال‌سازی گروهی حساب‌ها",
  activate: "فعال‌سازی مجدد حساب‌ها",
  anonymize: "حذف حساب با حفظ سوابق",
  full: "حذف کامل حساب و اطلاعات وابسته",
};

const MODE_ICONS: Record<Mode, typeof Ban> = {
  deactivate: Ban,
  activate: CheckCircle2,
  anonymize: ShieldAlert,
  full: Trash2,
};

const MODE_CONFIRM: Record<Mode, string> = {
  deactivate: "بله، غیرفعال شود",
  activate: "بله، فعال شود",
  anonymize: "بله، حذف با حفظ سوابق",
  full: "حذف کامل نهایی",
};

/**
 * نوار عملیات گروهی کاربران (قابلیت ۴)
 * سه عملیات مستقل با پیش‌نمایش پیامدها و تأیید مرحله‌ای.
 */
export function BulkUserActions({
  selected,
  role,
  onClear,
  extraActions,
}: {
  selected: { id: number; fullName: string }[];
  role: "STUDENT" | "TEACHER";
  onClear: () => void;
  /** اکشن‌های اختصاصی صفحه (مثل انتقال گروه هنرجویان) — آپدیت ۲۸ */
  extraActions?: React.ReactNode;
}) {
  const router = useRouter();
  const ids = React.useMemo(() => selected.map((item) => item.id), [selected]);
  const [mode, setMode] = React.useState<Mode | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<DeletePreviewUser[] | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [phrase, setPhrase] = React.useState("");

  const roleWord = role === "TEACHER" ? "مدرس" : "هنرجو";

  React.useEffect(() => {
    if (mode !== "full") return;
    let active = true;
    setPreview(null);
    setPreviewLoading(true);
    bulkDeletePreviewAction({ ids })
      .then((result) => {
        if (active) setPreview(result.users ?? []);
      })
      .catch(() => {
        if (active) setPreview([]);
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode, ids]);

  function openMode(next: Mode) {
    setMode(next);
    setError(null);
    setPhrase("");
  }

  function close() {
    if (busy) return;
    setMode(null);
    setError(null);
    setPhrase("");
  }

  async function confirm() {
    if (!mode) return;
    setBusy(true);
    setError(null);
    try {
      const result =
        mode === "deactivate" || mode === "activate"
          ? await bulkSetActiveAction({ ids, isActive: mode === "activate" })
          : mode === "anonymize"
            ? await bulkAnonymizeAction({ ids })
            : await bulkFullDeleteAction({ ids, confirmPhrase: phrase });

      if (result.error) {
        setError(result.error);
        return;
      }

      setNotice(result.success ?? "عملیات با موفقیت انجام شد.");
      onClear();
      setMode(null);
      router.refresh();
    } catch {
      setError("عملیات ناموفق بود؛ هیچ تغییری ثبت نشد.");
    } finally {
      setBusy(false);
    }
  }

  if (selected.length === 0 && !notice) return null;

  const blockedUsers = (preview ?? []).filter((item) => !item.canDelete);
  const previewLoadingBusy = previewLoading || preview === null;
  const fullDeleteAllowed = !previewLoadingBusy && preview!.length > 0 && blockedUsers.length === 0;
  const phraseOk = phrase.trim() === "حذف کامل";
  const confirmDisabled = busy || (mode === "full" && (!fullDeleteAllowed || !phraseOk));

  return (
    <>
      {notice ? (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="flex-1 leading-relaxed">{notice}</p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-md p-1 transition-colors hover:bg-emerald-100"
            aria-label="بستن پیام"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {selected.length > 0 ? (
        <div className="sticky top-16 z-30 flex flex-wrap items-center gap-2 rounded-2xl border border-violet-200/70 bg-card/95 px-3 py-2.5 shadow-soft-lg backdrop-blur">
          <span className="flex items-center gap-1.5 rounded-full bg-brand-gradient px-3 py-1 text-[11px] font-bold text-white">
            <Users className="size-3.5" aria-hidden="true" />
            {faNumber(selected.length)} {roleWord} انتخاب شد
          </span>

          <div className="ms-auto flex flex-wrap items-center gap-1.5">
            {extraActions}
            <Button variant="outline" size="sm" onClick={() => openMode("deactivate")}>
              <Ban />
              غیرفعال‌سازی
            </Button>
            <Button variant="outline" size="sm" onClick={() => openMode("activate")}>
              <CheckCircle2 />
              فعال‌سازی
            </Button>
            <Button variant="outline" size="sm" onClick={() => openMode("anonymize")}>
              <ShieldAlert />
              حذف با حفظ سوابق
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-red-500 hover:bg-red-50 hover:text-red-600"
              onClick={() => openMode("full")}
            >
              <Trash2 />
              حذف کامل
            </Button>
            <Button variant="ghost" size="sm" onClick={onClear} title="لغو انتخاب همه">
              <X />
              لغو انتخاب
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={mode !== null} onOpenChange={(open) => (open ? undefined : close())}>
        <DialogContent className="max-w-xl">
          {mode ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {React.createElement(MODE_ICONS[mode], {
                    className: "size-4 text-primary",
                    "aria-hidden": true,
                  })}
                  {MODE_TITLES[mode]}
                </DialogTitle>
                <DialogDescription>
                  {faNumber(selected.length)} {roleWord} انتخاب‌شده — این عملیات سمت سرور دوباره
                  اعتبارسنجی می‌شود.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                <div className="rounded-xl bg-surface-inset px-4 py-3">
                  <p className="text-[11px] font-bold text-muted-foreground">
                    کاربران انتخاب‌شده
                  </p>
                  <ul className="mt-1.5 max-h-24 space-y-1 overflow-y-auto pe-1 text-xs font-semibold text-foreground">
                    {selected.map((item) => (
                      <li key={item.id} className="truncate">
                        • {item.fullName}
                      </li>
                    ))}
                  </ul>
                </div>

                {mode === "deactivate" ? (
                  <InfoBlock
                    consequence="حساب انتخاب‌شده‌ها غیرفعال می‌شود و ورود آن‌ها مسدود می‌گردد."
                    preserved="تمام دوره‌ها، تکالیف، نمرات، نشان‌ها، حضور و غیاب و مکاتبات حفظ می‌شوند."
                    removed="نشست‌های فعال (Session) باطل می‌شود؛ سایر داده‌ها حذف نمی‌شود."
                    tone="warning"
                  />
                ) : mode === "activate" ? (
                  <InfoBlock
                    consequence="حساب انتخاب‌شده‌ها دوباره فعال می‌شود و امکان ورود خواهند داشت."
                    preserved="همه اطلاعات و روابط قبلی بدون تغییر باقی می‌ماند."
                    removed="هیچ اطلاعاتی حذف نمی‌شود."
                    tone="info"
                  />
                ) : mode === "anonymize" ? (
                  <InfoBlock
                    consequence="حساب از دسترس خارج و اطلاعات هویتی غیرضروری حذف یا ناشناس می‌شود."
                    preserved="سوابق تکالیف، ارزیابی‌ها، نمرات، امتیازها، نشان‌ها، حضور و غیاب و مکاتبات حفظ می‌شوند."
                    removed="نام و نام کاربری، شماره تماس، کد ملی، شماره والدین، تصویر پروفایل، اعلان‌های شخصی و نشست‌ها حذف/ناشناس می‌شوند."
                    tone="warning"
                  />
                ) : previewLoadingBusy ? (
                  <div className="flex items-center justify-center gap-2 rounded-xl bg-surface-inset px-4 py-8 text-xs font-semibold text-muted-foreground">
                    <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
                    در حال بررسی وابستگی‌های دیتابیس…
                  </div>
                ) : preview && preview.length === 0 ? (
                  <p className="rounded-xl bg-destructive/10 px-4 py-3 text-xs font-semibold text-destructive">
                    کاربر معتبری برای حذف کامل پیدا نشد. صفحه را بازخوانی کنید.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <Database className="size-3.5 text-primary" aria-hidden="true" />
                      پیش‌نمایش دقیق پیامد حذف
                    </p>
                    <ul className="max-h-52 space-y-2 overflow-y-auto overscroll-contain pe-1">
                      {(preview ?? []).map((item) => (
                        <li
                          key={item.id}
                          className={cn(
                            "rounded-xl border px-3 py-2.5 text-xs",
                            item.canDelete
                              ? "border-emerald-200 bg-emerald-50/70"
                              : "border-red-200 bg-red-50/70"
                          )}
                        >
                          <p className="font-bold text-foreground">
                            {item.fullName}
                            <span className="ms-1 font-medium text-muted-foreground">
                              ({item.role === "TEACHER" ? "مدرس" : "هنرجو"})
                            </span>
                          </p>
                          {item.canDelete ? (
                            <p className="mt-1 font-semibold text-emerald-700">
                              بدون سابقه ضروری — حذف کامل مجاز است. تصویر پروفایل، اعلان‌های شخصی،
                              نشست‌ها و تخصیص دوره‌ها حذف می‌شوند؛ Audit Log حفظ می‌شود.
                            </p>
                          ) : (
                            <div className="mt-1 space-y-1 text-red-700">
                              <p className="font-semibold">
                                حذف کامل مجاز نیست؛ این سوابق ضروری به کاربر وابسته‌اند و با حذف او
                                از بین می‌روند:
                              </p>
                              <ul className="space-y-0.5">
                                {item.dependencies
                                  .filter((dep) => dep.blocking)
                                  .map((dep) => (
                                    <li key={dep.label}>
                                      — {dep.label}: {faNumber(dep.count)}
                                    </li>
                                  ))}
                              </ul>
                              <p className="font-semibold">
                                پیشنهاد: «حذف حساب با حفظ سوابق» یا «غیرفعال‌سازی».
                              </p>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>

                    {blockedUsers.length > 0 ? (
                      <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        تا زمانی که این وابستگی‌ها وجود دارند، دکمه حذف کامل غیرفعال است. هیچ
                        داده‌ای به‌صورت Cascade حذف نمی‌شود.
                      </p>
                    ) : null}

                    {fullDeleteAllowed ? (
                      <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/50 px-3 py-3">
                        <Label htmlFor="full-delete-phrase" className="text-xs text-red-700">
                          برای تأیید نهایی، عبارت «حذف کامل» را وارد کنید
                        </Label>
                        <Input
                          id="full-delete-phrase"
                          value={phrase}
                          onChange={(event) => setPhrase(event.target.value)}
                          placeholder="حذف کامل"
                          autoComplete="off"
                          className="bg-card"
                        />
                        <p className="text-[11px] font-medium text-red-700">
                          پیش از اجرا، نسخه پشتیبان JSON از داده‌های تحت تأثیر در مسیر
                          storage/backups/deletions ساخته می‌شود.
                        </p>
                      </div>
                    ) : null}
                  </div>
                )}

                {mode === "full" && preview && preview.some((item) => item.canDelete) ? (
                  <p className="text-[11px] font-medium text-muted-foreground">
                    پیامد برای سایر کاربران: تخصیص دوره‌های این افراد برداشته می‌شود؛ سوابق دوره،
                    جلسات و سایر هنرجویان دست‌نخورده می‌ماند.
                  </p>
                ) : null}

                {error ? (
                  <p
                    className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
                    role="alert"
                  >
                    {error}
                  </p>
                ) : null}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={close} disabled={busy}>
                  لغو
                </Button>
                <Button
                  variant="destructive"
                  onClick={confirm}
                  loading={busy}
                  disabled={confirmDisabled}
                >
                  {MODE_CONFIRM[mode]}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function InfoBlock({
  consequence,
  preserved,
  removed,
  tone,
}: {
  consequence: string;
  preserved: string;
  removed: string;
  tone: "warning" | "info";
}) {
  return (
    <div
      className={cn(
        "space-y-2 rounded-xl border px-4 py-3 text-xs leading-relaxed",
        tone === "warning"
          ? "border-amber-200 bg-amber-50/70 text-amber-900"
          : "border-blue-200 bg-blue-50/70 text-blue-900"
      )}
    >
      <p className="font-bold">پیامد عملیات: {consequence}</p>
      <p>
        <span className="font-bold">حفظ می‌شود: </span>
        {preserved}
      </p>
      <p>
        <span className="font-bold">حذف/تغییر می‌کند: </span>
        {removed}
      </p>
    </div>
  );
}
