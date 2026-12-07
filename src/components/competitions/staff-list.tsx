import Link from "next/link";
import { ArrowLeft, CalendarClock, FileText, Pencil, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CompetitionPhaseBadge } from "@/components/competitions/status-badge";
import { COMPETITION_AUDIENCE_LABELS } from "@/lib/validation";
import { excerpt, formatJalaliDateTime, faNumber } from "@/lib/utils";

export interface StaffCompetitionRow {
  id: number;
  title: string;
  description: string;
  audienceType: string;
  status: string;
  isActive: boolean;
  isArchived: boolean;
  startsAt: string;
  endsAt: string;
  phase: string;
  organizerName: string;
  courseTitle: string | null;
  submissionsCount: number;
  participantsCount: number;
}

/** فهرست مسابقات در پنل ادمین و مدرس */
export function CompetitionStaffList({
  rows,
  basePath,
  showOrganizer,
}: {
  rows: StaffCompetitionRow[];
  basePath: string;
  showOrganizer: boolean;
}) {
  if (rows.length === 0) {
    return (
      <Card variant="inset">
        <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
          <FileText className="size-8 text-muted-foreground/60" aria-hidden="true" />
          <p className="text-sm font-bold text-foreground">مسابقه‌ای با این فیلتر یافت نشد</p>
          <p className="text-xs text-muted-foreground">
            برای ساخت مسابقه جدید از دکمه «ایجاد مسابقه» استفاده کنید.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-3">
      {rows.map((row) => (
        <Card key={row.id} className="overflow-hidden">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <CompetitionPhaseBadge phase={row.phase} />
                <Badge variant="outline">
                  {COMPETITION_AUDIENCE_LABELS[row.audienceType] ?? row.audienceType}
                </Badge>
                {row.isArchived ? <Badge variant="secondary">آرشیو</Badge> : null}
              </div>
              <CardTitle className="truncate text-sm">{row.title}</CardTitle>
              <p className="line-clamp-1 text-[11px] text-muted-foreground">
                {excerpt(row.description, 110) || "بدون توضیح"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`${basePath}/${row.id}`}
                className="inline-flex items-center gap-1 rounded-lg bg-surface-inset px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:text-primary"
              >
                مدیریت
                <ArrowLeft className="size-3" />
              </Link>
              <Link
                href={`${basePath}/${row.id}/edit`}
                className="inline-flex items-center gap-1 rounded-lg bg-surface-inset px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:text-primary"
              >
                <Pencil className="size-3" />
                ویرایش
              </Link>
            </div>
          </CardHeader>
          <CardContent className="grid gap-2 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-surface-inset px-2.5 py-2">
              <p className="flex items-center gap-1 text-muted-foreground">
                <CalendarClock className="size-3" aria-hidden="true" />
                زمان برگزاری
              </p>
              <p className="mt-0.5 font-bold text-foreground">
                {formatJalaliDateTime(row.startsAt)} — {formatJalaliDateTime(row.endsAt)}
              </p>
            </div>
            <div className="rounded-xl bg-surface-inset px-2.5 py-2">
              <p className="flex items-center gap-1 text-muted-foreground">
                <Users className="size-3" aria-hidden="true" />
                شرکت‌کنندگان / ارسال‌ها
              </p>
              <p className="mt-0.5 font-bold text-foreground">
                {faNumber(row.participantsCount)} / {faNumber(row.submissionsCount)}
              </p>
            </div>
            <div className="rounded-xl bg-surface-inset px-2.5 py-2">
              <p className="text-muted-foreground">دوره</p>
              <p className="mt-0.5 font-bold text-foreground">{row.courseTitle ?? "—"}</p>
            </div>
            {showOrganizer ? (
              <div className="rounded-xl bg-surface-inset px-2.5 py-2">
                <p className="text-muted-foreground">برگزارکننده</p>
                <p className="mt-0.5 font-bold text-foreground">{row.organizerName}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
