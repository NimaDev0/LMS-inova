import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";
import {
  applyCompetitionJudgment,
  canManageCompetition,
} from "@/lib/competitions";
import { firstZodError, competitionJudgmentSchema } from "@/lib/validation";

export const runtime = "nodejs";

/**
 * ثبت یا اصلاح داوری دستی یک پاسخ.
 * فقط ادمین یا برگزارکننده همان مسابقه.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireUserApi();
  if (!user) return jsonError("برای داوری باید وارد حساب خود شوید.", 401);
  if (user.role !== "ADMIN" && user.role !== "TEACHER") {
    return jsonError("داوری فقط برای مدیر یا مدرس مجاز است.", 403);
  }
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  const { id } = await params;
  const competitionId = Number(id);
  if (!Number.isInteger(competitionId) || competitionId <= 0) {
    return jsonError("شناسه مسابقه نامعتبر است.", 400);
  }

  const competition = await db.competition.findUnique({
    where: { id: competitionId },
    select: { id: true, organizerId: true, createdById: true },
  });
  if (!competition) return jsonError("مسابقه پیدا نشد.", 404);
  if (!canManageCompetition(user, competition)) {
    return jsonError("شما اجازه داوری این مسابقه را ندارید.", 403);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const submissionId = Number(form.get("submissionId"));
  if (!Number.isInteger(submissionId) || submissionId <= 0) {
    return jsonError("شناسه پاسخ نامعتبر است.", 400);
  }

  const parsed = competitionJudgmentSchema.safeParse({
    score: Number(form.get("score")),
    feedback: String(form.get("feedback") ?? "").trim(),
    reason: String(form.get("reason") ?? "").trim(),
  });
  if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);

  const result = await applyCompetitionJudgment({
    competitionId,
    submissionId,
    score: parsed.data.score,
    feedback: parsed.data.feedback ?? "",
    reason: parsed.data.reason ?? "",
    judge: { id: user.id, fullName: user.fullName },
  });

  if (!result.ok) return jsonError(result.error, result.status);

  revalidatePath("/admin/competitions");
  revalidatePath(`/admin/competitions/${competitionId}`);
  revalidatePath("/teacher/competitions");
  revalidatePath(`/teacher/competitions/${competitionId}`);
  revalidatePath("/dashboard/competitions");
  revalidatePath(`/dashboard/competitions/${competitionId}`);
  revalidatePath("/dashboard/progress");

  return Response.json({ ok: true, judgmentId: result.judgmentId });
}
