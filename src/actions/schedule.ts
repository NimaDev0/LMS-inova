"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/guards";
import { writeAudit } from "@/lib/audit";
import { fdBool, fdString, firstZodError, scheduleFormSchema } from "@/lib/validation";
import { timeInputToMinutes } from "@/lib/jalali";
import { findCourseGroup, findDefaultGroupId } from "@/lib/course-groups";
import type { ActionState } from "@/actions/students";
import {
  describeConflicts,
  findScheduleConflicts,
  loadAdminScheduleChunk,
  notifyScheduleOperation,
  SCHEDULE_SLOT_INCLUDE,
  withScheduleLock,
  type ScheduleSlotWithRelations,
} from "@/lib/schedule";
import {
  isScheduleStatusFilter,
  SCHEDULE_MAX_OFFSET,
  type ScheduleChunk,
} from "@/lib/schedule-listing-types";
import { jalaliStringToStorageDate, formatClock, WEEKDAY_NAMES } from "@/lib/jalali";
import type { Prisma } from "@prisma/client";

class ScheduleConflictError extends Error {}

function refreshSchedulePages() {
  revalidatePath("/admin/schedule");
  revalidatePath("/teacher/schedule");
  revalidatePath("/dashboard/schedule");
  revalidatePath("/admin");
  revalidatePath("/teacher");
  revalidatePath("/dashboard");
}

interface ParsedSchedule {
  courseId: number;
  groupId: number | null;
  teacherId: number;
  weekday: number;
  startMinutes: number;
  endMinutes: number;
  validFrom: Date;
  validTo: Date;
  validFromInput: string;
  location: string | null;
  description: string;
  isActive: boolean;
}

function parseScheduleForm(
  formData: FormData
): { input: ParsedSchedule } | { error: string } {
  const startMinutes = timeInputToMinutes(fdString(formData, "start"));
  const endMinutes = timeInputToMinutes(fdString(formData, "end"));
  if (startMinutes === null) return { error: "ساعت شروع معتبر نیست." };
  if (endMinutes === null) return { error: "ساعت پایان معتبر نیست." };

  const parsed = scheduleFormSchema.safeParse({
    courseId: Number(fdString(formData, "courseId")),
    teacherId: Number(fdString(formData, "teacherId")),
    weekday: Number(fdString(formData, "weekday")),
    startMinutes,
    endMinutes,
    validFrom: fdString(formData, "validFrom"),
    validTo: fdString(formData, "validTo"),
    location: fdString(formData, "location"),
    description: fdString(formData, "description"),
    isActive: fdBool(formData, "isActive"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const validFrom = jalaliStringToStorageDate(parsed.data.validFrom);
  const validTo = jalaliStringToStorageDate(parsed.data.validTo);

  return {
    input: {
      courseId: parsed.data.courseId,
      groupId: Number(fdString(formData, "groupId")) || null,
      teacherId: parsed.data.teacherId,
      weekday: parsed.data.weekday,
      startMinutes: parsed.data.startMinutes,
      endMinutes: parsed.data.endMinutes,
      validFrom: validFrom!,
      validTo: validTo!,
      validFromInput: parsed.data.validFrom,
      location: parsed.data.location === "" ? null : parsed.data.location,
      description: parsed.data.description,
      isActive: parsed.data.isActive,
    },
  };
}

function describeSlot(slot: {
  weekday: number;
  startMinutes: number;
  endMinutes: number;
}): string {
  return `${WEEKDAY_NAMES[slot.weekday]} ${formatClock(slot.startMinutes)} تا ${formatClock(
    slot.endMinutes
  )}`;
}

/** بررسی صحت دوره و تخصیص دقیق مدرس به همان گروه — داخل تراکنش */
async function validateCourseTeacher(
  tx: Prisma.TransactionClient,
  courseId: number,
  teacherId: number,
  groupId: number
): Promise<string | null> {
  const course = await tx.course.findUnique({
    where: { id: courseId },
    select: { id: true, isActive: true, title: true },
  });
  if (!course) return "دوره انتخاب‌شده پیدا نشد.";
  if (!course.isActive) return "دوره انتخاب‌شده فعال نیست.";

  const teacher = await tx.user.findUnique({
    where: { id: teacherId },
    select: { id: true, role: true, isActive: true },
  });
  if (!teacher || teacher.role !== "TEACHER") return "مدرس انتخاب‌شده معتبر نیست.";
  if (!teacher.isActive) return "حساب مدرس انتخاب‌شده غیرفعال است.";

  // تخصیص باید دقیقاً برای همین گروه باشد؛ مدرس گروه دیگر پذیرفته نمی‌شود
  const assigned = await tx.teacherCourse.findFirst({
    where: { teacherId, courseId, groupId },
    select: { id: true },
  });
  if (!assigned) return "مدرس انتخاب‌شده به این گروه تخصیص نیافته است.";

  return null;
}

/** حل گروه معتبر برنامه (گروه انتخابی یا گروه پیش‌فرض دوره) */
async function resolveScheduleGroup(
  tx: Prisma.TransactionClient,
  courseId: number,
  groupIdInput: number | null
): Promise<number | null> {
  if (groupIdInput) {
    const group = await tx.courseGroup.findFirst({
      where: { id: groupIdInput, courseId },
      select: { id: true },
    });
    return group ? group.id : null;
  }
  return findDefaultGroupId(courseId);
}

function makeOpKey(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** ایجاد برنامه هفتگی جدید — فقط ادمین */
export async function createScheduleAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsed = parseScheduleForm(formData);
  if ("error" in parsed) return { error: parsed.error };
  const input = parsed.input;

  let slot: ScheduleSlotWithRelations;
  try {
    slot = await withScheduleLock(() =>
      db.$transaction(async (tx) => {
        // برنامه باید به گروه معتبری از همین دوره تعلق داشته باشد
        const groupId = await resolveScheduleGroup(tx, input.courseId, input.groupId);
        if (!groupId) throw new ScheduleConflictError("گروه انتخاب‌شده برای این دوره معتبر نیست.");

        const relationError = await validateCourseTeacher(
          tx,
          input.courseId,
          input.teacherId,
          groupId
        );
        if (relationError) throw new ScheduleConflictError(relationError);

        const conflicts = await findScheduleConflicts(tx, { ...input, groupId });
        const conflictMessage = describeConflicts(conflicts);
        if (conflictMessage) throw new ScheduleConflictError(conflictMessage);

        return tx.scheduleSlot.create({
          data: {
            courseId: input.courseId,
            groupId,
            teacherId: input.teacherId,
            weekday: input.weekday,
            startMinutes: input.startMinutes,
            endMinutes: input.endMinutes,
            validFrom: input.validFrom,
            validTo: input.validTo,
            location: input.location,
            description: input.description,
            isActive: input.isActive,
            createdById: admin.id,
          },
          include: SCHEDULE_SLOT_INCLUDE,
        });
      })
    );
  } catch (error) {
    if (error instanceof ScheduleConflictError) return { error: error.message };
    console.error("[schedule:create]", error instanceof Error ? error.message : error);
    return { error: "ثبت برنامه با خطا مواجه شد. دوباره تلاش کنید." };
  }

  await notifyScheduleOperation({ slot, action: "CREATED", opKey: makeOpKey() });
  await writeAudit({
    actor: admin,
    action: "SCHEDULE_CREATED",
    entityType: "ScheduleSlot",
    entityId: slot.id,
    details: {
      course: slot.course.title,
      teacher: slot.teacher.fullName,
      when: describeSlot(slot),
      validFrom: input.validFromInput,
    },
  });

  refreshSchedulePages();
  return {
    success: `برنامه «${slot.course.title}» برای ${describeSlot(slot)} ثبت شد.`,
  };
}

/** ویرایش برنامه هفتگی — برنامه فعلی از بررسی تداخل با خودش مستثنا می‌شود */
export async function updateScheduleAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه برنامه نامعتبر است." };

  const parsed = parseScheduleForm(formData);
  if ("error" in parsed) return { error: parsed.error };
  const input = parsed.input;

  let slot: ScheduleSlotWithRelations;
  let previousTeacherId: number | null = null;
  try {
    slot = await withScheduleLock(() =>
      db.$transaction(async (tx) => {
        const existing = await tx.scheduleSlot.findUnique({
          where: { id },
          select: { id: true, teacherId: true },
        });
        if (!existing) throw new ScheduleConflictError("برنامه موردنظر پیدا نشد.");
        previousTeacherId = existing.teacherId;

        const groupId = await resolveScheduleGroup(tx, input.courseId, input.groupId);
        if (!groupId) throw new ScheduleConflictError("گروه انتخاب‌شده برای این دوره معتبر نیست.");

        const relationError = await validateCourseTeacher(
          tx,
          input.courseId,
          input.teacherId,
          groupId
        );
        if (relationError) throw new ScheduleConflictError(relationError);

        const conflicts = await findScheduleConflicts(tx, { ...input, groupId }, id);
        const conflictMessage = describeConflicts(conflicts);
        if (conflictMessage) throw new ScheduleConflictError(conflictMessage);

        return tx.scheduleSlot.update({
          where: { id },
          data: {
            courseId: input.courseId,
            groupId,
            teacherId: input.teacherId,
            weekday: input.weekday,
            startMinutes: input.startMinutes,
            endMinutes: input.endMinutes,
            validFrom: input.validFrom,
            validTo: input.validTo,
            location: input.location,
            description: input.description,
            isActive: input.isActive,
          },
          include: SCHEDULE_SLOT_INCLUDE,
        });
      })
    );
  } catch (error) {
    if (error instanceof ScheduleConflictError) return { error: error.message };
    console.error("[schedule:update]", error instanceof Error ? error.message : error);
    return { error: "ویرایش برنامه با خطا مواجه شد. دوباره تلاش کنید." };
  }

  await notifyScheduleOperation({
    slot,
    action: "UPDATED",
    opKey: makeOpKey(),
    previousTeacherId,
  });
  await writeAudit({
    actor: admin,
    action: "SCHEDULE_UPDATED",
    entityType: "ScheduleSlot",
    entityId: slot.id,
    details: {
      course: slot.course.title,
      teacher: slot.teacher.fullName,
      previousTeacherId,
      when: describeSlot(slot),
    },
  });

  refreshSchedulePages();
  return { success: "برنامه هفتگی به‌روزرسانی شد." };
}

/** فعال/غیرفعال کردن برنامه — سوابق جلسات و حضور دست‌نخورده می‌ماند */
export async function setScheduleActiveAction(
  id: number,
  isActive: boolean
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه برنامه نامعتبر است." };

  const existing = await db.scheduleSlot.findUnique({
    where: { id },
    include: SCHEDULE_SLOT_INCLUDE,
  });
  if (!existing) return { error: "برنامه موردنظر پیدا نشد." };

  const slot = await db.scheduleSlot.update({
    where: { id },
    data: { isActive },
    include: SCHEDULE_SLOT_INCLUDE,
  });

  await notifyScheduleOperation({
    slot,
    action: isActive ? "REACTIVATED" : "DEACTIVATED",
    opKey: makeOpKey(),
  });
  await writeAudit({
    actor: admin,
    action: isActive ? "SCHEDULE_REACTIVATED" : "SCHEDULE_DEACTIVATED",
    entityType: "ScheduleSlot",
    entityId: slot.id,
    details: { course: slot.course.title, when: describeSlot(slot) },
  });

  refreshSchedulePages();
  return { success: isActive ? "برنامه دوباره فعال شد." : "برنامه غیرفعال شد." };
}

function deniedScheduleChunk(): ScheduleChunk {
  return { rows: [], total: 0, nextOffset: null, error: "دسترسی غیرمجاز است." };
}

function invalidScheduleChunk(): ScheduleChunk {
  return { rows: [], total: 0, nextOffset: null, error: "درخواست نامعتبر است." };
}

/** پنل ادمین — «بارگذاری بیشتر» برنامه‌های هفتگی با فیلتر سمت سرور */
export async function loadMoreAdminSchedulesAction(input: {
  courseId?: number | null;
  teacherId?: number | null;
  status?: string;
  q?: string;
  offset?: number;
}): Promise<ScheduleChunk> {
  const admin = await requireAdminApi();
  if (!admin) return deniedScheduleChunk();

  const offset = input?.offset ?? 0;
  if (!Number.isInteger(offset) || offset < 0 || offset > SCHEDULE_MAX_OFFSET) {
    return invalidScheduleChunk();
  }

  const courseId = input?.courseId ?? null;
  if (courseId !== null && (!Number.isInteger(courseId) || courseId <= 0)) {
    return invalidScheduleChunk();
  }
  const teacherId = input?.teacherId ?? null;
  if (teacherId !== null && (!Number.isInteger(teacherId) || teacherId <= 0)) {
    return invalidScheduleChunk();
  }

  const status = input?.status ?? "all";
  if (!isScheduleStatusFilter(status)) return invalidScheduleChunk();

  return loadAdminScheduleChunk({
    courseId,
    teacherId,
    status,
    q: typeof input?.q === "string" ? input.q : "",
    offset,
  });
}

/** حذف برنامه — فقط خود برنامه؛ هیچ جلسه/حضور/امتیازی حذف نمی‌شود */
export async function deleteScheduleAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه برنامه نامعتبر است." };

  const existing = await db.scheduleSlot.findUnique({
    where: { id },
    include: SCHEDULE_SLOT_INCLUDE,
  });
  if (!existing) return { error: "برنامه موردنظر پیدا نشد." };

  await db.scheduleSlot.delete({ where: { id } });

  await notifyScheduleOperation({ slot: existing, action: "DELETED", opKey: makeOpKey() });
  await writeAudit({
    actor: admin,
    action: "SCHEDULE_DELETED",
    entityType: "ScheduleSlot",
    entityId: id,
    details: { course: existing.course.title, when: describeSlot(existing) },
  });

  refreshSchedulePages();
  return { success: "برنامه هفتگی حذف شد." };
}
