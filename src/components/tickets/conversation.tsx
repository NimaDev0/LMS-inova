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
  ADMIN: {
    box: "border-violet-500/25 bg-violet-500/5",
    icon: "bg-violet-500/15 text-violet-800",
  },
  TEACHER: { box: "border-info/25 bg-info/5", icon: "bg-info/10 text-info" },
  STUDENT: {
    box: "border-emerald-500/25 bg-emerald-500/5",
    icon: "bg-emerald-500/15 text-emerald-800",
  },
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
              className="block overflow-hidden rounded-lg border border-border bg-card transition-all hover:border-primary/45 hover:shadow-soft"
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
                  className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:border-primary/45 hover:bg-accent/60"
                >
                  <span className="flex size-9 shrink-0 flex-col items-center justify-center rounded-lg bg-accent text-primary">
                    <FileText className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span dir="ltr" className="block truncate text-start text-sm font-bold text-secondary-foreground">
                      {file.originalName}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {EXTENSION_LABELS[ext] ?? "فایل"} · {formatFileSize(file.fileSize)} ·{" "}
                      {formatJalaliDateTime(file.createdAt)}
                    </span>
                  </span>
                  <Download className="size-4 shrink-0 text-muted-foreground" />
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
            className={cn("min-w-0 rounded-2xl border p-3 shadow-soft [overflow-wrap:anywhere] sm:p-5", style.box)}
          >
            <header className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-xl",
                  style.icon
                )}
              >
                <RoleIcon role={message.senderRole} />
              </span>
              <span className="text-sm font-bold text-foreground">{message.senderName}</span>
              <span className="rounded-full bg-card px-2 py-0.5 text-xs font-bold text-muted-foreground">
                {ROLE_LABELS[message.senderRole] ?? message.senderRole}
              </span>
              <span className="ms-auto text-xs font-medium text-muted-foreground">
                {formatJalaliDateTime(message.createdAt)}
              </span>
            </header>

            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-secondary-foreground">
              {message.messageBody}
            </p>

            <Attachments attachments={message.attachments} />
          </article>
        );
      })}
    </div>
  );
}
