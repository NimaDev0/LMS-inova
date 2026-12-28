import type { Metadata } from "next";
import { ChartLine } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { AdminAnalytics } from "@/components/analytics/admin-analytics";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تحلیل و آمار" };

export default async function AdminAnalyticsPage() {
  await requireAdmin();

  return (
    <div className="admin-page">
      <header className="admin-heading admin-heading-row">
        <div className="space-y-1">
          <h1>
            <ChartLine aria-hidden="true" />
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
