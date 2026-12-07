import { Download, FileText, Image as ImageIcon, Paperclip } from "lucide-react";
import { formatFileSize } from "@/lib/utils";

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
    <ul className={compact ? "flex flex-wrap gap-1.5" : "space-y-2"}>
      {items.map((item) => {
        const isImage = item.mimeType.startsWith("image/");
        const isPdf = item.mimeType === "application/pdf";
        const preview = isImage || isPdf;
        return (
          <li key={item.id}>
            <a
              href={`${hrefBase}/${item.id}${preview ? "?mode=inline" : ""}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-2 rounded-lg border border-border bg-slate-50/60 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-violet-200 hover:bg-violet-50/60 hover:text-violet-700"
            >
              {isImage ? (
                <ImageIcon className="size-3.5 text-blue-500" />
              ) : isPdf ? (
                <FileText className="size-3.5 text-rose-500" />
              ) : (
                <Paperclip className="size-3.5 text-slate-400" />
              )}
              <span dir="ltr" className="max-w-52 truncate">
                {item.originalName}
              </span>
              <span className="text-[10px] font-medium text-slate-400">
                {formatFileSize(item.fileSize)}
              </span>
              <Download className="size-3.5 text-slate-300 transition-colors group-hover:text-violet-500" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
