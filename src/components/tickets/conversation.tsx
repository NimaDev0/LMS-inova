import { FileText, Download, GraduationCap, ShieldCheck, UserRound } from "lucide-react";
import { formatJalaliDateTime, formatFileSize } from "@/lib/utils";
import { EXTENSION_LABELS, getFileExtension, ROLE_LABELS } from "@/lib/validation";
import { cn } from "@/lib/utils";

export interface TicketMessageView {
  id: number;
  senderName: string;
  senderRole: string;
  messageBody: string;
  createdAt: string;
  attachments: {
    id: number;
    originalName: string;
    mimeType: string;
    fileSize: number;
    createdAt: string;
  }[];
}

/** آیکون نقش فرستنده */
function RoleIcon({ role }: { role: string }) {
  if (role === "ADMIN") return <ShieldCheck className="size-4" />;
  if (role === "TEACHER") return <UserRound className="size-4" />;
  return <GraduationCap className="size-4" />;
}

const ROLE_STYLES: Record<string, { box: string; icon: string }> = {
  ADMIN: { box: "border-emerald-200 bg-emerald-50/50", icon: "bg-emerald-100 text-emerald-700" },
  TEACHER: { box: "border-blue-200 bg-blue-50/50", icon: "bg-blue-100 text-blue-700" },
  STUDENT: { box: "border-violet-200 bg-violet-50/50", icon: "bg-violet-100 text-violet-700" },
};

/** فهرست پیوست‌های یک پیام — با دانلود و پیش‌نمایش تصویر */
function Attachments({
  attachments,
}: {
  attachments: TicketMessageView["attachments"];
}) {
  if (attachments.length === 0) return null;

  const images = attachments.filter((a) => a.mimeType.startsWith("image/"));
  const others = attachments.filter((a) => !a.mimeType.startsWith("image/"));

  return (
    <div className="mt-3 space-y-3 border-t border-border/60 pt-3">
      {images.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {images.map((img) => (
            <a
              key={img.id}
              href={`/api/ticket-attachments/${img.id}?mode=inline`}
              target="_blank"
              rel="noopener noreferrer"
              title={`مشاهده ${img.originalName}`}
              className="block overflow-hidden rounded-lg border border-border bg-card transition-all hover:border-violet-300 hover:shadow-soft"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/ticket-attachments/${img.id}?mode=inline`}
                alt={img.originalName}
                className="size-24 object-cover"
              />
            </a>
          ))}
        </div>
      ) : null}

      {others.length > 0 ? (
        <ul className="space-y-1.5">
          {others.map((file) => {
            const ext = getFileExtension(file.originalName);
            return (
              <li key={file.id}>
                <a
                  href={`/api/ticket-attachments/${file.id}`}
                  className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:border-violet-300 hover:bg-accent/60"
                >
                  <span className="flex size-9 shrink-0 flex-col items-center justify-center rounded-lg bg-violet-50 text-violet-600">
                    <FileText className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span dir="ltr" className="block truncate text-start text-sm font-bold text-slate-700">
                      {file.originalName}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-400">
                      {EXTENSION_LABELS[ext] ?? "فایل"} · {formatFileSize(file.fileSize)} ·{" "}
                      {formatJalaliDateTime(file.createdAt)}
                    </span>
                  </span>
                  <Download className="size-4 shrink-0 text-slate-400" />
                </a>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * پیام‌های تیکت — نمایش پیام‌ها و پیوست‌ها به‌ترتیب زمانی
 * (اشتراکی بین پنل هنرجو، مدرس و ادمین)
 */
export function TicketConversation({
  messages,
}: {
  messages: TicketMessageView[];
}) {
  return (
    <div className="space-y-4">
      {messages.map((message) => {
        const style = ROLE_STYLES[message.senderRole] ?? ROLE_STYLES.STUDENT;
        return (
          <article
            key={message.id}
            className={cn("rounded-xl border p-4 shadow-soft", style.box)}
          >
            <header className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "flex size-8 items-center justify-center rounded-full",
                  style.icon
                )}
              >
                <RoleIcon role={message.senderRole} />
              </span>
              <span className="text-sm font-bold text-slate-800">{message.senderName}</span>
              <span className="rounded-full bg-card/80 px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
                {ROLE_LABELS[message.senderRole] ?? message.senderRole}
              </span>
              <span className="ms-auto text-[11px] font-medium text-slate-400">
                {formatJalaliDateTime(message.createdAt)}
              </span>
            </header>

            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">
              {message.messageBody}
            </p>

            <Attachments attachments={message.attachments} />
          </article>
        );
      })}
    </div>
  );
}
