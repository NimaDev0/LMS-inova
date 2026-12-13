import { requireUserApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";
import { groupNotificationSchema, firstZodError } from "@/lib/validation";
import { sendGroupNotification } from "@/lib/group-notifications";
import { revalidatePath } from "next/cache";

export const runtime = "nodejs";

/**
 * آپدیت ۲۶ — ارسال اعلان به گروه‌های یک دوره (ادمین: همه، مدرس: گروه‌های خودش)
 * همه محدودیت‌ها سمت سرور اعمال می‌شوند.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  const user = await requireUserApi();
  if (!user) return jsonError("برای ارسال اعلان باید وارد حساب خود شوید.", 401);
  if (user.role !== "ADMIN" && user.role !== "TEACHER") {
    return jsonError("این عملیات فقط برای مدیر و مدرس مجاز است.", 403);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("داده‌های فرم نامعتبر است.", 400);
  }

  const courseId = Number(form.get("courseId"));
  const groupIds = form
    .getAll("groupIds")
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0);
  const parsed = groupNotificationSchema.safeParse({
    courseId,
    groupIds,
    title: String(form.get("title") ?? ""),
    body: String(form.get("body") ?? ""),
    requestId: String(form.get("requestId") ?? ""),
  });
  if (!parsed.success) {
    return jsonError(firstZodError(parsed.error), 400);
  }

  const result = await sendGroupNotification(
    { id: user.id, fullName: user.fullName, role: user.role },
    parsed.data
  );
  if (!result.ok) {
    return jsonError(result.error, result.status);
  }

  revalidatePath("/admin/notifications");
  revalidatePath("/teacher/notifications");
  revalidatePath("/dashboard/notifications");

  return Response.json(
    {
      ok: true,
      recipients: result.recipients,
      groups: result.groups,
      message: `اعلان برای ${result.recipients} هنرجو در ${result.groups} گروه ارسال شد.`,
    },
    { status: 201 }
  );
}
