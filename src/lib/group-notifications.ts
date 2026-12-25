/**
 * آپدیت ۲۶ — ارسال اعلان به یک یا چند گروه از یک دوره
 *
 * قواعد سرور:
 *  - ادمین: همه گروه‌ها؛ مدرس: فقط جفت‌های «دوره + گروه» تخصیص‌یافته به خودش.
 *  - گیرنده فقط هنرجوی فعالِ عضو همان گروه‌های انتخاب‌شده است.
 *  - انتخاب گروه اجباری است و گروه باید متعلق به دوره انتخاب‌شده باشد.
 *  - درج با createMany و یک کوئری؛ بدون حلقهٔ کوئری برای هر گیرنده.
 *  - هر ارسال در Audit Log با فرستنده، گروه‌ها و تعداد گیرنده ثبت می‌شود.
 */
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { getTeacherGroupPairs } from "@/lib/course-groups";
import { GROUP_NOTIFICATION_TYPE } from "@/lib/validation";

export const GROUP_BROADCAST_ACTION = "GROUP_NOTIFICATION_SENT";
export const GROUP_BROADCAST_DELETE_ACTION = "GROUP_NOTIFICATION_DELETED";
export const GROUP_BROADCAST_ENTITY = "NotificationBroadcast";
export const GROUP_NOTIFICATION_PAGE_SIZE = 10;
/** اندازه صفحه فهرست اعلان‌های گروهی ارسال‌شده در پنل مدرس */
export const TEACHER_BROADCAST_PAGE_SIZE = 6;
/** اندازه صفحه فهرست اعلان‌های گروهی ارسال‌شده در پنل ادمین */
export const ADMIN_BROADCAST_PAGE_SIZE = 6;

export interface GroupNotificationActor {
  id: number;
  fullName: string;
  role: string;
}

export interface GroupNotificationInput {
  courseId: number;
  groupIds: number[];
  title: string;
  body: string;
  requestId: string;
}

export type GroupNotificationResult =
  | { ok: true; recipients: number; groups: number }
  | { ok: false; status: 400 | 403 | 404 | 409; error: string };

/** اعتبارسنجی دامنه گروه‌ها و ساخت فهرست گیرنده‌ها (بدون نوشتن) */
export async function resolveGroupNotificationRecipients(
  actor: GroupNotificationActor,
  input: { courseId: number; groupIds: number[] }
): Promise<
  | { ok: true; groups: { id: number; code: string }[]; recipients: Map<number, number> }
  | { ok: false; status: 400 | 403 | 404; error: string }
> {
  const course = await db.course.findUnique({
    where: { id: input.courseId },
    select: { id: true, title: true },
  });
  if (!course) return { ok: false, status: 404, error: "دوره انتخاب‌شده پیدا نشد." };

  const uniqueGroupIds = Array.from(new Set(input.groupIds));
  if (uniqueGroupIds.length === 0) {
    return { ok: false, status: 400, error: "حداقل یک گروه را انتخاب کنید." };
  }

  const groups = await db.courseGroup.findMany({
    where: { id: { in: uniqueGroupIds } },
    select: { id: true, code: true, courseId: true },
  });
  if (groups.length !== uniqueGroupIds.length) {
    return { ok: false, status: 400, error: "گروه انتخاب‌شده معتبر نیست." };
  }
  if (groups.some((group) => group.courseId !== input.courseId)) {
    return { ok: false, status: 400, error: "گروه انتخاب‌شده متعلق به این دوره نیست." };
  }

  if (actor.role === "TEACHER") {
    const pairs = await getTeacherGroupPairs(actor.id);
    const allowed = new Set(pairs.map((pair) => pair.groupId));
    if (groups.some((group) => !allowed.has(group.id))) {
      return { ok: false, status: 403, error: "شما به یکی از گروه‌های انتخاب‌شده دسترسی ندارید." };
    }
  } else if (actor.role !== "ADMIN") {
    return { ok: false, status: 403, error: "این عملیات فقط برای مدیر و مدرس مجاز است." };
  }

  // فقط هنرجویان فعالِ عضو دقیق همین گروه‌ها
  const enrollments = await db.courseEnrollment.findMany({
    where: {
      courseId: input.courseId,
      groupId: { in: uniqueGroupIds },
      student: { isActive: true, role: "STUDENT" },
    },
    select: { studentId: true, groupId: true },
  });

  const recipients = new Map<number, number>();
  for (const row of enrollments) {
    if (row.groupId !== null && !recipients.has(row.studentId)) {
      recipients.set(row.studentId, row.groupId);
    }
  }

  return {
    ok: true,
    groups: groups.map((group) => ({ id: group.id, code: group.code })),
    recipients,
  };
}

/** ارسال واقعی اعلان گروهی با درج یک‌بارهٔ createMany */
export async function sendGroupNotification(
  actor: GroupNotificationActor,
  input: GroupNotificationInput
): Promise<GroupNotificationResult> {
  const resolved = await resolveGroupNotificationRecipients(actor, input);
  if (!resolved.ok) return resolved;

  const studentEntries = Array.from(resolved.recipients.entries());
  if (studentEntries.length === 0) {
    return { ok: false, status: 400, error: "گروه‌های انتخاب‌شده هنرجوی فعالی ندارند." };
  }

  const dedupeKeys = studentEntries.map(
    ([studentId]) => `notif:group:${input.requestId}:u${studentId}`
  );
  const existing = await db.notification.findMany({
    where: { dedupeKey: { in: dedupeKeys } },
    select: { dedupeKey: true },
  });
  if (existing.length > 0) {
    return {
      ok: false,
      status: 409,
      error: "این اعلان قبلاً ارسال شده است؛ ارسال تکراری ثبت نشد.",
    };
  }

  try {
    await db.notification.createMany({
      data: studentEntries.map(([studentId, groupId]) => ({
        userId: studentId,
        type: GROUP_NOTIFICATION_TYPE,
        title: input.title,
        body: input.body,
        href: null,
        groupId,
        dedupeKey: `notif:group:${input.requestId}:u${studentId}`,
      })),
    });
  } catch (error) {
    console.error("[group-notification]", error instanceof Error ? error.message : error);
    return { ok: false, status: 409, error: "ارسال اعلان ناموفق بود؛ لطفاً دوباره تلاش کنید." };
  }

  await writeAudit({
    actor,
    action: GROUP_BROADCAST_ACTION,
    entityType: GROUP_BROADCAST_ENTITY,
    entityId: input.courseId,
    details: {
      title: input.title,
      body: input.body,
      courseId: input.courseId,
      groupIds: resolved.groups.map((group) => group.id),
      groupCodes: resolved.groups.map((group) => group.code),
      recipients: studentEntries.length,
      requestId: input.requestId,
    },
  });

  return { ok: true, recipients: studentEntries.length, groups: resolved.groups.length };
}

export interface GroupBroadcastRow {
  id: number;
  actorName: string;
  title: string;
  courseTitle: string;
  groupCodes: string[];
  recipients: number;
  createdAt: Date;
}

/** فهرست اعلان‌های گروهی ارسال‌شده — صفحه‌بندی سمت سرور */
export async function listGroupBroadcasts(input: {
  actorId?: number | null;
  page?: number;
  pageSize?: number;
}): Promise<{ rows: GroupBroadcastRow[]; total: number; totalPages: number; page: number }> {
  const pageSize = input.pageSize ?? GROUP_NOTIFICATION_PAGE_SIZE;
  const where = {
    action: GROUP_BROADCAST_ACTION,
    ...(input.actorId != null ? { actorId: input.actorId } : {}),
  };
  const total = await db.auditLog.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, input.page ?? 1), totalPages);

  const logs = await db.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: { id: true, actorName: true, details: true, createdAt: true },
  });

  const courseIds = new Set<number>();
  const parsed = logs.map((log) => {
    let details: { title?: string; courseId?: number; groupIds?: number[]; recipients?: number } = {};
    try {
      details = JSON.parse(log.details || "{}");
    } catch {
      details = {};
    }
    if (typeof details.courseId === "number") courseIds.add(details.courseId);
    return { log, details };
  });

  const groupIds = Array.from(
    new Set(parsed.flatMap((item) => (Array.isArray(item.details.groupIds) ? item.details.groupIds : [])))
  );
  const [courses, groups] = await Promise.all([
    courseIds.size > 0
      ? db.course.findMany({
          where: { id: { in: Array.from(courseIds) } },
          select: { id: true, title: true },
        })
      : Promise.resolve([]),
    groupIds.length > 0
      ? db.courseGroup.findMany({
          where: { id: { in: groupIds } },
          select: { id: true, code: true },
        })
      : Promise.resolve([]),
  ]);
  const courseTitleById = new Map(courses.map((course) => [course.id, course.title]));
  const groupCodeById = new Map(groups.map((group) => [group.id, group.code]));

  const rows = parsed.map(({ log, details }) => ({
    id: log.id,
    actorName: log.actorName,
    title: details.title ?? "—",
    courseTitle:
      typeof details.courseId === "number" ? courseTitleById.get(details.courseId) ?? "—" : "—",
    groupCodes: (Array.isArray(details.groupIds) ? details.groupIds : [])
      .map((id) => groupCodeById.get(id) ?? "")
      .filter(Boolean),
    recipients: typeof details.recipients === "number" ? details.recipients : 0,
    createdAt: log.createdAt,
  }));

  return { rows, total, totalPages, page };
}

export type DeleteGroupBroadcastsResult =
  | { ok: true; count: number; total: number; totalPages: number }
  | { ok: false; error: string };

/**
 * حذف اعلان(های) گروهی ارسال‌شده توسط مدرس
 *
 * فقط رکوردهای Audit Log با اکشن ارسال اعلان گروهی و actorId خود مدرس
 * حذف می‌شوند؛ نقش و فعال‌بودن مدرس دوباره از دیتابیس بررسی می‌شود.
 * اعلان‌های صندوق هنرجویان و سایر سوابق دست‌نخورده می‌مانند.
 */
export async function deleteGroupBroadcastsForTeacher(
  actorId: number,
  ids: number[]
): Promise<DeleteGroupBroadcastsResult> {
  if (!Number.isInteger(actorId) || actorId <= 0) {
    return { ok: false, error: "کاربر نامعتبر است." };
  }

  const actor = await db.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true, fullName: true },
  });
  if (!actor || !actor.isActive || actor.role !== "TEACHER") {
    return { ok: false, error: "دسترسی غیرمجاز است." };
  }

  const uniqueIds = Array.from(
    new Set((ids ?? []).filter((value) => Number.isInteger(value) && value > 0))
  );
  if (uniqueIds.length === 0) {
    return { ok: false, error: "هیچ اعلانی برای حذف انتخاب نشده است." };
  }
  if (uniqueIds.length > 100) {
    return { ok: false, error: "تعداد اعلان‌های انتخاب‌شده بیش از حد مجاز است." };
  }

  const deleted = await db.auditLog.deleteMany({
    where: {
      id: { in: uniqueIds },
      actorId: actor.id,
      action: GROUP_BROADCAST_ACTION,
    },
  });
  if (deleted.count === 0) {
    return {
      ok: false,
      error:
        uniqueIds.length === 1
          ? "اعلان گروهی موردنظر پیدا نشد."
          : "اعلان انتخاب‌شده‌ای پیدا نشد.",
    };
  }

  await writeAudit({
    actor: { id: actor.id, fullName: actor.fullName },
    action: GROUP_BROADCAST_DELETE_ACTION,
    entityType: GROUP_BROADCAST_ENTITY,
    entityId: null,
    details: { deleted: deleted.count },
  });

  const total = await db.auditLog.count({
    where: { action: GROUP_BROADCAST_ACTION, actorId: actor.id },
  });
  const totalPages = Math.max(1, Math.ceil(total / TEACHER_BROADCAST_PAGE_SIZE));
  return { ok: true, count: deleted.count, total, totalPages };
}

/**
 * حذف اعلان(های) گروهی ارسال‌شده توسط ادمین
 *
 * فقط رکوردهای Audit Log با اکشن ارسال اعلان گروهی حذف می‌شوند؛ نقش و
 * فعال‌بودن ادمین دوباره از دیتابیس بررسی می‌شود. اعلان‌های صندوق
 * هنرجویان و سایر سوابق دست‌نخورده می‌مانند.
 */
export async function deleteGroupBroadcastsForAdmin(
  actorId: number,
  ids: number[]
): Promise<DeleteGroupBroadcastsResult> {
  if (!Number.isInteger(actorId) || actorId <= 0) {
    return { ok: false, error: "کاربر نامعتبر است." };
  }

  const actor = await db.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true, fullName: true },
  });
  if (!actor || !actor.isActive || actor.role !== "ADMIN") {
    return { ok: false, error: "دسترسی غیرمجاز است." };
  }

  const uniqueIds = Array.from(
    new Set((ids ?? []).filter((value) => Number.isInteger(value) && value > 0))
  );
  if (uniqueIds.length === 0) {
    return { ok: false, error: "هیچ اعلانی برای حذف انتخاب نشده است." };
  }
  if (uniqueIds.length > 100) {
    return { ok: false, error: "تعداد اعلان‌های انتخاب‌شده بیش از حد مجاز است." };
  }

  const deleted = await db.auditLog.deleteMany({
    where: {
      id: { in: uniqueIds },
      action: GROUP_BROADCAST_ACTION,
    },
  });
  if (deleted.count === 0) {
    return {
      ok: false,
      error:
        uniqueIds.length === 1
          ? "اعلان گروهی موردنظر پیدا نشد."
          : "اعلان انتخاب‌شده‌ای پیدا نشد.",
    };
  }

  await writeAudit({
    actor: { id: actor.id, fullName: actor.fullName },
    action: GROUP_BROADCAST_DELETE_ACTION,
    entityType: GROUP_BROADCAST_ENTITY,
    entityId: null,
    details: { deleted: deleted.count },
  });

  const total = await db.auditLog.count({
    where: { action: GROUP_BROADCAST_ACTION },
  });
  const totalPages = Math.max(1, Math.ceil(total / ADMIN_BROADCAST_PAGE_SIZE));
  return { ok: true, count: deleted.count, total, totalPages };
}
