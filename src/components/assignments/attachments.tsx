import { Download, FileText, Image as ImageIcon, Paperclip } from "lucide-react";
import { cn, formatFileSize } from "@/lib/utils";

export interface AttachmentItem {
  id: number;
  originalName: string;
  fileSize: number;
  mimeType: string;
}

/** فهرست فایل‌های پیوست با لینک دانلود امن */
export function AttachmentList({
  items,
  hrefBase,
  emptyText = "فایلی پیوست نشده است.",
  compact = false,
}: {
  items: AttachmentItem[];
  hrefBase: string;
  emptyText?: string;
  compact?: boolean;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-slate-400">{emptyText}</p>;
  }

  return (
    <ul className={compact ? "flex min-w-0 flex-wrap gap-1.5" : "min-w-0 space-y-2"}>
      {items.map((item) => {
        const isImage = item.mimeType.startsWith("image/");
        const isPdf = item.mimeType === "application/pdf";
        const preview = isImage || isPdf;
        return (
          <li key={item.id} className="min-w-0 max-w-full">
            <a
              href={`${hrefBase}/${item.id}${preview ? "?mode=inline" : ""}`}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "group flex max-w-full items-center gap-2 rounded-lg border border-border bg-slate-50/60 px-3 text-xs font-semibold text-slate-600 transition-colors hover:border-violet-200 hover:bg-violet-50/60 hover:text-violet-700",
                compact ? "py-1.5" : "min-h-11 py-2 sm:min-h-0"
              )}
            >
              {isImage ? (
                <ImageIcon className="size-3.5 shrink-0 text-blue-500" />
              ) : isPdf ? (
                <FileText className="size-3.5 shrink-0 text-rose-500" />
              ) : (
                <Paperclip className="size-3.5 shrink-0 text-slate-400" />
              )}
              <span dir="ltr" className="min-w-0 flex-1 break-all text-start leading-snug">
                {item.originalName}
              </span>
              <span className="shrink-0 whitespace-nowrap text-[10px] font-medium text-slate-400">
                {formatFileSize(item.fileSize)}
              </span>
              <Download className="size-3.5 shrink-0 text-slate-300 transition-colors group-hover:text-violet-500" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
