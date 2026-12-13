"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { Layers, Pencil, PlusCircle, Power, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect, FieldError } from "@/components/ui/inputs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import type { ActionState } from "@/actions/students";
import {
  createCourseGroupAction,
  deleteCourseGroupAction,
  setCourseGroupActiveAction,
  setCourseGroupTeacherAction,
  updateCourseGroupAction,
} from "@/actions/course-groups";
import type { CourseGroupRow } from "@/lib/course-groups";
import { GROUP_LETTERS } from "@/lib/validation";
import { cn, faNumber } from "@/lib/utils";

interface TeacherOption {
  id: number;
  fullName: string;
}

function GroupFields({
  group,
  letters,
}: {
  group?: CourseGroupRow;
  letters: string[];
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor={group ? `group-letter-${group.id}` : "group-letter"}>حرف گروه</Label>
        <NativeSelect
          id={group ? `group-letter-${group.id}` : "group-letter"}
          name="letter"
          defaultValue={group?.letter ?? "A"}
          required
        >
          {letters.map((letter) => (
            <option key={letter} value={letter}>
              {letter}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-2">
        <Label htmlFor={group ? `group-term-${group.id}` : "group-term"}>
          شماره ترم (اختیاری)
        </Label>
        <Input
          id={group ? `group-term-${group.id}` : "group-term"}
          name="term"
          type="number"
          min={1}
          max={99}
          defaultValue={group?.term ?? ""}
          placeholder="بدون ترم"
        />
      </div>
    </div>
  );
}

function CreateGroupDialog({ courseId }: { courseId: number }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [formKey, setFormKey] = React.useState(0);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    createCourseGroupAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) {
      setOpen(false);
      setFormKey((key) => key + 1);
      router.refresh();
    }
  }, [state, router]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="gradient" size="sm" onClick={() => setOpen(true)}>
        <PlusCircle />
        گروه جدید
      </Button>
      <DialogContent>
        <form key={formKey} action={formAction} className="space-y-5">
          <input type="hidden" name="courseId" value={courseId} />
          <DialogHeader>
            <DialogTitle>ساخت گروه جدید</DialogTitle>
            <DialogDescription>
              حرف گروه الزامی است؛ شماره ترم اختیاری است. کد گروه در همین دوره باید یکتا باشد.
            </DialogDescription>
          </DialogHeader>
          <GroupFields letters={GROUP_LETTERS} />
          {state?.error ? <FieldError message={state.error} /> : null}
          <DialogFooter>
            <Button type="submit" variant="gradient" loading={pending}>
              ساخت گروه
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditGroupDialog({ group }: { group: CourseGroupRow }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    updateCourseGroupAction,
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
      <DialogTrigger asChild>
        <Button variant="ghost" size="iconSm" title="ویرایش گروه">
          <Pencil />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={formAction} className="space-y-5">
          <input type="hidden" name="id" value={group.id} />
          <DialogHeader>
            <DialogTitle>ویرایش گروه {group.code}</DialogTitle>
            <DialogDescription>تغییر حرف یا ترم، کد گروه را عوض می‌کند.</DialogDescription>
          </DialogHeader>
          <GroupFields group={group} letters={GROUP_LETTERS} />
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

function GroupTeacherSelect({
  group,
  teachers,
}: {
  group: CourseGroupRow;
  teachers: TeacherOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const current = group.teacherIds[0] ?? "";

  return (
    <div className="flex items-center gap-2">
      <UserRound className="size-3.5 text-slate-400" />
      <NativeSelect
        aria-label={`مدرس گروه ${group.code}`}
        className="h-8 max-w-44 text-xs"
        defaultValue={current}
        disabled={pending}
        onChange={(event) => {
          const value = event.target.value;
          startTransition(async () => {
            await setCourseGroupTeacherAction(group.id, value ? Number(value) : null);
            router.refresh();
          });
        }}
      >
        <option value="">بدون مدرس</option>
        {teachers.map((teacher) => (
          <option key={teacher.id} value={teacher.id}>
            {teacher.fullName}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

function GroupToggle({ group }: { group: CourseGroupRow }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  return (
    <Button
      variant="ghost"
      size="iconSm"
      title={group.isActive ? "غیرفعال‌سازی گروه" : "فعال‌سازی گروه"}
      aria-label={group.isActive ? "غیرفعال‌سازی گروه" : "فعال‌سازی گروه"}
      disabled={pending}
      className={group.isActive ? "text-amber-600" : "text-emerald-600"}
      onClick={() =>
        startTransition(async () => {
          await setCourseGroupActiveAction(group.id, !group.isActive);
          router.refresh();
        })
      }
    >
      <Power />
    </Button>
  );
}

export function CourseGroupsManager({
  courseId,
  groups,
  teachers,
}: {
  courseId: number;
  groups: CourseGroupRow[];
  teachers: TeacherOption[];
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-500">
          {groups.length === 0
            ? "این دوره هنوز گروهی ندارد."
            : `${faNumber(groups.length)} گروه (ترم) برای این دوره`}
        </p>
        <CreateGroupDialog courseId={courseId} />
      </div>

      {groups.map((group) => (
        <div
          key={group.id}
          className={cn(
            "rounded-xl border p-3 transition-colors",
            group.isActive ? "border-border bg-card" : "border-slate-200 bg-slate-50/70"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "flex size-9 items-center justify-center rounded-lg text-sm font-extrabold",
                  group.isActive
                    ? "bg-brand-gradient text-white"
                    : "bg-slate-200 text-slate-500"
                )}
              >
                {group.code}
              </span>
              <div className="leading-tight">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  گروه {group.code}
                  {!group.isActive ? (
                    <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500">
                      غیرفعال
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-2 text-[11px] text-slate-400">
                  <span>{faNumber(group.enrollmentCount)} هنرجو</span>
                  <span>{faNumber(group.sessionCount)} جلسه</span>
                  <span>{faNumber(group.assignmentCount)} تکلیف</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <GroupToggle group={group} />
              <EditGroupDialog group={group} />
              <ConfirmActionButton
                action={deleteCourseGroupAction.bind(null, group.id)}
                title="حذف گروه"
                description={
                  <>
                    گروه «<b>{group.code}</b>» فقط وقتی حذف می‌شود که هیچ هنرجو، جلسه یا
                    تکلیفی نداشته باشد. در غیر این صورت فقط غیرفعال می‌شود و داده‌ها حفظ
                    می‌مانند.
                  </>
                }
              >
                <Button
                  variant="ghost"
                  size="iconSm"
                  title="حذف گروه"
                  className="text-red-500 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 />
                </Button>
              </ConfirmActionButton>
            </div>
          </div>

          <div className="mt-2 border-t border-border/60 pt-2">
            <GroupTeacherSelect group={group} teachers={teachers} />
          </div>
        </div>
      ))}
      <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
        <Layers className="size-3.5" />
        داده‌های هر گروه جداست؛ حذف یا غیرفعال‌سازی یک گروه روی گروه‌های دیگر اثر ندارد.
      </p>
    </div>
  );
}
