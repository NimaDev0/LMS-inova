import { Badge } from "@/components/ui/badge";
import {
  ATTENDANCE_SESSION_STATUS_LABELS,
  ATTENDANCE_STATUS_LABELS,
} from "@/lib/validation";

const STATUS_VARIANTS: Record<string, "success" | "destructive" | "warning" | "info" | "outline"> = {
  PRESENT: "success",
  ABSENT: "destructive",
  LATE: "warning",
  EXCUSED: "info",
  UNRECORDED: "outline",
};

const SESSION_VARIANTS: Record<string, "success" | "warning" | "outline"> = {
  ACTIVE: "success",
  COMPLETED: "outline",
  SCHEDULED: "warning",
};

/** نشان وضعیت حضور هنرجو */
export function AttendanceStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={STATUS_VARIANTS[status] ?? "outline"}>
      {ATTENDANCE_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

/** نشان وضعیت جلسه (برنامه‌ریزی‌شده / در حال برگزاری / پایان‌یافته) */
export function AttendanceSessionStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={SESSION_VARIANTS[status] ?? "outline"}>
      {ATTENDANCE_SESSION_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}
