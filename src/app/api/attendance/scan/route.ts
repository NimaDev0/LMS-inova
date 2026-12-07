import { requireUserApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";
import { recordQrAttendance } from "@/lib/attendance";

export const runtime = "nodejs";

/**
 * ثبت حضور هنرجو با توکن QR جلسه
 * - فقط هنرجوی واردشده
 * - عضویت دوره و اعتبار توکن به‌صورت کامل سمت سرور بررسی می‌شود
 * - محدودیت نرخ درخواست برای جلوگیری از حمله حدس توکن
 */
export async function POST(request: Request) {
  const user = await requireUserApi();
  if (!user) {
    return jsonError("برای ثبت حضور باید وارد حساب خود شوید.", 401);
  }
  if (user.role !== "STUDENT") {
    return jsonError("فقط هنرجویان می‌توانند حضور خود را با QR ثبت کنند.", 403);
  }
  if (!isSameOrigin(request)) {
    return jsonError("درخواست غیرمجاز است.", 403);
  }

  let body: { token?: unknown };
  try {
    body = (await request.json()) as { token?: unknown };
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token || token.length > 200) {
    return jsonError("کد QR معتبر نیست.", 400);
  }

  const result = await recordQrAttendance(user, token);
  const status = result.ok ? 200 : result.code === "RATE_LIMITED" ? 429 : 200;

  return Response.json(result, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
