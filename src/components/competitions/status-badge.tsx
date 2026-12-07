import { Badge } from "@/components/ui/badge";
import { Ban, CheckCircle2, Clock, FileEdit, Timer, Trophy } from "lucide-react";

/** نشان وضعیت مؤثر مسابقه (محاسبه‌شده از ساعت سرور) */
export function CompetitionPhaseBadge({ phase }: { phase: string }) {
  if (phase === "ACTIVE") {
    return (
      <Badge variant="success">
        <Timer />
        در حال برگزاری
      </Badge>
    );
  }
  if (phase === "SCHEDULED") {
    return (
      <Badge variant="info">
        <Clock />
        زمان‌بندی‌شده
      </Badge>
    );
  }
  if (phase === "COMPLETED") {
    return (
      <Badge variant="secondary">
        <CheckCircle2 />
        پایان‌یافته
      </Badge>
    );
  }
  if (phase === "CANCELLED") {
    return (
      <Badge variant="destructive">
        <Ban />
        لغو شده
      </Badge>
    );
  }
  return (
    <Badge variant="outline">
      <FileEdit />
      پیش‌نویس
    </Badge>
  );
}

/** نشان وضعیت داوری پاسخ */
export function CompetitionJudgmentBadge({ status }: { status: string }) {
  if (status === "GRADED") {
    return (
      <Badge variant="success">
        <Trophy />
        داوری‌شده
      </Badge>
    );
  }
  return (
    <Badge variant="warning">
      <Clock />
      در انتظار داوری
    </Badge>
  );
}

/** نمایش امتیاز مسابقه */
export function CompetitionScorePill({
  score,
  maxScore,
}: {
  score: number;
  maxScore: number;
}) {
  return (
    <span className="inline-flex items-baseline gap-1 rounded-full bg-[linear-gradient(135deg,rgba(169,154,255,0.22),rgba(118,87,246,0.16))] px-2.5 py-1 text-xs font-bold text-primary">
      <span className="text-sm tabular-nums">{new Intl.NumberFormat("fa-IR").format(score)}</span>
      <span className="text-[10px] font-medium opacity-70">
        از {new Intl.NumberFormat("fa-IR").format(maxScore)}
      </span>
    </span>
  );
}
