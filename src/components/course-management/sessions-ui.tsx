"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState, useTransition } from "react";
import { ClipboardCheck, PlusCircle, ArrowUp, ArrowDown, Pencil, Trash2, FolderOpen } from "lucide-react";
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
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import type { GroupSessionRow } from "@/lib/group-sessions-types";
import type { ActionState } from "@/actions/students";
import {
  createSessionAction,
  updateSessionAction,
  moveSessionAction,
  deleteSessionAction,
} from "@/actions/sessions";
import { faNumber, formatJalaliDate } from "@/lib/utils";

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
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="courseId" value={courseId} />
      {lockedGroupId ? (
        <div className="space-y-2">
          <Label>گروه (ترم)</Label>
          <input type="hidden" name="groupId" value={lockedGroupId} />
          <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-inset px-3 py-2 text-sm font-semibold text-foreground">
            <span className="rounded-md bg-brand-gradient px-2 py-0.5 text-[11px] font-bold text-white">
              {lockedGroupCode ?? lockedGroupId}
            </span>
            جلسه در همین گروه ساخته می‌شود
          </div>
        </div>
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
      <DialogHeader>
        <DialogTitle>جلسه جدید</DialogTitle>
        <DialogDescription>
          عنوان و توضیحات جلسه را وارد کنید؛ ترتیب نمایش را می‌توانید بعداً تغییر دهید.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="session-title">عنوان جلسه</Label>
        <Input id="session-title" name="title" required placeholder="مثلاً: جلسه ۱ — آشنایی با پایتون" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="session-desc">توضیحات جلسه</Label>
        <Textarea
          id="session-desc"
          name="description"
          rows={4}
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
        <p className="text-xs text-slate-400">
          دسته‌بندی در فهرست «جلسات و جزوه‌ها» قابل فیلتر است.
        </p>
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
  session,
  courseId,
  trigger,
  categories = [],
  groups = [],
}: {
  session: SessionItem;
  courseId: number;
  trigger: React.ReactNode;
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
      router.refresh();
    }
  }, [state, router]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form action={formAction} className="space-y-5">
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
          <DialogHeader>
            <DialogTitle>ویرایش جلسه</DialogTitle>
            <DialogDescription>{session.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`edit-session-title-${session.id}`}>عنوان جلسه</Label>
            <Input
              id={`edit-session-title-${session.id}`}
              name="title"
              defaultValue={session.title}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`edit-session-desc-${session.id}`}>توضیحات</Label>
            <Textarea
              id={`edit-session-desc-${session.id}`}
              name="description"
              defaultValue={session.description}
              rows={4}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`edit-session-category-${session.id}`}>دسته‌بندی</Label>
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
            <Button type="submit" loading={pending}>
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
  action,
  direction,
  disabled,
}: {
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
      title={title}
      aria-label={title}
      disabled={disabled || pending}
      onClick={() =>
        startTransition(async () => {
          await action();
          router.refresh();
        })
      }
    >
      <Icon />
    </Button>
  );
}

// ---------- ردیف جلسه ----------

export function SessionRow({
  session,
  index,
  total,
  courseId,
  basePath,
  categories = [],
  hasMore = false,
}: {
  session: SessionItem;
  index: number;
  total: number;
  courseId: number;
  /** مسیر پایه صفحات جلسات پنل فعال — مثل /admin/courses/1/sessions یا /teacher/courses/1/sessions */
  basePath: string;
  categories?: string[];
  /** اگر جلسه دیگری در سرور مانده باشد، دکمه «پایین» آخرین ردیف فعال می‌ماند */
  hasMore?: boolean;
}) {
  return (
    <div className="group flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-soft transition-all hover:border-violet-200 sm:gap-4">
      {/* شماره جلسه */}
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-base font-extrabold text-violet-600">
        {faNumber(index + 1)}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate font-bold text-slate-800">{session.title}</h3>
          {session.groupCode ? (
            <span className="truncate rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
              گروه {session.groupCode}
            </span>
          ) : null}
          {session.category ? (
            <span className="truncate rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
              {session.category}
            </span>
          ) : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
          <span>{formatJalaliDate(session.createdAt)}</span>
          <span className="flex items-center gap-1">
            <FolderOpen className="size-3.5" />
            {faNumber(session.materialsCount)} محتوا
          </span>
        </div>
      </div>

      <div className="flex w-full flex-wrap items-center gap-1 sm:w-auto">
        <Button asChild variant="gradient" size="sm" className="min-h-11 w-full sm:me-2 sm:w-auto">
          <Link
            href={`/${basePath.startsWith("/admin/") ? "admin" : "teacher"}/attendance/${session.id}`}
            prefetch={false}
          >
            <ClipboardCheck aria-hidden="true" />
            ثبت حضور و غیاب
          </Link>
        </Button>

        <div className="flex flex-col">
          <MoveButton
            action={moveSessionAction.bind(null, session.id, "up")}
            direction="up"
            disabled={index === 0}
          />
          <MoveButton
            action={moveSessionAction.bind(null, session.id, "down")}
            direction="down"
            disabled={index === total - 1 && !hasMore}
          />
        </div>

        <Button asChild variant="outline" size="sm">
          <Link href={`${basePath}/${session.id}`}>محتواها</Link>
        </Button>

        <EditSessionDialog
          session={session}
          courseId={courseId}
          categories={categories}
          trigger={
            <Button variant="ghost" size="iconSm" title="ویرایش جلسه">
              <Pencil />
            </Button>
          }
        />

        <ConfirmActionButton
          action={deleteSessionAction.bind(null, session.id)}
          title="حذف جلسه"
          description={
            <>
              جلسه «<b>{session.title}</b>» به همراه تمام فایل‌ها و لینک‌هایش حذف
              می‌شود. این عمل بازگشت‌پذیر نیست.
            </>
          }
        >
          <Button
            variant="ghost"
            size="iconSm"
            title="حذف جلسه"
            className="text-red-500 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 />
          </Button>
        </ConfirmActionButton>
      </div>
    </div>
  );
}
