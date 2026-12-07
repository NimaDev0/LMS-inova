"use server";

import { revalidatePath } from "next/cache";
import { requireAdminApi, requireUserApi } from "@/lib/guards";
import { attendanceStatusSchema } from "@/lib/validation";
import {
  endAttendanceSession,
  rotateAttendanceQr,
  setAttendanceStatus,
  setDefaultDurationMinutes,
  startAttendanceSession,
  sweepExpiredSessions,
  type AttendanceActionResult,
} from "@/lib/attendance";
import type { ActionState } from "@/actions/students";

function refreshAttendance(sessionId?: number) {
  revalidatePath("/teacher/attendance");
  revalidatePath("/admin/attendance");
  revalidatePath("/dashboard/attendance");
  if (sessionId) {
    revalidatePath(`/teacher/attendance/${sessionId}`);
    revalidatePath(`/admin/attendance/${sessionId}`);
  }
}

/** شروع جلسه توسط مدرس/ادمین (مدت اختیاری مدرس، در غیر این صورت پیش‌فرض ادمین) */
export async function startAttendanceAction(
  sessionId: number,
  durationMinutes: number | null
): Promise<AttendanceActionResult> {
  const user = await requireUserApi();
  if (!user) return { error: "دسترسی غیرمجاز است." };
  if (user.role !== "TEACHER" && user.role !== "ADMIN") {
    return { error: "دسترسی غیرمجاز است." };
  }
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return { error: "شناسه جلسه نامعتبر است." };
  }

  const result = await startAttendanceSession(user, sessionId, durationMinutes);
  if (result.success) refreshAttendance(sessionId);
  return result;
}

/** پایان دستی جلسه */
export async function endAttendanceAction(
  sessionId: number
): Promise<AttendanceActionResult> {
  const user = await requireUserApi();
  if (!user) return { error: "دسترسی غیرمجاز است." };
  if (user.role !== "TEACHER" && user.role !== "ADMIN") {
    return { error: "دسترسی غیرمجاز است." };
  }
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return { error: "شناسه جلسه نامعتبر است." };
  }

  const result = await endAttendanceSession(user, sessionId);
  if (result.success) refreshAttendance(sessionId);
  return result;
}

/** تولید QR جدید و باطل‌کردن QR قبلی */
export async function rotateAttendanceQrAction(
  sessionId: number
): Promise<AttendanceActionResult> {
  const user = await requireUserApi();
  if (!user) return { error: "دسترسی غیرمجاز است." };
  if (user.role !== "TEACHER" && user.role !== "ADMIN") {
    return { error: "دسترسی غیرمجاز است." };
  }
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return { error: "شناسه جلسه نامعتبر است." };
  }

  const result = await rotateAttendanceQr(user, sessionId);
  if (result.success) refreshAttendance(sessionId);
  return result;
}

/** ثبت/تغییر وضعیت دستی هنرجو (کنترل کامل دسترسی در لایه سرور) */
export async function setAttendanceStatusAction(
  sessionId: number,
  studentId: number,
  status: string
): Promise<AttendanceActionResult> {
  const user = await requireUserApi();
  if (!user) return { error: "دسترسی غیرمجاز است." };
  if (user.role !== "TEACHER" && user.role !== "ADMIN") {
    return { error: "دسترسی غیرمجاز است." };
  }
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return { error: "شناسه جلسه نامعتبر است." };
  }
  if (!Number.isInteger(studentId) || studentId <= 0) {
    return { error: "شناسه هنرجو نامعتبر است." };
  }

  const parsed = attendanceStatusSchema.safeParse(String(status ?? "").trim());
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "وضعیت حضور نامعتبر است." };
  }

  const result = await setAttendanceStatus({
    user,
    sessionId,
    studentId,
    status: parsed.data,
  });
  if (result.success) refreshAttendance(sessionId);
  return result;
}

/** تنظیم مدت پیش‌فرض جلسه — فقط ادمین */
export async function setAttendanceDefaultDurationAction(
  minutes: number
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const result = await setDefaultDurationMinutes(minutes, admin);
  if (result.success) {
    revalidatePath("/admin/attendance");
    return { success: result.success };
  }
  return { error: result.error };
}

/** اجرای دستی بررسی جلسه‌های منقضی (برای ادمین) */
export async function sweepExpiredSessionsAction(): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };
  const closed = await sweepExpiredSessions();
  revalidatePath("/admin/attendance");
  return {
    success:
      closed > 0
        ? `${closed} جلسه منقضی‌شده به‌صورت خودکار بسته شد.`
        : "جلسه منقضی‌شده‌ای برای بستن وجود ندارد.",
  };
}
