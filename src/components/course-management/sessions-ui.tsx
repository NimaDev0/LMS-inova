"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState, useTransition } from "react";
import { CalendarClock, ClipboardCheck, PlusCircle, ArrowUp, ArrowDown, Pencil, Trash2, FolderOpen } from "lucide-react";
import Link from "next/link";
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
import { Input, Textarea, Label, FieldError, NativeSelect } from "@/components/ui/inputs";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import type { GroupSessionRow } from "@/lib/group-sessions-types";
import { POSITIVE_POINTS } from "@/lib/positive-points";
import type { SessionDeleteChoice } from "@/lib/session-delete";
import type { ActionState } from "@/actions/students";
import {
  createSessionAction,
  updateSessionAction,
  moveSessionAction,
  deleteSessionAction,
} from "@/actions/sessions";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export interface SessionItem {
  id: number;
  title: string;
  description: string;
  /** آپدیت ۱۹ — دسته‌بندی اختیاری جلسه */
  category?: string | null;
  /** گروه (ترم) جلسه */
  groupId?: number | null;
  groupCode?: string | null;
  materialsCount: number;
  /** تعداد مثبت‌های ثبت‌شده در جلسه این جلسه */
  positiveCount?: number;
  createdAt: string;
}

export interface GroupOption {
  id: number;
  code: string;
  isActive: boolean;
}

// ---------- ایجاد جلسه ----------

export function CreateSessionDialog({
  courseId,
  categories = [],
  groups,
  lockedGroupId,
  onCreated,
}: {
  onCreated: (session: GroupSessionRow) => void;
  courseId: number;
  /** آپدیت ۱۹ — پیشنهاد دسته‌بندی‌های موجود همین دوره */
  categories?: string[];
  groups: GroupOption[];
  /** در نمای گروه‌محور، گروه جلسه ثابت است و قابل تغییر نیست */
  lockedGroupId?: number;
}) {
  const [open, setOpen] = React.useState(false);
  const [formKey, setFormKey] = React.useState(0);
  const [state, formAction, pending] = useActionState(createSessionAction, null);

  React.useEffect(() => {
    if (state?.success) {
      setOpen(false);
      setFormKey((k) => k + 1);
      if (state.created) onCreated(state.created);
    }
  }, [state, onCreated]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="gradient" onClick={() => setOpen(true)}>
        <PlusCircle />
        جلسه جدید
      </Button>
      <DialogContent>
        <SessionForm
          key={formKey}
          formAction={formAction}
          pending={pending}
          error={state?.error}
          courseId={courseId}
          categories={categories}
          groups={groups}
          lockedGroupId={lockedGroupId}
        />
      </DialogContent>
    </Dialog>
  );
}

function SessionForm({
  formAction,
  pending,
  error,
  courseId,
  categories = [],
  groups,
  lockedGroupId,
}: {
  formAction: (formData: FormData) => void;
  pending: boolean;
  error?: string;
  courseId: number;
  categories?: string[];
  groups: GroupOption[];
  lockedGroupId?: number;
}) {
  const lockedGroupCode = lockedGroupId
    ? groups.find((group) => group.id === lockedGroupId)?.code
    : null;

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="courseId" value={courseId} />
      <DialogHeader>
        <DialogTitle>جلسه جدید {lockedGroupId ? <> · گروه <bdi>{lockedGroupCode ?? lockedGroupId}</bdi></> : null}</DialogTitle>
        <DialogDescription>فقط عنوان جلسه الزامی است.</DialogDescription>
      </DialogHeader>
      {lockedGroupId ? (
        <input type="hidden" name="groupId" value={lockedGroupId} />
      ) : (
        <div className="space-y-2">
          <Label htmlFor="session-group">گروه (ترم)</Label>
          <NativeSelect
            id="session-group"
            name="groupId"
            required
            defaultValue={groups.length === 1 ? String(groups[0]!.id) : undefined}
          >
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.code}{group.isActive ? "" : " (غیرفعال)"}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="session-title">عنوان جلسه</Label>
        <Input autoFocus id="session-title" name="title" required placeholder="مثلاً: جلسه ۱ — آشنایی با پایتون" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="session-desc">توضیحات (اختیاری)</Label>
        <Textarea
          id="session-desc"
          name="description"
          rows={3}
          placeholder="سرفصل‌ها و نکات این جلسه…"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="session-category">دسته‌بندی (اختیاری)</Label>
        <Input
          id="session-category"
          name="category"
          list="session-category-options"
          maxLength={60}
          placeholder="مثلاً: مقدماتی، پروژه‌محور، جبرانی"
        />
        {categories.length > 0 ? (
          <datalist id="session-category-options">
            {categories.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        ) : null}
      </div>
      {error ? <FieldError message={error} /> : null}
      <DialogFooter>
        <Button type="submit" variant="gradient" loading={pending}>
          افزودن جلسه
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---------- ویرایش جلسه ----------

export function EditSessionDialog({
  onSuccess,
  session,
  courseId,
  trigger,
  categories = [],
  groups = [],
}: {
  session: SessionItem;
  courseId: number;
  trigger: React.ReactNode;
  onSuccess: (message: string) => void;
  categories?: string[];
  groups?: GroupOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    updateSessionAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) {
      setOpen(false);
      onSuccess(state.success);
      router.refresh();
    }
  }, [state, router, onSuccess]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form action={formAction} className="space-y-3">
          <DialogHeader>
            <DialogTitle>ویرایش جلسه</DialogTitle>
            <DialogDescription>گروه <bdi>{session.groupCode}</bdi> · {formatJalaliDateTime(session.createdAt)}</DialogDescription>
          </DialogHeader>
          <input type="hidden" name="id" value={session.id} />
          {groups.length > 0 ? (
            <div className="space-y-2">
              <Label htmlFor={`edit-session-group-${session.id}`}>گروه (ترم)</Label>
              <NativeSelect
                id={`edit-session-group-${session.id}`}
                name="groupId"
                defaultValue={session.groupId ?? ""}
              >
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.code}{group.isActive ? "" : " (غیرفعال)"}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor={`edit-session-title-${session.id}`}>عنوان جلسه</Label>
            <Input
              autoFocus
              id={`edit-session-title-${session.id}`}
              name="title"
              defaultValue={session.title}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`edit-session-desc-${session.id}`}>توضیحات (اختیاری)</Label>
            <Textarea
              id={`edit-session-desc-${session.id}`}
              name="description"
              defaultValue={session.description}
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`edit-session-category-${session.id}`}>دسته‌بندی (اختیاری)</Label>
            <Input
              id={`edit-session-category-${session.id}`}
              name="category"
              list={`edit-session-category-options-${session.id}`}
              maxLength={60}
              defaultValue={session.category ?? ""}
              placeholder="بدون دسته‌بندی"
            />
            {categories.length > 0 ? (
              <datalist id={`edit-session-category-options-${session.id}`}>
                {categories.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            ) : null}
          </div>
          {state?.error ? <FieldError message={state.error} /> : null}
          <DialogFooter>
            <Button type="submit" variant="gradient" loading={pending}>
              ذخیره تغییرات
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- دکمه‌های جابه‌جایی ترتیب ----------

function MoveButton({
  onError,
  action,
  direction,
  disabled,
}: {
  onError: (message: string | undefined) => void;
  action: () => Promise<{ error?: string } | void>;
  direction: "up" | "down";
  disabled?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const Icon = direction === "up" ? ArrowUp : ArrowDown;
  const title = direction === "up" ? "انتقال به بالا" : "انتقال به پایین";

  return (
    <Button
      variant="ghost"
      size="iconSm"
      loading={pending}
      title={title}
      aria-label={title}
      disabled={disabled || pending}
      onClick={() =>
        startTransition(async () => {
          const result = await action();
          onError(result?.error);
          router.refresh();
        })
      }
    >
      {!pending && <Icon />}
    </Button>
  );
}

// ---------- حذف جلسه با مدیریت مثبت‌ها و امتیازها ----------

function DeleteSessionDialog({
  session,
  onSuccess,
  onDeleted,
}: {
  session: SessionItem;
  onSuccess: (message: string) => void;
  onDeleted?: (sessionId: number) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pendingChoice, setPendingChoice] = React.useState<SessionDeleteChoice | null>(null);
  const busyRef = React.useRef(false);

  const positiveCount = session.positiveCount ?? 0;
  const hasPositives = positiveCount > 0;
  const pending = pendingChoice !== null;

  function handleOpenChange(next: boolean) {
    if (!next && pending) return;
    setOpen(next);
    if (!next) setError(null);
  }

  async function handleDelete(choice: SessionDeleteChoice) {
    if (busyRef.current) return;
    busyRef.current = true;
    setPendingChoice(choice);
    setError(null);
    try {
      const result = await deleteSessionAction(session.id, choice);
      if (result?.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      if (result?.success) onSuccess(result.success);
      if (onDeleted) onDeleted(session.id);
      else router.refresh();
    } catch {
      setError("حذف جلسه ناموفق بود. دوباره تلاش کنید.");
    } finally {
      busyRef.current = false;
      setPendingChoice(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="iconSm"
          title="حذف جلسه"
          aria-label="حذف جلسه"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>حذف جلسه</DialogTitle>
          <DialogDescription>
            {hasPositives ? (
              "برای این جلسه مثبت و امتیاز ثبت شده است. آیا می‌خواهید مثبت‌ها و امتیازهای این جلسه نیز حذف شوند؟"
            ) : (
              <>
                جلسه «<b>{session.title}</b>» به همراه تمام فایل‌ها و لینک‌هایش حذف
                می‌شود. این عمل بازگشت‌پذیر نیست.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {hasPositives ? (
          <div className="space-y-1.5 rounded-xl border border-border bg-surface-inset p-3 text-xs leading-relaxed text-secondary-foreground">
            <p className="flex items-center gap-1.5 font-bold text-foreground">
              <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden="true" />
              مثبت‌های ثبت‌شده این جلسه: {faNumber(positiveCount)} مورد (مجموع{" "}
              {faNumber(positiveCount * POSITIVE_POINTS)} امتیاز)
            </p>
            <p className="flex items-start gap-1.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
              با «حفظ مثبت‌ها»، تاریخچه و امتیازهای هنرجویان بدون تغییر باقی می‌ماند.
            </p>
          </div>
        ) : null}

        {error ? (
          <p className="ui-feedback text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <DialogFooter className="flex-col sm:flex-col">
          {hasPositives ? (
            <>
              <Button
                variant="outline"
                className="min-h-11 w-full whitespace-normal px-3 py-2 text-primary"
                disabled={pending}
                loading={pendingChoice === "KEEP_POSITIVES"}
                onClick={() => void handleDelete("KEEP_POSITIVES")}
              >
                حذف جلسه و حفظ مثبت‌ها و امتیازها
              </Button>
              <Button
                variant="destructive"
                className="min-h-11 w-full whitespace-normal px-3 py-2"
                disabled={pending}
                loading={pendingChoice === "DELETE_POSITIVES"}
                onClick={() => void handleDelete("DELETE_POSITIVES")}
              >
                حذف جلسه و مثبت‌ها و امتیازهای آن
              </Button>
              <Button
                variant="ghost"
                className="min-h-11 w-full"
                disabled={pending}
                onClick={() => handleOpenChange(false)}
              >
                انصراف
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="destructive"
                className="min-h-11 w-full"
                disabled={pending}
                loading={pending}
                onClick={() => void handleDelete("KEEP_POSITIVES")}
              >
                حذف جلسه
              </Button>
              <Button
                variant="ghost"
                className="min-h-11 w-full"
                disabled={pending}
                onClick={() => handleOpenChange(false)}
              >
                انصراف
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- ردیف جلسه ----------

export function SessionRow({
  onSuccess,
  session,
  index,
  total,
  courseId,
  basePath,
  categories = [],
  hasMore = false,
  onDeleted,
}: {
  session: SessionItem;
  index: number;
  onSuccess: (message: string) => void;
  total: number;
  courseId: number;
  /** مسیر پایه صفحات جلسات پنل فعال — مثل /admin/courses/1/sessions یا /teacher/courses/1/sessions */
  basePath: string;
  categories?: string[];
  /** اگر جلسه دیگری در سرور مانده باشد، دکمه «پایین» آخرین ردیف فعال می‌ماند */
  hasMore?: boolean;
  /** به‌روزرسانی لیست بدون Reload کامل پس از حذف */
  onDeleted?: (sessionId: number) => void;
}) {
  const [moveError, setMoveError] = React.useState<string>();

  return (
    <article className="@container rounded-2xl border border-border bg-card p-3 shadow-soft transition-colors hover:border-primary/30 sm:p-4">
      <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-center @3xl:gap-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent font-bold text-primary">
            <span className="sr-only">جلسه </span>{faNumber(index + 1)}
          </span>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold wrap-anywhere text-foreground">{session.title}</h3>
              {session.category && (
                <span className="rounded-lg bg-accent px-2 py-1 text-xs wrap-anywhere text-primary">
                  {session.category}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-5 text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
                <time dateTime={session.createdAt}>ایجاد {formatJalaliDateTime(session.createdAt)}</time>
              </span>
              <span className={session.materialsCount ? "text-success" : "text-muted-foreground"}>
                {session.materialsCount ? faNumber(session.materialsCount) + " محتوا" : "بدون محتوا"}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 items-center gap-2 border-t border-border pt-3 @lg:flex @3xl:border-0 @3xl:pt-0">
          <Button asChild variant="gradient" size="sm" className="min-h-11 px-2 @lg:px-3">
            <Link
              href={`/${basePath.startsWith("/admin/") ? "admin" : "teacher"}/attendance/${session.id}`}
              prefetch={false}
            >
              <ClipboardCheck aria-hidden="true" />
              ثبت حضور و غیاب
            </Link>
          </Button>

          <Button asChild variant="outline" size="sm" className="min-h-11 px-2 @lg:px-3">
            <Link href={`${basePath}/${session.id}`}>
              <FolderOpen aria-hidden="true" />
              مدیریت محتوا
            </Link>
          </Button>

          <div className="col-span-full flex items-center justify-between gap-1 @lg:flex-1 @lg:justify-end">
            <EditSessionDialog
              onSuccess={onSuccess}
              session={session}
              courseId={courseId}
              categories={categories}
              trigger={
                <Button variant="ghost" size="sm" className="min-h-11 text-primary" title="ویرایش جلسه">
                  <Pencil aria-hidden="true" />
                  ویرایش
                </Button>
              }
            />

            <div className="flex items-center gap-1 border-s border-border ps-1">
              <MoveButton
                onError={setMoveError}
                action={moveSessionAction.bind(null, session.id, "up")}
                direction="up"
                disabled={index === 0}
              />
              <MoveButton
                onError={setMoveError}
                action={moveSessionAction.bind(null, session.id, "down")}
                direction="down"
                disabled={index === total - 1 && !hasMore}
              />
            </div>
            <DeleteSessionDialog
              session={session}
              onSuccess={onSuccess}
              onDeleted={onDeleted}
            />
          </div>
        </div>
      </div>
      <FieldError message={moveError} />
    </article>
  );
}
