import { Crown, Medal, Trophy } from "lucide-react";
import { cn, faNumber } from "@/lib/utils";
import { RankBadge } from "@/components/gamification/rank-badge";

export interface LeaderRowView {
  studentId: number;
  studentName: string;
  score: number;
  rank: number;
  rankTitle: string;
}

/** جدول پنج نفر برتر — فقط همین پنج نفر به‌صورت عمومی نمایش داده می‌شوند */
export function LeaderboardCard({
  title,
  subtitle,
  rows,
  currentStudentId,
  emptyText = "هنوز امتیازی در این جدول ثبت نشده است.",
}: {
  title: string;
  subtitle?: string;
  rows: LeaderRowView[];
  currentStudentId?: number | null;
  emptyText?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Trophy className="size-4 text-amber-500" />
            {title}
          </h3>
          {subtitle ? <p className="mt-1 text-xs text-slate-400">{subtitle}</p> : null}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-3 py-6 text-center text-xs text-slate-400">
          {emptyText}
        </p>
      ) : (
        <ol className="space-y-2">
          {rows.map((row) => {
            const isMe = currentStudentId === row.studentId;
            return (
              <li
                key={row.studentId}
                className={cn(
                  "flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                  isMe
                    ? "border-violet-200 bg-violet-50/70"
                    : "border-transparent bg-slate-50/60"
                )}
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold",
                    row.rank === 1
                      ? "bg-amber-100 text-amber-700"
                      : row.rank === 2
                        ? "bg-slate-200 text-slate-600"
                        : row.rank === 3
                          ? "bg-orange-100 text-orange-700 dark:bg-amber-50 dark:text-amber-700"
                          : "bg-card text-muted-foreground ring-1 ring-border"
                  )}
                >
                  {row.rank === 1 ? <Crown className="size-3.5" /> : faNumber(row.rank)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-800">
                    {row.studentName}
                    {isMe ? (
                      <span className="ms-1.5 text-[10px] font-bold text-violet-500">(شما)</span>
                    ) : null}
                  </p>
                  <div className="mt-0.5">
                    <RankBadge title={row.rankTitle} size="sm" />
                  </div>
                </div>
                <div className="text-left">
                  <span className="text-sm font-extrabold tabular-nums text-slate-900">
                    {faNumber(row.score)}
                  </span>
                  <span className="ms-1 text-[10px] font-medium text-slate-400">امتیاز</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-3 flex items-center gap-1 text-[10px] text-slate-400">
        <Medal className="size-3" />
        برای امتیازهای برابر: رسیدن زودتر به امتیاز، ملاک برتری است.
      </p>
    </div>
  );
}
