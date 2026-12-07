import { Badge } from "@/components/ui/badge";
import { CheckCircle2, XCircle } from "lucide-react";

/** نشان وضعیت حساب */
export function ActiveBadge({ isActive }: { isActive: boolean }) {
  return isActive ? (
    <Badge variant="success">
      <CheckCircle2 />
      فعال
    </Badge>
  ) : (
    <Badge variant="destructive">
      <XCircle />
      غیرفعال
    </Badge>
  );
}

/** نشان نوع محتوای آموزشی */
export function MaterialTypeBadge({ type }: { type: string }) {
  return type === "VIDEO_LINK" ? (
    <Badge variant="info">لینک ویدیو</Badge>
  ) : (
    <Badge variant="outline">فایل</Badge>
  );
}
