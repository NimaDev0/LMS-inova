import { Crown, Medal, Trophy } from "lucide-react";
import { cn, faNumber, formatJalaliDateTime } from "@/lib/utils";
import type {
  CompetitionLeaderboardEntry,
  CompetitionResultRow,
} from "@/lib/competition-leaderboard";

function Avatar({ src, name }: { src: string | null; name: string }) {
  return (
    <span
      className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-gradient text-xs font-bold text-white"
      aria-hidden="true"
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="size-full object-cover" width={36} height={36} />
      ) : (
        name.trim().charAt(0) || "؟"
      )}
    </span>
  );
}

const MEDAL_TONES = [
  "border-amber-300/70 bg-amber-50/80 dark:bg-amber-500/10",
  "border-slate-300/70 bg-slate-50/80 dark:bg-slate-400/10",
  "border-orange-300/70 bg-orange-50/80 dark:bg-orange-500/10",
];

/** سکوی سه نفر برتر — فقط نمایش بصری؛ منطق امتیازدهی تغییر نمی‌کند */
export function CompetitionPodium({
  rows,
  currentStudentId,
}: {
  rows: CompetitionLeaderboardEntry[];
  currentStudentId?: number | null;
}) {
  const top = rows.slice(0, 3);
  if (top.length === 0) return null;

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {top.map((row, index) => (
        <div
          key={row.studentId}
          className={cn(
            "rounded-2xl border p-4 shadow-soft",
            MEDAL_TONES[index] ?? "border-border bg-card",
            currentStudentId === row.studentId && "ring-2 ring-primary/40"
          )}
        >
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-full text-sm font-extrabold",
                index === 0
                  ? "bg-amber-100 text-amber-700"
                  : index === 1
                    ? "bg-slate-200 text-slate-600"
                    : "bg-orange-100 text-orange-700"
              )}
            >
              {index === 0 ? <Crown className="size-4" /> : faNumber(index + 1)}
            </span>
            <span className="text-[11px] font-bold text-muted-foreground">
              {index === 0 ? "قهرمان" : index === 1 ? "نایب‌قهرمان" : "سوم"}
            </span>
          </div>
          <div className="mt-3 flex items-center gap-2.5">
            <Avatar src={row.avatarUrl} name={row.studentName} />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">{row.studentName}</p>
              <p className="text-[11px] text-muted-foreground">
                {faNumber(row.competitions)} مسابقه · {faNumber(row.wins)} برد
              </p>
            </div>
          </div>
          <p className="mt-3 text-xl font-extrabold tabular-nums text-foreground">
            {faNumber(row.totalScore)}
            <span className="ms-1 text-[11px] font-semibold text-muted-foreground">امتیاز</span>
          </p>
        </div>
      ))}
    </div>
  );
}

function LeaderboardRow({
  row,
  currentStudentId,
}: {
  row: CompetitionLeaderboardEntry;
  currentStudentId?: number | null;
}) {
  const isMe = currentStudentId === row.studentId;
  return (
    <tr className={cn("border-t border-border/60", isMe && "bg-primary/5")}>
      <td className="px-2 py-2 font-extrabold tabular-nums text-foreground">
        {row.rank === 1 ? (
          <Trophy className="size-4 text-amber-500" aria-label="رتبه اول" />
        ) : (
          faNumber(row.rank)
        )}
      </td>
      <td className="px-2 py-2">
        <div className="flex items-center gap-2">
          <Avatar src={row.avatarUrl} name={row.studentName} />
          <span className="truncate font-semibold text-foreground">
            {row.studentName}
            {isMe ? (
              <span className="ms-1.5 text-[10px] font-bold text-primary">(شما)</span>
            ) : null}
          </span>
        </div>
      </td>
      <td className="px-2 py-2 text-center font-extrabold tabular-nums text-foreground">
        {faNumber(row.totalScore)}
      </td>
      <td className="px-2 py-2 text-center tabular-nums text-muted-foreground">
        {faNumber(row.competitions)}
      </td>
      <td className="px-2 py-2 text-center tabular-nums text-muted-foreground">
        {faNumber(row.wins)}
      </td>
    </tr>
  );
}

/** جدول رتبه‌بندی کلی مسابقات */
export function CompetitionLeaderboardTable({
  rows,
  currentStudentId,
  pinnedRow,
  emptyText = "هنوز نتیجه‌ای برای مسابقات ثبت نشده است.",
}: {
  rows: CompetitionLeaderboardEntry[];
  currentStudentId?: number | null;
  /** ردیف هنرجوی فعلی وقتی خارج از بازه نمایش (Top 50) است */
  pinnedRow?: CompetitionLeaderboardEntry | null;
  emptyText?: string;
}) {
  const pinned =
    pinnedRow && !rows.some((row) => row.studentId === pinnedRow.studentId) ? pinnedRow : null;

  if (rows.length === 0) {
    return (
      <p className="rounded-xl bg-surface-inset px-3 py-8 text-center text-xs text-muted-foreground">
        {emptyText}
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[11px] font-bold text-muted-foreground">
            <th className="px-2 py-2 text-start">رتبه</th>
            <th className="px-2 py-2 text-start">هنرجو</th>
            <th className="px-2 py-2 text-center">مجموع امتیاز</th>
            <th className="px-2 py-2 text-center">مسابقات</th>
            <th className="px-2 py-2 text-center">بردها</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <LeaderboardRow key={row.studentId} row={row} currentStudentId={currentStudentId} />
          ))}
          {pinned ? (
            <tr>
              <td colSpan={5} className="px-2 pt-2 text-[10px] font-bold text-primary">
                جایگاه شما (خارج از {faNumber(rows.length)} نفر اول)
              </td>
            </tr>
          ) : null}
          {pinned ? (
            <LeaderboardRow row={pinned} currentStudentId={currentStudentId} />
          ) : null}
        </tbody>
      </table>
      <p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground">
        <Medal className="size-3" aria-hidden="true" />
        در امتیاز برابر: تعداد برد بیشتر، سپس زودترین زمان داوری ملاک برتری است.
      </p>
    </div>
  );
}

function ResultRow({ row }: { row: CompetitionResultRow }) {
  return (
    <tr className="border-t border-border/60">
      <td className="px-2 py-2 font-extrabold tabular-nums text-foreground">
        {faNumber(row.rank)}
      </td>
      <td className="px-2 py-2">
        <div className="flex items-center gap-2">
          <Avatar src={row.avatarUrl} name={row.studentName} />
          <span className="truncate font-semibold text-foreground">{row.studentName}</span>
        </div>
      </td>
      <td className="px-2 py-2 text-center font-bold tabular-nums text-foreground">
        {faNumber(row.score)}
        <span className="text-[11px] font-medium text-muted-foreground">
          {" "}
          / {faNumber(row.maxScore)}
        </span>
      </td>
      <td className="px-2 py-2 text-[11px] text-muted-foreground">
        {formatJalaliDateTime(row.judgedAt)}
      </td>
    </tr>
  );
}

/** جدول نفرات برتر یک مسابقه مشخص */
export function CompetitionResultsTable({
  rows,
  pinnedRow,
}: {
  rows: CompetitionResultRow[];
  /** ردیف هنرجوی فعلی وقتی خارج از بازه نمایش است */
  pinnedRow?: CompetitionResultRow | null;
}) {
  const pinned =
    pinnedRow && !rows.some((row) => row.judgmentId === pinnedRow.judgmentId) ? pinnedRow : null;

  if (rows.length === 0) {
    return (
      <p className="rounded-xl bg-surface-inset px-3 py-6 text-center text-xs text-muted-foreground">
        هنوز نتیجه داوری‌ای برای این مسابقه ثبت نشده است.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[11px] font-bold text-muted-foreground">
            <th className="px-2 py-2 text-start">رتبه</th>
            <th className="px-2 py-2 text-start">هنرجو</th>
            <th className="px-2 py-2 text-center">امتیاز</th>
            <th className="px-2 py-2 text-start">زمان داوری</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <ResultRow key={row.judgmentId} row={row} />
          ))}
          {pinned ? (
            <tr>
              <td colSpan={4} className="px-2 pt-2 text-[10px] font-bold text-primary">
                نتیجهٔ شما (خارج از {faNumber(rows.length)} نفر اول)
              </td>
            </tr>
          ) : null}
          {pinned ? <ResultRow row={pinned} /> : null}
        </tbody>
      </table>
    </div>
  );
}
