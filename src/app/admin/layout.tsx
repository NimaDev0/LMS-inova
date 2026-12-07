import type { ReactNode } from "react";
import { requireAdmin } from "@/lib/guards";
import { db } from "@/lib/db";
import { AdminShell } from "@/components/layout/admin-shell";
import { avatarSrc } from "@/lib/avatar";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();

  // شمار تیکت‌های باز سامانه (برای نشان منو)
  const openTickets = await db.ticket.count({
    where: { status: "OPEN" },
  });

  return (
    <AdminShell
      adminName={admin.fullName}
      adminAvatarUrl={avatarSrc(admin.id, admin.avatarKey)}
      openTickets={openTickets}
    >
      {children}
    </AdminShell>
  );
}
