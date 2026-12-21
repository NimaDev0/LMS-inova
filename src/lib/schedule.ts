/**
 * آپدیت ۰۷ — منطق مشترک برنامه هفتگی کلاس‌ها
 *
 * - این ماژول فقط زمان‌بندی تکرارشونده است و هیچ جلسه/حضور/امتیازی نمی‌سازد.
 * - همه بررسی‌های تداخل و دسترسی سمت سرور اجرا می‌شوند.
 * - توابع تداخل، کلاینت Prisma یا Transaction را می‌گیرند تا در یک تراکنش اجرا شوند.
 */
import { Prisma, type PrismaClient } from "@prisma/client";
import { db } from "@/lib/db";
import { notify, NOTIFICATION_TYPES } from "@/lib/notifications";
import {
  formatClock,
  formatJalaliLong,
  todayInAcademy,
  WEEKDAY_NAMES,
} from "@/lib/jalali";
import {
  nextScheduleOffset,
  normalizeScheduleOffset,
  normalizeScheduleQuery,
  SCHEDULE_PAGE_SIZE,
  type ScheduleChunk,
  type ScheduleListFilters,
} from "@/lib/schedule-listing-types";

export type ScheduleDb = Prisma.TransactionClient | PrismaClient;

/**
 * صف داخلی عملیات نوشتن برنامه — درخواست‌های هم‌زمان یک نمونه سرور را
 * سریالی می‌کند تا دو برنامه متداخل هم‌زمان ثبت نشوند. بررسی نهایی همچنان
 * داخل تراکنش دیتابیس انجام می‌شود.
 */
let scheduleWriteQueue: Promise<unknown> = Promise.resolve();

export async function withScheduleLock<T>(task: () => Promise<T>): Promise<T> {
  const run = scheduleWriteQueue.then(task, task);
  scheduleWriteQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export const SCHEDULE_DAY_LABELS = WEEKDAY_NAMES;

export interface ScheduleCandidate {
  courseId: number;
  groupId?: number | null;
  teacherId: number;
  weekday: number;
  startMinutes: number;
  endMinutes: number;
  validFrom: Date;
  validTo: Date;
  location?: string | null;
  description?: string;
  isActive?: boolean;
}

export interface ScheduleView {
  id: number;
  courseId: number;
  groupId: number | null;
  groupCode: string | null;
  courseTitle: string;
  teacherId: number;
  teacherName: string;
  weekday: number;
  startMinutes: number;
  endMinutes: number;
  validFromISO: string;
  validToISO: string;
  location: string | null;
  description: string;
  isActive: boolean;
  status: "ACTIVE" | "INACTIVE" | "EXPIRED" | "UPCOMING";
}

export type ScheduleConflictKind = "TEACHER" | "COURSE";

export interface ScheduleConflict {
  kind: ScheduleConflictKind;
  slotId: number;
  courseTitle: string;
  teacherName: string;
  weekday: number;
  startMinutes: number;
  endMinutes: number;
}

export const SCHEDULE_SLOT_INCLUDE = {
  course: { select: { id: true, title: true, isActive: true } },
  group: { select: { id: true, code: true } },
  teacher: { select: { id: true, fullName: true } },
} as const;

export type ScheduleSlotWithRelations = Prisma.ScheduleSlotGetPayload<{
  include: typeof SCHEDULE_SLOT_INCLUDE;
}>;

const slotInclude = SCHEDULE_SLOT_INCLUDE;
type SlotWithRelations = ScheduleSlotWithRelations;

export function isExpired(slot: { validTo: Date }, today: Date): boolean {
  return slot.validTo.getTime() < today.getTime();
}

export function isUpcoming(slot: { validFrom: Date }, today: Date): boolean {
  return slot.validFrom.getTime() > today.getTime();
}

export function scheduleStatus(
  slot: { isActive: boolean; validFrom: Date; validTo: Date },
  today: Date = todayInAcademy().storageDate
): ScheduleView["status"] {
  if (!slot.isActive) return "INACTIVE";
  if (isExpired(slot, today)) return "EXPIRED";
  if (isUpcoming(slot, today)) return "UPCOMING";
  return "ACTIVE";
}

export const SCHEDULE_STATUS_LABELS: Record<ScheduleView["status"], string> = {
  ACTIVE: "فعال",
  INACTIVE: "غیرفعال",
  EXPIRED: "منقضی‌شده",
  UPCOMING: "در انتظار شروع",
};

/** هم‌پوشانی واقعی بازه‌ها: ۱۰–۱۲ و ۱۱–۱۳ تداخل دارد؛ ۱۰–۱۲ و ۱۲–۱۴ ندارد */
export function rangesOverlap(
  a: { startMinutes: number; endMinutes: number },
  b: { startMinutes: number; endMinutes: number }
): boolean {
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

/**
 * یافتن تداخل مدرس و دوره — فقط برنامه‌های فعال و دارای هم‌پوشانی زمانی و تاریخ اعتبار.
 * در حالت ویرایش، خود برنامه با excludeSlotId مستثنا می‌شود.
 */
export async function findScheduleConflicts(
  client: ScheduleDb,
  input: ScheduleCandidate,
  excludeSlotId?: number
): Promise<{ teacher: ScheduleConflict[]; course: ScheduleConflict[] }> {
  const base: Prisma.ScheduleSlotWhereInput = {
    weekday: input.weekday,
    isActive: true,
    validFrom: { lte: input.validTo },
    validTo: { gte: input.validFrom },
    startMinutes: { lt: input.endMinutes },
    endMinutes: { gt: input.startMinutes },
    ...(excludeSlotId ? { id: { not: excludeSlotId } } : {}),
  };

  const [teacherSlots, courseSlots] = await Promise.all([
    client.scheduleSlot.findMany({
      where: { ...base, teacherId: input.teacherId },
      include: slotInclude,
      orderBy: { startMinutes: "asc" },
    }),
    client.scheduleSlot.findMany({
      where: input.groupId
        ? { ...base, groupId: input.groupId }
        : { ...base, courseId: input.courseId },
      include: slotInclude,
      orderBy: { startMinutes: "asc" },
    }),
  ]);

  const toConflict = (kind: ScheduleConflictKind, slot: SlotWithRelations): ScheduleConflict => ({
    kind,
    slotId: slot.id,
    courseTitle: slot.course.title,
    teacherName: slot.teacher.fullName,
    weekday: slot.weekday,
    startMinutes: slot.startMinutes,
    endMinutes: slot.endMinutes,
  });

  return {
    teacher: teacherSlots.map((slot) => toConflict("TEACHER", slot)),
    course: courseSlots.map((slot) => toConflict("COURSE", slot)),
  };
}

/** پیام فارسی خوانا برای تداخل‌ها */
export function describeConflicts(conflicts: {
  teacher: ScheduleConflict[];
  course: ScheduleConflict[];
}): string | null {
  const parts: string[] = [];
  for (const item of conflicts.teacher) {
    parts.push(
      `مدرس «${item.teacherName}» در ${WEEKDAY_NAMES[item.weekday]} ${formatClock(
        item.startMinutes
      )} تا ${formatClock(item.endMinutes)} کلاس «${item.courseTitle}» دارد.`
    );
  }
  for (const item of conflicts.course) {
    parts.push(
      `دوره «${item.courseTitle}» در ${WEEKDAY_NAMES[item.weekday]} ${formatClock(
        item.startMinutes
      )} تا ${formatClock(item.endMinutes)} برنامه دیگری دارد.`
    );
  }
  return parts.length ? parts.join(" ") : null;
}

export function toScheduleView(slot: SlotWithRelations, today?: Date): ScheduleView {
  return {
    id: slot.id,
    courseId: slot.courseId,
    groupId: slot.groupId,
    groupCode: slot.group?.code ?? null,
    courseTitle: slot.course.title,
    teacherId: slot.teacherId,
    teacherName: slot.teacher.fullName,
    weekday: slot.weekday,
    startMinutes: slot.startMinutes,
    endMinutes: slot.endMinutes,
    validFromISO: slot.validFrom.toISOString(),
    validToISO: slot.validTo.toISOString(),
    location: slot.location,
    description: slot.description,
    isActive: slot.isActive,
    status: scheduleStatus(slot, today),
  };
}

export interface ScheduleActor {
  id: number;
  role: "ADMIN" | "TEACHER" | "STUDENT";
}

/**
 * برنامه‌های قابل مشاهده برای هر نقش — تنها از داده‌های واقعی دوره/مدرس/ثبت‌نام.
 * ADMIN: همه برنامه‌ها (با امکان includeInactive)
 * TEACHER: فقط برنامه‌هایی که مدرس آن خودش است
 * STUDENT: فقط برنامه دوره‌هایی که ثبت‌نام دارد
 */
export async function getWeeklyScheduleForUser(
  actor: ScheduleActor,
  options: { includeInactive?: boolean; includeExpired?: boolean } = {}
): Promise<ScheduleView[]> {
  const today = todayInAcademy().storageDate;
  const where: Prisma.ScheduleSlotWhereInput = {};

  if (actor.role === "TEACHER") {
    where.teacherId = actor.id;
    where.isActive = true;
  } else if (actor.role === "STUDENT") {
    where.isActive = true;
    // برنامه گروه (ترم) خود هنرجو؛ برنامه‌های قدیمی بدون گروه هم نمایش داده می‌شوند
    where.AND = [
      {
        OR: [
          { groupId: null },
          { group: { enrollments: { some: { studentId: actor.id } } } },
        ],
      },
    ];
  }

  if (!options.includeInactive && actor.role === "ADMIN") {
    where.isActive = true;
  }
  if (!options.includeExpired) {
    where.validFrom = { lte: today };
    where.validTo = { gte: today };
  }

  const slots = await db.scheduleSlot.findMany({
    where,
    include: slotInclude,
    orderBy: [{ weekday: "asc" }, { startMinutes: "asc" }],
  });

  return slots.map((slot) => toScheduleView(slot, today));
}

/**
 * شرط فیلترهای مدیریت برنامه هفتگی (پنل ادمین)
 * وضعیت‌ها دقیقاً با ترتیب scheduleStatus محاسبه می‌شوند.
 */
function adminScheduleWhere(
  filters: ScheduleListFilters,
  today: Date
): Prisma.ScheduleSlotWhereInput {
  const where: Prisma.ScheduleSlotWhereInput = {};
  if (filters.courseId) where.courseId = filters.courseId;
  if (filters.teacherId) where.teacherId = filters.teacherId;

  const status = filters.status ?? "all";
  if (status === "INACTIVE") {
    where.isActive = false;
  } else if (status === "EXPIRED") {
    where.isActive = true;
    where.validTo = { lt: today };
  } else if (status === "UPCOMING") {
    where.isActive = true;
    where.validFrom = { gt: today };
    where.validTo = { gte: today };
  } else if (status === "ACTIVE") {
    where.isActive = true;
    where.validFrom = { lte: today };
    where.validTo = { gte: today };
  }

  const query = normalizeScheduleQuery(filters.q);
  if (query) {
    where.OR = [
      { course: { title: { contains: query } } },
      { teacher: { fullName: { contains: query } } },
      { location: { contains: query } },
    ];
  }
  return where;
}

/**
 * «بارگذاری بیشتر» برنامه‌های هفتگی — فقط ادمین
 *
 * - هر درخواست فقط ۸ برنامه با `skip/take` می‌خواند؛ رکوردهای قبلی دوباره
 *   دریافت نمی‌شوند.
 * - ترتیب پایدار `weekday → startMinutes → id` است تا در صفحه‌بندی هیچ
 *   برنامه‌ای تکرار یا جا نیفتد.
 * - شمارش کل و صفحه جاری موازی خوانده می‌شوند (بدون N+1).
 */
export async function loadAdminScheduleChunk(
  filters: ScheduleListFilters & { offset?: number } = {}
): Promise<ScheduleChunk> {
  const offset = normalizeScheduleOffset(filters.offset);
  const today = todayInAcademy().storageDate;
  const where = adminScheduleWhere(filters, today);

  const [total, slots] = await Promise.all([
    db.scheduleSlot.count({ where }),
    db.scheduleSlot.findMany({
      where,
      include: slotInclude,
      orderBy: [{ weekday: "asc" }, { startMinutes: "asc" }, { id: "asc" }],
      skip: offset,
      take: SCHEDULE_PAGE_SIZE,
    }),
  ]);

  const rows = slots.map((slot) => toScheduleView(slot, today));
  return {
    rows,
    total,
    nextOffset: nextScheduleOffset(offset, rows.length, total),
  };
}

/** مدرس‌های تخصیص‌یافته به یک دوره (برای انتخاب در فرم ادمین) */
export async function getCourseTeachers(): Promise<
  { courseId: number; groupId: number | null; teacherId: number; teacherName: string }[]
> {
  const rows = await db.teacherCourse.findMany({
    select: {
      courseId: true,
      groupId: true,
      teacherId: true,
      teacher: { select: { fullName: true, isActive: true, role: true } },
    },
    orderBy: { courseId: "asc" },
  });
  return rows
    .filter((row) => row.teacher.isActive && row.teacher.role === "TEACHER")
    .map((row) => ({
      courseId: row.courseId,
      groupId: row.groupId,
      teacherId: row.teacherId,
      teacherName: row.teacher.fullName,
    }));
}

// ===============================================================
// اعلان‌های دوره/ویرایش/لغو برنامه — فقط برای افراد مرتبط
// ===============================================================

export async function getScheduleAudience(
  courseId: number,
  teacherIds: number[],
  groupId?: number | null
): Promise<{ teacherIds: number[]; studentIds: number[] }> {
  const students = await db.courseEnrollment.findMany({
    where: { courseId, ...(groupId ? { groupId } : {}) },
    select: { studentId: true },
  });
  return {
    teacherIds: Array.from(new Set(teacherIds.filter((id) => Number.isInteger(id) && id > 0))),
    studentIds: students.map((row) => row.studentId),
  };
}

function scheduleBody(
  slot: SlotWithRelations,
  extra?: string
): string {
  const when = `${WEEKDAY_NAMES[slot.weekday]}، ${formatClock(slot.startMinutes)} تا ${formatClock(
    slot.endMinutes
  )}`;
  const validity = `اعتبار: ${formatJalaliLong(slot.validFrom)} تا ${formatJalaliLong(
    slot.validTo
  )}`;
  const location = slot.location ? ` — محل: ${slot.location}` : "";
  return [when, validity + location, extra].filter(Boolean).join(" | ");
}

export type ScheduleNotificationAction = "CREATED" | "UPDATED" | "DEACTIVATED" | "REACTIVATED" | "DELETED";

const ACTION_TITLES: Record<ScheduleNotificationAction, (course: string) => string> = {
  CREATED: (course) => `برنامه کلاس جدید: ${course}`,
  UPDATED: (course) => `تغییر برنامه کلاس: ${course}`,
  DEACTIVATED: (course) => `لغو برنامه کلاس: ${course}`,
  REACTIVATED: (course) => `فعال‌شدن دوباره برنامه: ${course}`,
  DELETED: (course) => `حذف برنامه کلاس: ${course}`,
};

const ACTION_TYPES: Record<ScheduleNotificationAction, string> = {
  CREATED: NOTIFICATION_TYPES.SCHEDULE_CREATED,
  UPDATED: NOTIFICATION_TYPES.SCHEDULE_UPDATED,
  DEACTIVATED: NOTIFICATION_TYPES.SCHEDULE_CANCELLED,
  REACTIVATED: NOTIFICATION_TYPES.SCHEDULE_REACTIVATED,
  DELETED: NOTIFICATION_TYPES.SCHEDULE_CANCELLED,
};

/**
 * ارسال اعلان یک عملیات برنامه به مدرس(های) مرتبط و هنرجویان همان دوره.
 * opKey یکتا برای هر عملیات است تا اعلان تکراری ارسال نشود.
 */
export async function notifyScheduleOperation(input: {
  slot: SlotWithRelations;
  action: ScheduleNotificationAction;
  opKey: string;
  previousTeacherId?: number | null;
}): Promise<void> {
  const { slot, action, opKey, previousTeacherId } = input;
  const audience = await getScheduleAudience(
    slot.courseId,
    [slot.teacherId, ...(previousTeacherId ? [previousTeacherId] : [])],
    slot.groupId
  );

  const title = ACTION_TITLES[action](slot.course.title);
  const hrefForTeacher = "/teacher/schedule";
  const hrefForStudent = "/dashboard/schedule";
  const baseBody = scheduleBody(slot);

  for (const teacherId of audience.teacherIds) {
    if (previousTeacherId && teacherId === previousTeacherId && previousTeacherId !== slot.teacherId) {
      if (action === "CREATED" || action === "REACTIVATED") continue;
      await notify({
        userId: teacherId,
        type: ACTION_TYPES[action],
        title: `برنامه کلاس از شما برداشته شد: ${slot.course.title}`,
        body: baseBody,
        href: hrefForTeacher,
        dedupeKey: `schedule:${slot.id}:${action}:prevteacher:${opKey}:u${teacherId}`,
      });
      continue;
    }
    await notify({
      userId: teacherId,
      type: ACTION_TYPES[action],
      title,
      body: baseBody,
      href: hrefForTeacher,
      dedupeKey: `schedule:${slot.id}:${action}:${opKey}:u${teacherId}`,
    });
  }

  for (const studentId of audience.studentIds) {
    await notify({
      userId: studentId,
      type: ACTION_TYPES[action],
      title,
      body: baseBody,
      href: hrefForStudent,
      dedupeKey: `schedule:${slot.id}:${action}:${opKey}:u${studentId}`,
    });
  }
}
