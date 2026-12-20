"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import {
  UploadCloud,
  Video,
  Pencil,
  Trash2,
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
import { SessionMaterialCard } from "@/components/shared/session-material-card";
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
  const [selectedFile, setSelectedFile] = React.useState<{
    name: string;
    size: number;
  } | null>(null);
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
      setSelectedFile(null);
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
    <form onSubmit={handleSubmit} className="min-w-0 space-y-3.5 sm:space-y-4" aria-busy={busy}>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`mat-title-${sessionId}`}>عنوان فایل</Label>
        <Input
          id={`mat-title-${sessionId}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="مثلاً: جزوه جلسه ۱ — متغیرها و انواع داده"
          disabled={busy}
          required
        />
      </div>

      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`mat-desc-${sessionId}`}>توضیحات (اختیاری)</Label>
        <Textarea
          id={`mat-desc-${sessionId}`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          className="min-h-20"
          placeholder="توضیح کوتاه برای هنرجو…"
          disabled={busy}
        />
      </div>

      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`mat-category-${sessionId}`}>دسته‌بندی (اختیاری)</Label>
        <Input
          id={`mat-category-${sessionId}`}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          maxLength={60}
          placeholder="مثلاً: جزوه، حل تمرین، پروژه"
          disabled={busy}
        />
      </div>

      <div className="min-w-0 space-y-1.5">
        <Label>فایل آموزشی</Label>
        <label
          className={`flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-3 py-4 text-center transition-colors focus-within:ring-2 focus-within:ring-ring/40 sm:px-4 sm:py-5 ${
            busy ? "cursor-wait opacity-80" : "cursor-pointer"
          } ${
            selectedFile
              ? "border-violet-300 bg-violet-50/50"
              : "border-slate-300 bg-slate-50/50 hover:border-violet-300 hover:bg-violet-50/30"
          }`}
        >
          <input
            ref={fileRef}
            type="file"
            className="sr-only"
            accept=".pdf,.jpg,.jpeg,.png,.docx,.pptx,.zip"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              setSelectedFile(file ? { name: file.name, size: file.size } : null);
              setError(null);
              setDone(false);
            }}
          />
          {busy ? (
            <Loader2 className="size-5 animate-spin text-violet-500" />
          ) : (
            <UploadCloud className="size-5 text-violet-400" />
          )}
          {selectedFile ? (
            <span className="flex min-w-0 max-w-full flex-col items-center gap-0.5">
              <span
                dir="ltr"
                className="max-w-full text-sm font-bold text-violet-700 [overflow-wrap:anywhere]"
              >
                {selectedFile.name}
              </span>
              <span className="text-xs font-medium text-slate-500">
                {formatFileSize(selectedFile.size)}
              </span>
            </span>
          ) : (
            <span className="text-sm font-semibold text-slate-500">
              فایل را اینجا رها کنید یا برای انتخاب کلیک کنید
            </span>
          )}
          <span className="text-xs leading-relaxed text-slate-400">
            PDF، JPG، PNG، DOCX، PPTX، ZIP — تا {maxMb} مگابایت
          </span>
        </label>
      </div>

      {error ? (
        <p
          className="rounded-lg border border-red-200/70 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 sm:text-sm"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      {done ? (
        <p
          className="rounded-lg border border-emerald-200/70 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 sm:text-sm"
          role="status"
        >
          فایل با موفقیت بارگذاری و به جلسه اضافه شد.
        </p>
      ) : null}

      <Button type="submit" variant="gradient" className="min-h-11 w-full" loading={busy}>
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
    <form action={formAction} className="min-w-0 space-y-3.5 sm:space-y-4" aria-busy={pending}>
      <input type="hidden" name="sessionId" value={sessionId} />
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`video-title-${sessionId}`}>عنوان ویدیو</Label>
        <Input
          id={`video-title-${sessionId}`}
          name="title"
          placeholder="مثلاً: آموزش عملی پاک‌سازی داده"
          disabled={pending}
          required
        />
      </div>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`video-url-${sessionId}`}>نشانی ویدیو</Label>
        <Input
          id={`video-url-${sessionId}`}
          name="url"
          dir="ltr"
          className="text-start"
          placeholder="https://example.com/watch?v=…"
          disabled={pending}
          required
        />
        <p className="text-xs leading-relaxed text-slate-400">
          ویدیو مستقیماً بارگذاری نمی‌شود؛ فقط لینک آن (ترجیحاً HTTPS) ثبت می‌گردد.
        </p>
      </div>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`video-desc-${sessionId}`}>توضیحات (اختیاری)</Label>
        <Textarea
          id={`video-desc-${sessionId}`}
          name="description"
          rows={2}
          className="min-h-20"
          disabled={pending}
        />
      </div>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`video-category-${sessionId}`}>دسته‌بندی (اختیاری)</Label>
        <Input
          id={`video-category-${sessionId}`}
          name="category"
          maxLength={60}
          placeholder="مثلاً: ویدیوی آموزشی، حل تمرین"
          disabled={pending}
        />
      </div>
      {state?.error ? <FieldError message={state.error} /> : null}
      <Button type="submit" className="min-h-11 w-full" loading={pending}>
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
  const extension =
    !isVideo && material.originalFileName?.includes(".")
      ? material.originalFileName.split(".").pop()?.slice(0, 5).toLowerCase() ?? null
      : null;
  const actionClass = "size-10 @md:size-8";

  return (
    <SessionMaterialCard
      kind={isVideo ? "video" : "file"}
      title={material.title}
      description={material.description}
      category={material.category}
      extension={extension}
      badges={
        <>
          <MaterialTypeBadge type={material.type} />
          {sessionTitle ? (
            <span className="max-w-full rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 [overflow-wrap:anywhere]">
              {sessionTitle}
            </span>
          ) : null}
        </>
      }
      meta={
        <>
          <span>{formatJalaliDate(material.createdAt)}</span>
          {!isVideo && material.fileSize ? <span>{formatFileSize(material.fileSize)}</span> : null}
          {!isVideo && material.originalFileName ? (
            <span dir="ltr" className="min-w-0 max-w-full break-all text-start">
              {material.originalFileName}
            </span>
          ) : null}
        </>
      }
      actions={
        <>
          {isVideo ? (
            <Button asChild variant="ghost" size="iconSm" title="باز کردن لینک" className={actionClass}>
              <a href={material.externalUrl ?? "#"} target="_blank" rel="noopener noreferrer">
                <ExternalLink />
              </a>
            </Button>
          ) : (
            <>
              {viewable ? (
                <Button asChild variant="ghost" size="iconSm" title="مشاهده فایل" className={actionClass}>
                  <a
                    href={`/api/files/${material.id}?mode=inline`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Eye />
                  </a>
                </Button>
              ) : null}
              <Button asChild variant="ghost" size="iconSm" title="دریافت فایل" className={actionClass}>
                <a href={`/api/files/${material.id}`}>
                  <Download />
                </a>
              </Button>
            </>
          )}
          <EditMaterialDialog
            material={material}
            trigger={
              <Button variant="ghost" size="iconSm" title="ویرایش" className={actionClass}>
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
              className={`${actionClass} text-red-500 hover:bg-red-50 hover:text-red-600`}
            >
              <Trash2 />
            </Button>
          </ConfirmActionButton>
        </>
      }
    />
  );
}
