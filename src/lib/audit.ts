/**
 * ثبت Audit Log برای تغییرات مدیریتی (تکالیف، نمرات، تنظیمات گیمیفیکیشن)
 * این تابع هرگز باعث شکست عملیات اصلی نمی‌شود.
 */
import { db } from "@/lib/db";

export interface AuditActor {
  id: number;
  fullName: string;
}

export async function writeAudit(input: {
  actor?: AuditActor | null;
  action: string;
  entityType: string;
  entityId?: number | null;
  details?: Record<string, unknown> | string;
}): Promise<void> {
  try {
    const details =
      typeof input.details === "string"
        ? input.details
        : input.details
          ? JSON.stringify(input.details)
          : "";

    await db.auditLog.create({
      data: {
        actorId: input.actor?.id ?? null,
        actorName: input.actor?.fullName ?? "سیستم",
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        details,
      },
    });
  } catch (error) {
    // Audit Log نباید جریان اصلی را متوقف کند
    console.error("[audit]", error instanceof Error ? error.message : error);
  }
}
