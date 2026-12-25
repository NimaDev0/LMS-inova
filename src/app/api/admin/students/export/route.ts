import { requireUserApi } from "@/lib/guards";
import { jsonError } from "@/lib/http";
import { buildStudentsExportXlsx } from "@/lib/students-export";

export const runtime = "nodejs";

/**
 * خروجی Excel همه هنرجویان — فقط ادمین
 *
 * کنترل دسترسی سمت سرور است: بدون ورود → ۴۰۱، مدرس و هنرجو → ۴۰۳.
 * خروجی مستقل از فیلتر، جست‌وجو و صفحه‌بندی صفحه هنرجویان است.
 */
export async function GET() {
  const user = await requireUserApi();
  if (!user) return jsonError("برای دریافت خروجی باید وارد حساب خود شوید.", 401);
  if (user.role !== "ADMIN") {
    return jsonError("شما اجازه دریافت خروجی هنرجویان را ندارید.", 403);
  }

  const buffer = await buildStudentsExportXlsx();
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `inova-students-${stamp}.xlsx`;

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="inova-students-${stamp}.xlsx"; filename*=UTF-8''${encodeURIComponent(
        fileName
      )}`,
      "Cache-Control": "private, no-store",
      "Content-Length": String(buffer.length),
    },
  });
}
