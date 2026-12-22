import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/guards";
import { getAdminAnalytics, parseInterval } from "@/lib/admin-analytics";

export const dynamic = "force-dynamic";

/**
 * تحلیل‌های مدیریتی — فقط ADMIN.
 * - بازه‌ها بر اساس ساعت تهران در سرور اعمال می‌شوند:
 *   روزانه: امروز ۰۰:۰۰ تا ۲۳:۵۹:۵۹ | هفتگی: ۷ روز اخیر شامل امروز | ماهانه: ۳۰ روز اخیر شامل امروز
 * - تجمیع در دیتابیس انجام می‌شود و نتیجه در حافظه پردازش کش می‌شود.
 * - با هر تغییر داده، امضای دیتابیس عوض می‌شود و کش بی‌اعتبار می‌گردد.
 */
export async function GET(request: Request) {
  const admin = await requireAdminApi();
  if (!admin) {
    return NextResponse.json(
      { error: "دسترسی به تحلیل‌های مدیریتی فقط برای مدیر سامانه مجاز است." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const interval = parseInterval(searchParams.get("interval"));
    const payload = await getAdminAnalytics(interval);
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "private, no-store",
        "X-Analytics-Cache": payload.cacheStatus ?? "miss",
      },
    });
  } catch (error) {
    console.error("admin analytics failed", error);
    return NextResponse.json(
      { error: "دریافت تحلیل‌های مدیریتی انجام نشد." },
      { status: 500 }
    );
  }
}
