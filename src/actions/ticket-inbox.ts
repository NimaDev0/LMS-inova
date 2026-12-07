"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { inboxOwnershipFilter } from "@/lib/ticket-inbox";
import { faNumber } from "@/lib/utils";

/**
 * آپدیت ۱۴ — حذف پیام از صندوق شخصی (تکی و گروهی)
 *
 * قواعد امنیتی:
 *  - فقط کاربر فعال واردشده.
 *  - مالکیت سمت سرور کنترل می‌شود: هنرجو فقط تیکت‌های خودش، مدرس فقط
 *    تیکت‌های اختصاص‌یافته به خودش، ادمین فقط از صندوق خودش.
 *  - شناسه‌های نامعتبر یا متعلق به دیگران بی‌صدا نادیده گرفته می‌شوند (IDOR).
 *  - عملیات idempotent است (upsert)؛ درخواست تکراری خطا نمی‌دهد.
 *  - هیچ ردیف Ticket/TicketMessage حذف نمی‌شود؛ فقط ردیف صندوق همین کاربر.
 */

const inboxIdsSchema = z
  .array(
    z
      .number({ invalid_type_error: "شناسه پیام نامعتبر است." })
      .int("شناسه پیام نامعتبر است.")
      .positive("شناسه پیام نامعتبر است.")
  )
  .min(1, "حداقل یک پیام را انتخاب کنید.")
  .max(100, "حداکثر ۱۰۰ پیام در هر درخواست قابل حذف است.");

export interface InboxDeleteResult {
  error?: string;
  success?: string;
  /** تعداد پیام‌هایی که واقعاً از صندوق همین کاربر حذف شد */
  deleted?: number;
}

export async function deleteInboxTicketsAction(ids: number[]): Promise<InboxDeleteResult> {
  const user = await getCurrentUser();
  if (!user || !user.isActive) return { error: "دسترسی غیرمجاز است." };

  const parsed = inboxIdsSchema.safeParse(Array.isArray(ids) ? ids : []);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "درخواست نامعتبر است." };
  }

  // شناسه‌های تکراری یک‌بار پردازش می‌شوند
  const ticketIds = [...new Set(parsed.data)];

  // کنترل مالکیت: همان شرطی که فهرست صندوق را می‌سازد (منبع مشترک)
  const ownership = inboxOwnershipFilter(user);

  const allowed = await db.ticket.findMany({
    where: { id: { in: ticketIds }, ...ownership },
    select: { id: true },
  });

  if (allowed.length === 0) {
    return { error: "پیامی برای حذف در صندوق شما پیدا نشد." };
  }

  await db.$transaction(
    allowed.map((ticket) =>
      db.ticketInboxDeletion.upsert({
        where: { userId_ticketId: { userId: user.id, ticketId: ticket.id } },
        create: { userId: user.id, ticketId: ticket.id },
        update: {},
      })
    )
  );

  // فهرست هر سه نقش ممکن است تغییر کند (ادمین همه تیکت‌ها را می‌بیند)؛
  // اما فقط صندوق همین کاربر تغییر کرده است.
  revalidatePath("/dashboard/tickets");
  revalidatePath("/teacher/tickets");
  revalidatePath("/admin/tickets");

  return {
    success: `${faNumber(allowed.length)} پیام از صندوق شما حذف شد.`,
    deleted: allowed.length,
  };
}
