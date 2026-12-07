import type { Metadata } from "next";
import { ChartLine } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { AdminAnalytics } from "@/components/analytics/admin-analytics";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تحلیل و آمار" };

export default async function AdminAnalyticsPage() {
  await requireAdmin();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
            <span className="icon-tile size-9 bg-[linear-gradient(140deg,#8f74ff,#4d8dff)] text-white">
              <ChartLine className="size-5" />
            </span>
            تحلیل و آمار سامانه
          </h1>
          <p className="text-sm text-muted-foreground">
            روند ثبت‌نام، تکالیف، حضور و فعالیت کلی — فقط برای مدیر سامانه
          </p>
        </div>
      </header>

      <AdminAnalytics />
    </div>
  );
}
