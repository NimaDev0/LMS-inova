import { CheckCircle2, Clock, RotateCcw, Star } from "lucide-react";
import { AttachmentList, type AttachmentItem } from "@/components/assignments/attachments";
import { LateSubmissionBadge, ScorePill } from "@/components/assignments/status-badges";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export interface EvaluationView {
  id: number;
  score: number;
  maxScore: number;
  feedback: string;
  decision: string;
  reason: string;
  evaluatorName: string;
  evaluatedAt: Date;
  attachments: AttachmentItem[];
}

export interface VersionView {
  id: number;
  versionNo: number;
  note: string;
  submittedAt: Date;
  isLate: boolean;
  attachments: AttachmentItem[];
  evaluations: EvaluationView[];
}

/** تاریخچه کامل نسخه‌های پاسخ و ارزیابی‌ها — هیچ نسخه‌ای حذف نمی‌شود */
export function SubmissionHistory({
  versions,
  showEvaluations = true,
}: {
  versions: VersionView[];
  showEvaluations?: boolean;
}) {
  if (versions.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center text-xs text-slate-400">
        هنوز پاسخی ارسال نشده است.
      </p>
    );
  }

  return (
    <ol className="relative min-w-0 space-y-4 ps-5">
      <span
        className="absolute inset-y-1 start-[9px] w-px bg-gradient-to-b from-violet-200 via-slate-200 to-transparent"
        aria-hidden="true"
      />
      {versions.map((version) => (
        <li key={version.id} className="relative min-w-0">
          <span
            className="absolute -start-[6px] top-3 size-2.5 rounded-full border-2 border-card bg-violet-500 shadow-sm"
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-3 rounded-xl border border-border bg-card p-3 shadow-soft sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-bold text-violet-700">
                  نسخه {faNumber(version.versionNo)}
                </span>
                {version.isLate ? <LateSubmissionBadge /> : null}
              </div>
              <span className="flex items-center gap-1 text-[11px] text-slate-400">
                <Clock className="size-3 shrink-0" />
                {formatJalaliDateTime(version.submittedAt)}
              </span>
            </div>

            {version.note ? (
              <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
                {version.note}
              </p>
            ) : null}

            <AttachmentList
              items={version.attachments}
              hrefBase="/api/submission-attachments"
              emptyText="فایلی برای این نسخه ثبت نشده است."
            />

            {showEvaluations && version.evaluations.length > 0 ? (
              <div className="min-w-0 space-y-2 border-t border-dashed border-border pt-3">
                {version.evaluations.map((evaluation) => (
                  <div
                    key={evaluation.id}
                    className="min-w-0 space-y-2 rounded-lg bg-slate-50/80 px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={
                          evaluation.decision === "APPROVED"
                            ? "flex items-center gap-1 text-[11px] font-bold text-emerald-600"
                            : "flex items-center gap-1 text-[11px] font-bold text-amber-600"
                        }
                      >
                        {evaluation.decision === "APPROVED" ? (
                          <>
                            <CheckCircle2 className="size-3.5 shrink-0" />
                            ارزیابی تأییدشده
                          </>
                        ) : (
                          <>
                            <RotateCcw className="size-3.5 shrink-0" />
                            درخواست اصلاح
                          </>
                        )}
                      </span>
                      {evaluation.decision === "APPROVED" ? (
                        <ScorePill score={evaluation.score} maxScore={evaluation.maxScore} />
                      ) : null}
                    </div>

                    {evaluation.feedback ? (
                      <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600">
                        <Star className="me-1 inline size-3 text-amber-400" />
                        {evaluation.feedback}
                      </p>
                    ) : null}

                    {evaluation.reason ? (
                      <p className="break-words text-[11px] text-slate-400">
                        علت اصلاح: {evaluation.reason}
                      </p>
                    ) : null}

                    {evaluation.attachments.length > 0 ? (
                      <AttachmentList
                        items={evaluation.attachments}
                        hrefBase="/api/evaluation-attachments"
                        compact
                        emptyText=""
                      />
                    ) : null}

                    <p className="break-words text-[10px] text-slate-400">
                      {evaluation.evaluatorName} — {formatJalaliDateTime(evaluation.evaluatedAt)}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
