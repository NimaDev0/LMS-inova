"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { ticketAccessForAsync } from "@/lib/access";
import { isTicketStatus, TICKET_STATUS_LABELS } from "@/lib/validation";
import type { ActionState } from "@/actions/students";

/**
 * تغییر وضعیت تیکت — فقط مدرسِ اختصاص‌یافته یا ادمین (هنرجو مجاز نیست)
 */
export async function setTicketStatusAction(
  id: number,
  status: string
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user || !user.isActive) return { error: "دسترسی غیرمجاز است." };

  if (!isTicketStatus(status)) return { error: "وضعیت نامعتبر است." };

  const ticket = await db.ticket.findUnique({
    where: { id },
    select: { studentId: true, teacherId: true, courseId: true },
  });
  if (!ticket) return { error: "پیام موردنظر پیدا نشد." };

  const access = await ticketAccessForAsync(user, ticket);
  if (!access.canManage) return { error: "شما اجازه مدیریت این پیام را ندارید." };

  await db.ticket.update({
    where: { id },
    data: {
      status,
      closedAt: status === "CLOSED" ? new Date() : null,
    },
  });

  revalidatePath("/admin/tickets");
  revalidatePath(`/admin/tickets/${id}`);
  revalidatePath("/teacher/tickets");
  revalidatePath(`/teacher/tickets/${id}`);
  revalidatePath("/dashboard/tickets");
  revalidatePath(`/dashboard/tickets/${id}`);
  return { success: `وضعیت پیام به «${TICKET_STATUS_LABELS[status]}» تغییر کرد.` };
}
