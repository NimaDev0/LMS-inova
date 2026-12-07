"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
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
import { Input, Textarea, Label, Checkbox, FieldError } from "@/components/ui/inputs";
import { PlusCircle } from "lucide-react";
import type { ActionState } from "@/actions/students";
import { createCourseAction, updateCourseAction } from "@/actions/courses";

// ---------- ایجاد دوره ----------

export function CreateCourseDialog() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [formKey, setFormKey] = React.useState(0);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    createCourseAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) {
      setOpen(false);
      setFormKey((k) => k + 1);
      router.refresh();
    }
  }, [state, router]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="gradient" onClick={() => setOpen(true)}>
        <PlusCircle />
        دوره جدید
      </Button>
      <DialogContent>
        <CourseForm
          key={formKey}
          formAction={formAction}
          pending={pending}
          error={state?.error}
          title="ایجاد دوره آموزشی"
          description="عنوان و توضیحات دوره را وارد کنید؛ تصویر کاور را می‌توانید بعداً اضافه کنید."
          submitLabel="ایجاد دوره"
        />
      </DialogContent>
    </Dialog>
  );
}

// ---------- ویرایش دوره ----------

export function EditCourseDialog({
  course,
  trigger,
}: {
  course: { id: number; title: string; description: string; isActive: boolean };
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    updateCourseAction,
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
          <input type="hidden" name="id" value={course.id} />
          <DialogHeader>
            <DialogTitle>ویرایش دوره</DialogTitle>
            <DialogDescription>{course.title}</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor={`course-title-${course.id}`}>عنوان دوره</Label>
            <Input
              id={`course-title-${course.id}`}
              name="title"
              defaultValue={course.title}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor={`course-desc-${course.id}`}>توضیحات</Label>
            <Textarea
              id={`course-desc-${course.id}`}
              name="description"
              defaultValue={course.description}
              rows={4}
              placeholder="توضیح کوتاهی درباره محتوای دوره…"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
            <Checkbox name="isActive" value="on" defaultChecked={course.isActive} />
            <span className="text-sm font-semibold text-slate-700">دوره فعال باشد</span>
          </label>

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

// ---------- بدنه فرم دوره (مشترک) ----------

function CourseForm({
  formAction,
  pending,
  error,
  title,
  description,
  submitLabel,
}: {
  formAction: (formData: FormData) => void;
  pending: boolean;
  error?: string;
  title: string;
  description: string;
  submitLabel: string;
}) {
  return (
    <form action={formAction} className="space-y-5">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="course-title">عنوان دوره</Label>
        <Input id="course-title" name="title" required placeholder="مثلاً: مبانی یادگیری ماشین" />
      </div>

      <div className="space-y-2">
        <Label htmlFor="course-desc">توضیحات</Label>
        <Textarea
          id="course-desc"
          name="description"
          rows={4}
          placeholder="توضیح کوتاهی درباره محتوای دوره…"
        />
      </div>

      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-slate-50/70 px-4 py-3">
        <Checkbox name="isActive" value="on" defaultChecked />
        <span className="text-sm font-semibold text-slate-700">دوره فعال باشد</span>
      </label>

      {error ? <FieldError message={error} /> : null}

      <DialogFooter>
        <Button type="submit" variant="gradient" loading={pending}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
