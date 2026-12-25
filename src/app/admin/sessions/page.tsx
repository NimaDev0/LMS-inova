import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Laptop } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { getCurrentSessionId } from "@/lib/session";
import { listActiveAdminSessions } from "@/lib/admin-sessions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { faNumber } from "@/lib/utils";
import { SessionsManager } from "./sessions-manager";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "نشست‌های فعال" };

/** نشست‌های فعال فقط برای همان ادمینِ احراز هویت‌شده */
export default async function AdminSessionsPage() {
  const admin = await requireAdmin();
  const currentSessionId = await getCurrentSessionId();
  if (currentSessionId === null) redirect("/login");

  const rows = await listActiveAdminSessions(admin.id, currentSessionId);
  const otherCount = rows.filter((row) => !row.isCurrent).length;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <Laptop className="size-6 text-primary" aria-hidden="true" />
          نشست‌های فعال
        </h1>
        <p className="text-sm text-muted-foreground">
          فقط نشست‌های فعال حساب خود شما نمایش داده می‌شود. می‌توانید دستگاه‌های دیگر را از
          حساب خارج کنید؛ نشست فعلی قابل لغو نیست.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Laptop className="size-4 text-primary" aria-hidden="true" />
            نشست‌های فعال من
          </CardTitle>
          <CardDescription>
            {faNumber(rows.length)} نشست فعال — {faNumber(otherCount)} دستگاه دیگر
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SessionsManager
            rows={rows.map((row) => ({
              id: row.id,
              createdAtLabel: row.createdAt.toISOString(),
              expiresAtLabel: row.expiresAt.toISOString(),
              isCurrent: row.isCurrent,
            }))}
            hasCurrentSession
          />
        </CardContent>
      </Card>
    </div>
  );
}
