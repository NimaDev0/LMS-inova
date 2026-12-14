/**
 * موتور ارزیابی و امتیازدهی — تمام عملیات حساس تراکنشی انجام می‌شود.
 *
 * تضمین‌ها:
 *  - امتیاز بیشتر از سقف تکلیف پذیرفته نمی‌شود (اعتبارسنجی سمت سرور).
 *  - برای هر (هنرجو، تکلیف) فقط یک رکورد StudentScore وجود دارد → امتیاز تکراری ممکن نیست.
 *  - هر تغییر در ScoreHistory ثبت می‌شود و مقدار قبلی حفظ می‌گردد.
 *  - امتیاز بر اساس ماه ارسال هنرجو (submittedAt نسخه) به ماه نسبت داده می‌شود.
 */
import { db } from "@/lib/db";
import { monthKeyOf } from "@/lib/validation";
import { notify, NOTIFICATION_TYPES, type NotificationInput } from "@/lib/notifications";
import { writeAudit, type AuditActor } from "@/lib/audit";
import {
  awardEligibleBadges,
  invalidateGamificationCaches,
  rebuildMonthlyLeaderboards,
  syncCourseTopBadges,
} from "@/lib/gamification";

export interface PreparedAttachment {
  originalName: string;
  storedName: string;
  filePath: string;
  mimeType: string;
  fileSize: number;
}

export interface ApplyEvaluationInput {
  submissionId: number;
  score: number;
  feedback: string;
  decision: "APPROVED" | "RETURNED";
  reason?: string;
  evaluator: { id: number; fullName: string };
  attachments?: PreparedAttachment[];
}

export type ApplyEvaluationResult =
  | {
      ok: true;
      studentId: number;
      courseId: number;
      assignmentId: number;
      monthKey: string;
      evaluationId: number;
    }
  | { ok: false; error: string; status: number };

/** ثبت ارزیابی مدرس/ادمین و به‌روزرسانی امتیاز قطعی */
export async function applyEvaluation(
  input: ApplyEvaluationInput
): Promise<ApplyEvaluationResult> {
  // اعلان‌ها بیرون از تراکنش ارسال می‌شوند تا قفل نوشتن SQLite ایجاد نشود
  let pendingNotification: NotificationInput | null = null;
  try {
    const result = await db.$transaction(async (tx) => {
      const submission = await tx.submission.findUnique({
        where: { id: input.submissionId },
        include: {
          assignment: {
            select: {
              id: true,
              title: true,
              courseId: true,
              groupId: true,
              maxScore: true,
              isArchived: true,
              scoresExcluded: true,
            },
          },
          student: { select: { id: true, fullName: true } },
          versions: { orderBy: { versionNo: "desc" }, take: 1 },
        },
      });

      if (!submission) {
        return { ok: false as const, error: "پاسخ موردنظر پیدا نشد.", status: 404 };
      }
      const latestVersion = submission.versions[0];
      if (!latestVersion) {
        return { ok: false as const, error: "نسخه‌ای برای این پاسخ ثبت نشده است.", status: 400 };
      }
      if (input.score > submission.assignment.maxScore) {
        return {
          ok: false as const,
          error: `امتیاز نمی‌تواند بیشتر از سقف تکلیف (${submission.assignment.maxScore}) باشد.`,
          status: 400,
        };
      }
      if (input.score < 0) {
        return { ok: false as const, error: "امتیاز نمی‌تواند منفی باشد.", status: 400 };
      }

      const previousEvaluation = await tx.submissionEvaluation.findFirst({
        where: { submissionId: submission.id },
        orderBy: { evaluatedAt: "desc" },
      });
      const previousScore = await tx.studentScore.findUnique({
        where: {
          studentId_assignmentId: {
            studentId: submission.studentId,
            assignmentId: submission.assignmentId,
          },
        },
      });

      const evaluation = await tx.submissionEvaluation.create({
        data: {
          submissionId: submission.id,
          versionId: latestVersion.id,
          score: input.score,
          maxScore: submission.assignment.maxScore,
          feedback: input.feedback,
          decision: input.decision,
          reason: input.reason ?? "",
          evaluatorId: input.evaluator.id,
          evaluatorName: input.evaluator.fullName,
        },
      });

      if (input.attachments && input.attachments.length > 0) {
        await tx.evaluationAttachment.createMany({
          data: input.attachments.map((file) => ({
            evaluationId: evaluation.id,
            originalName: file.originalName,
            storedName: file.storedName,
            filePath: file.filePath,
            mimeType: file.mimeType,
            fileSize: file.fileSize,
          })),
        });
      }

      const monthKey = monthKeyOf(latestVersion.submittedAt);

      if (input.decision === "APPROVED") {
        const isActive = !(submission.assignment.isArchived && submission.assignment.scoresExcluded);

        await tx.studentScore.upsert({
          where: {
            studentId_assignmentId: {
              studentId: submission.studentId,
              assignmentId: submission.assignmentId,
            },
          },
          create: {
            studentId: submission.studentId,
            courseId: submission.assignment.courseId,
            groupId: submission.assignment.groupId,
            assignmentId: submission.assignmentId,
            submissionId: submission.id,
            evaluationId: evaluation.id,
            score: input.score,
            maxScore: submission.assignment.maxScore,
            monthKey,
            submittedAt: latestVersion.submittedAt,
            evaluatedAt: new Date(),
            isActive,
          },
          update: {
            submissionId: submission.id,
            evaluationId: evaluation.id,
            score: input.score,
            maxScore: submission.assignment.maxScore,
            monthKey,
            submittedAt: latestVersion.submittedAt,
            evaluatedAt: new Date(),
            isActive,
          },
        });

        await tx.scoreHistory.create({
          data: {
            studentId: submission.studentId,
            courseId: submission.assignment.courseId,
            groupId: submission.assignment.groupId,
            assignmentId: submission.assignmentId,
            previousScore: previousScore?.score ?? null,
            newScore: input.score,
            previousFeedback: previousEvaluation?.feedback ?? null,
            newFeedback: input.feedback,
            action: previousScore ? "ADJUST" : "EVALUATE",
            reason: input.reason ?? "",
            evaluatorId: input.evaluator.id,
            evaluatorName: input.evaluator.fullName,
          },
        });

        await tx.submission.update({
          where: { id: submission.id },
          data: { status: "EVALUATED" },
        });

        pendingNotification = {
          userId: submission.studentId,
          type: NOTIFICATION_TYPES.ASSIGNMENT_EVALUATED,
          title: `تکلیف «${submission.assignment.title}» ارزیابی شد`,
          body: `امتیاز شما: ${input.score} از ${submission.assignment.maxScore}`,
          href: `/dashboard/assignments/${submission.assignmentId}`,
          dedupeKey: `notif:eval:${evaluation.id}:score`,
        };
      } else {
        await tx.submission.update({
          where: { id: submission.id },
          data: { status: "NEEDS_REVISION" },
        });

        pendingNotification = {
          userId: submission.studentId,
          type: NOTIFICATION_TYPES.REVISION_REQUESTED,
          title: `درخواست اصلاح تکلیف «${submission.assignment.title}»`,
          body: input.feedback || "مدرس درخواست ارسال نسخه اصلاح‌شده دارد.",
          href: `/dashboard/assignments/${submission.assignmentId}`,
          dedupeKey: `notif:eval:${evaluation.id}:revision`,
        };
      }

      return {
        ok: true as const,
        studentId: submission.studentId,
        courseId: submission.assignment.courseId,
        assignmentId: submission.assignmentId,
        monthKey,
        evaluationId: evaluation.id,
      };
    });

    if (result.ok) {
      // آپدیت ۱۲ — رتبه‌ها پس از هر ارزیابی فوراً از داده تازه محاسبه می‌شوند
      invalidateGamificationCaches();
      if (pendingNotification) await notify(pendingNotification);
    }
    return result;
  } catch (error) {
    console.error("[scoring:evaluate]", error instanceof Error ? error.message : error);
    return { ok: false, error: "ثبت ارزیابی ناموفق بود. لطفاً دوباره تلاش کنید.", status: 500 };
  }
}

/** پردازش‌های پس از ارزیابی: مقام، Badge و جدول‌های ماهانه */
export async function afterEvaluationEffects(params: {
  studentId: number;
  courseId: number;
  monthKey: string;
}): Promise<void> {
  try {
    await awardEligibleBadges(params.studentId);
    await rebuildMonthlyLeaderboards(params.monthKey);
    await syncCourseTopBadges(params.courseId);
  } catch (error) {
    console.error("[scoring:effects]", error instanceof Error ? error.message : error);
  }
}

/** اصلاح امتیاز ثبت‌شده توسط ادمین (با ثبت علت و تاریخچه) */
export async function adjustStudentScore(input: {
  studentScoreId: number;
  score: number;
  reason: string;
  actor: AuditActor;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const scoreRow = await db.studentScore.findUnique({
    where: { id: input.studentScoreId },
    include: {
      assignment: { select: { title: true, maxScore: true, courseId: true, groupId: true, isArchived: true } },
    },
  });
  if (!scoreRow) return { ok: false, error: "رکورد امتیاز پیدا نشد." };
  if (input.score > scoreRow.maxScore) {
    return { ok: false, error: `امتیاز نمی‌تواند بیشتر از سقف تکلیف (${scoreRow.maxScore}) باشد.` };
  }
  if (input.score < 0) return { ok: false, error: "امتیاز نمی‌تواند منفی باشد." };

  try {
    // آخرین ارزیابی و نسخه پاسخ برای ثبت اصلاح به‌عنوان یک ارزیابی معتبر
    const latestEvaluation = await db.submissionEvaluation.findFirst({
      where: { submissionId: scoreRow.submissionId ?? -1 },
      orderBy: { evaluatedAt: "desc" },
    });
    const latestVersion = scoreRow.submissionId
      ? await db.submissionVersion.findFirst({
          where: { submissionId: scoreRow.submissionId },
          orderBy: { versionNo: "desc" },
          select: { id: true, submittedAt: true },
        })
      : null;

    const monthKey = latestVersion ? monthKeyOf(latestVersion.submittedAt) : scoreRow.monthKey;

    await db.$transaction(async (tx) => {
      // اصلاح ادمین به‌صورت ارزیابی جدید ثبت می‌شود تا در بازسازی داده‌ها گم نشود
      let evaluationId = scoreRow.evaluationId;
      if (latestVersion) {
        const evaluation = await tx.submissionEvaluation.create({
          data: {
            submissionId: scoreRow.submissionId as number,
            versionId: latestVersion.id,
            score: input.score,
            maxScore: scoreRow.maxScore,
            feedback: latestEvaluation?.feedback ?? "",
            decision: "APPROVED",
            reason: input.reason,
            evaluatorId: input.actor.id,
            evaluatorName: input.actor.fullName,
          },
        });
        evaluationId = evaluation.id;
      }

      await tx.studentScore.update({
        where: { id: scoreRow.id },
        data: {
          score: input.score,
          evaluationId,
          monthKey,
          evaluatedAt: new Date(),
        },
      });
      await tx.scoreHistory.create({
        data: {
          studentId: scoreRow.studentId,
          courseId: scoreRow.courseId,
          groupId: scoreRow.assignment.groupId,
          assignmentId: scoreRow.assignmentId,
          previousScore: scoreRow.score,
          newScore: input.score,
          previousFeedback: latestEvaluation?.feedback ?? null,
          newFeedback: latestEvaluation?.feedback ?? null,
          action: "ADJUST",
          reason: input.reason,
          evaluatorId: input.actor.id,
          evaluatorName: input.actor.fullName,
        },
      });
    });

    invalidateGamificationCaches();

    await notify({
      userId: scoreRow.studentId,
      type: NOTIFICATION_TYPES.SCORE_RECORDED,
      title: `امتیاز تکلیف «${scoreRow.assignment.title}» به‌روزرسانی شد`,
      body: `امتیاز جدید: ${input.score} از ${scoreRow.maxScore}`,
      href: `/dashboard/assignments/${scoreRow.assignmentId}`,
    });

    await writeAudit({
      actor: input.actor,
      action: "SCORE_ADJUSTED",
      entityType: "StudentScore",
      entityId: scoreRow.id,
      details: {
        assignment: scoreRow.assignment.title,
        previous: scoreRow.score,
        next: input.score,
        reason: input.reason,
      },
    });

    await awardEligibleBadges(scoreRow.studentId);
    await rebuildMonthlyLeaderboards(scoreRow.monthKey);
    await syncCourseTopBadges(scoreRow.courseId);
    return { ok: true };
  } catch (error) {
    console.error("[scoring:adjust]", error instanceof Error ? error.message : error);
    return { ok: false, error: "اصلاح امتیاز ناموفق بود." };
  }
}

/** خارج/داخل کردن امتیازهای یک تکلیف از محاسبات (هنگام حذف) */
export async function setAssignmentScoresExcluded(input: {
  assignmentId: number;
  exclude: boolean;
  actor: AuditActor;
}): Promise<void> {
  const assignment = await db.assignment.findUnique({
    where: { id: input.assignmentId },
    select: { id: true, title: true, courseId: true, groupId: true },
  });
  if (!assignment) return;

  const scores = await db.studentScore.findMany({
    where: { assignmentId: assignment.id },
    select: {
      id: true,
      studentId: true,
      courseId: true,
      groupId: true,
      score: true,
      monthKey: true,
    },
  });

  await db.$transaction([
    db.assignment.update({
      where: { id: assignment.id },
      data: { scoresExcluded: input.exclude },
    }),
    db.studentScore.updateMany({
      where: { assignmentId: assignment.id },
      data: { isActive: !input.exclude },
    }),
    ...scores.map((score) =>
      db.scoreHistory.create({
        data: {
          studentId: score.studentId,
          courseId: score.courseId,
          groupId: score.groupId ?? assignment.groupId,
          assignmentId: assignment.id,
          previousScore: score.score,
          newScore: input.exclude ? null : score.score,
          action: input.exclude ? "EXCLUDE" : "RESTORE",
          reason: input.exclude
            ? "خروج امتیاز تکلیف از محاسبات توسط مدیر"
            : "بازگشت امتیاز تکلیف به محاسبات توسط مدیر",
          evaluatorId: input.actor.id,
          evaluatorName: input.actor.fullName,
        },
      })
    ),
  ]);

  invalidateGamificationCaches();

  await writeAudit({
    actor: input.actor,
    action: input.exclude ? "ASSIGNMENT_SCORES_EXCLUDED" : "ASSIGNMENT_SCORES_RESTORED",
    entityType: "Assignment",
    entityId: assignment.id,
    details: { title: assignment.title, affectedStudents: scores.length },
  });

  const months = Array.from(new Set(scores.map((s) => s.monthKey)));
  const students = Array.from(new Set(scores.map((s) => s.studentId)));
  for (const monthKey of months) await rebuildMonthlyLeaderboards(monthKey);
  for (const studentId of students) await awardEligibleBadges(studentId);
  await syncCourseTopBadges(assignment.courseId);
}

/**
 * بازسازی کامل امتیازها از روی سوابق معتبر (آخرین ارزیابی APPROVED هر پاسخ).
 * در صورت بروز اختلاف در داده‌ها، این تابع منبع حقیقت را دوباره می‌سازد.
 */
export async function recalculateAllScores(actor: AuditActor): Promise<{
  created: number;
  updated: number;
  deactivated: number;
  months: string[];
}> {
  const submissions = await db.submission.findMany({
    include: {
      assignment: {
        select: { id: true, courseId: true, groupId: true, maxScore: true, isArchived: true, scoresExcluded: true },
      },
      evaluations: { orderBy: { evaluatedAt: "desc" } },
      versions: { orderBy: { versionNo: "desc" }, select: { id: true, submittedAt: true } },
      score: true,
    },
  });

  let created = 0;
  let updated = 0;
  let deactivated = 0;
  const monthKeys = new Set<string>();
  const studentIds = new Set<number>();
  const courseIds = new Set<number>();

  for (const submission of submissions) {
    const approved = submission.evaluations.find((e) => e.decision === "APPROVED");
    const existing = submission.score;
    const isActive = !(submission.assignment.isArchived && submission.assignment.scoresExcluded);

    if (!approved) {
      if (existing && existing.isActive) {
        await db.studentScore.update({
          where: { id: existing.id },
          data: { isActive: false },
        });
        await db.scoreHistory.create({
          data: {
            studentId: submission.studentId,
            courseId: submission.assignment.courseId,
            assignmentId: submission.assignmentId,
            previousScore: existing.score,
            newScore: null,
            action: "RECALCULATE",
            reason: "حذف امتیاز بدون ارزیابی معتبر در بازسازی داده‌ها",
            evaluatorId: actor.id,
            evaluatorName: actor.fullName,
          },
        });
        deactivated += 1;
      }
      continue;
    }

    const version =
      submission.versions.find((v) => v.id === approved.versionId) ?? submission.versions[0];
    const submittedAt = version?.submittedAt ?? submission.firstSubmittedAt;
    const monthKey = monthKeyOf(submittedAt);
    monthKeys.add(monthKey);
    studentIds.add(submission.studentId);
    courseIds.add(submission.assignment.courseId);

    const desired = {
      studentId: submission.studentId,
      courseId: submission.assignment.courseId,
      groupId: submission.assignment.groupId,
      assignmentId: submission.assignmentId,
      submissionId: submission.id,
      evaluationId: approved.id,
      score: approved.score,
      maxScore: submission.assignment.maxScore,
      monthKey,
      submittedAt,
      evaluatedAt: approved.evaluatedAt,
      isActive,
    };

    if (!existing) {
      await db.studentScore.create({ data: desired });
      await db.scoreHistory.create({
        data: {
          studentId: submission.studentId,
          courseId: submission.assignment.courseId,
          assignmentId: submission.assignmentId,
          previousScore: null,
          newScore: approved.score,
          action: "RECALCULATE",
          reason: "بازسازی امتیاز از سوابق ارزیابی",
          evaluatorId: actor.id,
          evaluatorName: actor.fullName,
        },
      });
      created += 1;
      continue;
    }

    const changed =
      existing.score !== desired.score ||
      existing.evaluationId !== desired.evaluationId ||
      existing.monthKey !== desired.monthKey ||
      existing.isActive !== desired.isActive;

    if (changed) {
      await db.studentScore.update({ where: { id: existing.id }, data: desired });
      await db.scoreHistory.create({
        data: {
          studentId: submission.studentId,
          courseId: submission.assignment.courseId,
          assignmentId: submission.assignmentId,
          previousScore: existing.score,
          newScore: desired.score,
          action: "RECALCULATE",
          reason: "هم‌سان‌سازی امتیاز با آخرین ارزیابی معتبر",
          evaluatorId: actor.id,
          evaluatorName: actor.fullName,
        },
      });
      updated += 1;
    }
  }

  invalidateGamificationCaches();
  for (const monthKey of monthKeys) await rebuildMonthlyLeaderboards(monthKey);
  for (const studentId of studentIds) await awardEligibleBadges(studentId);
  for (const courseId of courseIds) await syncCourseTopBadges(courseId);

  await writeAudit({
    actor,
    action: "SCORES_RECALCULATED",
    entityType: "StudentScore",
    details: { created, updated, deactivated, months: Array.from(monthKeys) },
  });

  return { created, updated, deactivated, months: Array.from(monthKeys).sort() };
}
