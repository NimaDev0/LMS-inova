"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import {
  UploadCloud,
  Video,
  Pencil,
  Trash2,
  FileText,
  ExternalLink,
  Download,
  Eye,
  Loader2,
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
import { Input, Textarea, Label, FieldError } from "@/components/ui/inputs";
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import { MaterialTypeBadge } from "@/components/shared/status-badges";
import type { ActionState } from "@/actions/students";
import { addVideoLinkAction, updateMaterialAction, deleteMaterialAction } from "@/actions/materials";
import { formatFileSize, formatJalaliDate } from "@/lib/utils";

export interface MaterialItem {
  id: number;
  title: string;
  description: string;
  /** آپدیت ۱۹ — دسته‌بندی اختیاری جزوه/ویدیو */
  category?: string | null;
  type: string;
  originalFileName: string | null;
  externalUrl: string | null;
  fileSize: number | null;
  mimeType?: string | null;
  createdAt: string;
}

// ---------- فرم بارگذاری فایل ----------

export function MaterialUploadForm({
  sessionId,
  maxMb,
  onUploaded,
}: {
  sessionId: number;
  maxMb: number;
  /** پس از بارگذاری موفق (اختیاری) — مثلاً برای بستن پنجره */
  onUploaded?: () => void;
}) {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError("فایلی انتخاب نشده است.");
      return;
    }
    if (title.trim().length < 2) {
      setError("عنوان فایل را وارد کنید (حداقل ۲ کاراکتر).");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("sessionId", String(sessionId));
      body.append("title", title.trim());
      body.append("description", description.trim());
      body.append("category", category.trim());
      body.append("file", file);

      const res = await fetch("/api/materials", { method: "POST", body });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "بارگذاری فایل ناموفق بود.");
      }
      setTitle("");
      setDescription("");
      setCategory("");
      setFileName(null);
      if (fileRef.current) fileRef.current.value = "";
      setDone(true);
      setTimeout(() => setDone(false), 2500);
      router.refresh();
      onUploaded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره در بارگذاری");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`mat-title-${sessionId}`}>عنوان فایل</Label>
        <Input
          id={`mat-title-${sessionId}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="مثلاً: جزوه جلسه ۱ — متغیرها و انواع داده"
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`mat-desc-${sessionId}`}>توضیحات (اختیاری)</Label>
        <Textarea
          id={`mat-desc-${sessionId}`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          placeholder="توضیح کوتاه برای هنرجو…"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`mat-category-${sessionId}`}>دسته‌بندی (اختیاری)</Label>
        <Input
          id={`mat-category-${sessionId}`}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          maxLength={60}
          placeholder="مثلاً: جزوه، حل تمرین، پروژه"
        />
      </div>

      <div className="space-y-2">
        <Label>فایل آموزشی</Label>
        <label
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
            fileName
              ? "border-violet-300 bg-violet-50/50"
              : "border-slate-300 bg-slate-50/50 hover:border-violet-300 hover:bg-violet-50/30"
          }`}
        >
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            accept=".pdf,.jpg,.jpeg,.png,.docx,.pptx,.zip"
            onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
          />
          {busy ? (
            <Loader2 className="size-6 animate-spin text-violet-500" />
          ) : (
            <UploadCloud className="size-6 text-violet-400" />
          )}
          {fileName ? (
            <span dir="ltr" className="text-sm font-bold text-violet-700">
              {fileName}
            </span>
          ) : (
            <span className="text-sm font-semibold text-slate-500">
              فایل را اینجا رها کنید یا برای انتخاب کلیک کنید
            </span>
          )}
          <span className="text-xs text-slate-400">
            PDF، JPG، PNG، DOCX، PPTX، ZIP — تا {maxMb} مگابایت
          </span>
        </label>
      </div>

      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {done ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">
          فایل با موفقیت بارگذاری و به جلسه اضافه شد.
        </p>
      ) : null}

      <Button type="submit" variant="gradient" className="w-full" loading={busy}>
        <UploadCloud />
        بارگذاری فایل
      </Button>
    </form>
  );
}

// ---------- فرم افزودن لینک ویدیو ----------

export function VideoLinkForm({
  sessionId,
  onSuccess,
}: {
  sessionId: number;
  /** پس از ثبت موفق (اختیاری) — مثلاً برای بستن پنجره */
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const onSuccessRef = React.useRef(onSuccess);
  React.useEffect(() => {
    onSuccessRef.current = onSuccess;
  });
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    addVideoLinkAction,
    null
  );

  React.useEffect(() => {
    if (state?.success) {
      router.refresh();
      onSuccessRef.current?.();
    }
  }, [state, router]);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="sessionId" value={sessionId} />
      <div className="space-y-2">
        <Label htmlFor={`video-title-${sessionId}`}>عنوان ویدیو</Label>
        <Input
          id={`video-title-${sessionId}`}
          name="title"
          placeholder="مثلاً: آموزش عملی پاک‌سازی داده"
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`video-url-${sessionId}`}>نشانی ویدیو</Label>
        <Input
          id={`video-url-${sessionId}`}
          name="url"
          dir="ltr"
          className="text-start"
          placeholder="https://example.com/watch?v=…"
          required
        />
        <p className="text-xs text-slate-400">
          ویدیو مستقیماً بارگذاری نمی‌شود؛ فقط لینک آن (ترجیحاً HTTPS) ثبت می‌گردد.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`video-desc-${sessionId}`}>توضیحات (اختیاری)</Label>
        <Textarea id={`video-desc-${sessionId}`} name="description" rows={2} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`video-category-${sessionId}`}>دسته‌بندی (اختیاری)</Label>
        <Input
          id={`video-category-${sessionId}`}
          name="category"
          maxLength={60}
          placeholder="مثلاً: ویدیوی آموزشی، حل تمرین"
        />
      </div>
      {state?.error ? <FieldError message={state.error} /> : null}
      <Button type="submit" className="w-full" loading={pending}>
        <Video />
        ثبت لینک ویدیو
      </Button>
    </form>
  );
}

// ---------- ویرایش محتوا ----------

export function EditMaterialDialog({
  material,
  trigger,
}: {
  material: MaterialItem;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    updateMaterialAction,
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
          <input type="hidden" name="id" value={material.id} />
          <DialogHeader>
            <DialogTitle>ویرایش محتوا</DialogTitle>
            <DialogDescription>{material.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`mat-edit-title-${material.id}`}>عنوان</Label>
            <Input
              id={`mat-edit-title-${material.id}`}
              name="title"
              defaultValue={material.title}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`mat-edit-desc-${material.id}`}>توضیحات</Label>
            <Textarea
              id={`mat-edit-desc-${material.id}`}
              name="description"
              defaultValue={material.description}
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`mat-edit-category-${material.id}`}>دسته‌بندی</Label>
            <Input
              id={`mat-edit-category-${material.id}`}
              name="category"
              maxLength={60}
              defaultValue={material.category ?? ""}
              placeholder="بدون دسته‌بندی"
            />
          </div>
          {material.type === "VIDEO_LINK" ? (
            <div className="space-y-2">
              <Label htmlFor={`mat-edit-url-${material.id}`}>نشانی ویدیو</Label>
              <Input
                id={`mat-edit-url-${material.id}`}
                name="url"
                dir="ltr"
                className="text-start"
                defaultValue={material.externalUrl ?? ""}
              />
            </div>
          ) : null}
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

// ---------- کارت محتوا ----------

export function MaterialCard({
  material,
  sessionTitle,
}: {
  material: MaterialItem;
  /** در نمای گروه‌محور، عنوان جلسه صاحب این جزوه نمایش داده می‌شود */
  sessionTitle?: string;
}) {
  const isVideo = material.type === "VIDEO_LINK";
  const viewable =
    !isVideo &&
    (material.mimeType?.startsWith("image/") || material.mimeType === "application/pdf");
  return (
    <div className="group flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-soft transition-all hover:border-violet-200">
      <span
        className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${
          isVideo ? "bg-blue-50 text-blue-600" : "bg-violet-50 text-violet-600"
        }`}
      >
        {isVideo ? <Video className="size-5" /> : <FileText className="size-5" />}
      </span>

      <div className="min-w-0 flex-1 basis-40 sm:basis-auto">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="truncate font-bold text-slate-800">{material.title}</h4>
          <MaterialTypeBadge type={material.type} />
          {sessionTitle ? (
            <span className="truncate rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
              {sessionTitle}
            </span>
          ) : null}
          {material.category ? (
            <span className="truncate rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
              {material.category}
            </span>
          ) : null}
        </div>
        {material.description ? (
          <p className="mt-0.5 truncate text-xs text-slate-500">{material.description}</p>
        ) : null}
        <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
          <span>{formatJalaliDate(material.createdAt)}</span>
          {!isVideo && material.fileSize ? <span>{formatFileSize(material.fileSize)}</span> : null}
          {!isVideo && material.originalFileName ? (
            <span dir="ltr" className="max-w-52 truncate">
              {material.originalFileName}
            </span>
          ) : null}
        </div>
      </div>

      <div className="ms-auto flex items-center gap-1">
        {isVideo ? (
          <Button asChild variant="ghost" size="iconSm" title="باز کردن لینک">
            <a href={material.externalUrl ?? "#"} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
            </a>
          </Button>
        ) : (
          <>
            {viewable ? (
              <Button asChild variant="ghost" size="iconSm" title="مشاهده فایل">
                <a
                  href={`/api/files/${material.id}?mode=inline`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Eye />
                </a>
              </Button>
            ) : null}
            <Button asChild variant="ghost" size="iconSm" title="دریافت فایل">
              <a href={`/api/files/${material.id}`}>
                <Download />
              </a>
            </Button>
          </>
        )}
        <EditMaterialDialog
          material={material}
          trigger={
            <Button variant="ghost" size="iconSm" title="ویرایش">
              <Pencil />
            </Button>
          }
        />
        <ConfirmActionButton
          action={deleteMaterialAction.bind(null, material.id)}
          title="حذف محتوا"
          description={
            <>
              محتوای «<b>{material.title}</b>» از جلسه و فضای ذخیره‌سازی حذف می‌شود.
            </>
          }
        >
          <Button
            variant="ghost"
            size="iconSm"
            title="حذف"
            className="text-red-500 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 />
          </Button>
        </ConfirmActionButton>
      </div>
    </div>
  );
}
