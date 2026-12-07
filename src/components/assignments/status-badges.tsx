import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Clock, RotateCcw, TimerOff, Timer, Send } from "lucide-react";
import { SUBMISSION_STATUS_LABELS } from "@/lib/validation";

/** وضعیت زمانی تکلیف */
export function AssignmentStateBadge({
  state,
}: {
  state: "UPCOMING" | "OPEN" | "CLOSED";
}) {
  if (state === "UPCOMING") {
    return (
      <Badge variant="info">
        <Timer />
        در انتظار انتشار
      </Badge>
    );
  }
  if (state === "OPEN") {
    return (
      <Badge variant="success">
        <CheckCircle2 />
        فعال
      </Badge>
    );
  }
  return (
    <Badge variant="secondary">
      <TimerOff />
      پایان مهلت
    </Badge>
  );
}

/** وضعیت ارزیابی پاسخ */
export function SubmissionStatusBadge({ status }: { status: string }) {
  if (status === "EVALUATED") {
    return (
      <Badge variant="success">
        <CheckCircle2 />
        {SUBMISSION_STATUS_LABELS.EVALUATED}
      </Badge>
    );
  }
  if (status === "NEEDS_REVISION") {
    return (
      <Badge variant="warning">
        <RotateCcw />
        {SUBMISSION_STATUS_LABELS.NEEDS_REVISION}
      </Badge>
    );
  }
  return (
    <Badge variant="info">
      <Clock />
      {SUBMISSION_STATUS_LABELS.SUBMITTED}
    </Badge>
  );
}

export function NotSubmittedBadge() {
  return (
    <Badge variant="outline">
      <Send />
      ارسال نشده
    </Badge>
  );
}

export function LateSubmissionBadge() {
  return <Badge variant="destructive">ارسال دیرهنگام</Badge>;
}

/** نمایش امتیاز به شکل «۱۸ از ۲۰» */
export function ScorePill({ score, maxScore }: { score: number; maxScore: number }) {
  return (
    <span className="inline-flex items-baseline gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-xs font-bold text-violet-700">
      <span className="text-sm tabular-nums">{new Intl.NumberFormat("fa-IR").format(score)}</span>
      <span className="text-[10px] font-medium text-violet-400">از {new Intl.NumberFormat("fa-IR").format(maxScore)}</span>
    </span>
  );
}
