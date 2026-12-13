"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { getStorage } from "@/lib/storage";
import { canManageCourse } from "@/lib/assignments";
import { writeAudit } from "@/lib/audit";
import { notifyMany, NOTIFICATION_TYPES } from "@/lib/notifications";
import { setAssignmentScoresExcluded } from "@/lib/scoring";
import type { ActionState } from "@/actions/students";

function refreshAssignmentPages(assignmentId: number, courseId: number) {
  revalidatePath("/admin/assignments");
  revalidatePath(`/admin/assignments/${assignmentId}`);
  revalidatePath("/teacher/assignments");
  revalidatePath(`/teacher/assignments/${assignmentId}`);
  revalidatePath(`/teacher/courses/${courseId}`);
  revalidatePath("/dashboard/assignments");
  revalidatePath(`/dashboard/assignments/${assignmentId}`);
  revalidatePath("/dashboard");
  revalidatePath("/admin");
  revalidatePath("/teacher");
}

async function loadManagedAssignment(id: number) {
  const user = await getCurrentUser();
  if (!user || !user.isActive) return null;
  const assignment = await db.assignment.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      courseId: true,
      groupId: true,
      isActive: true,
      isArchived: true,
      audienceAll: true,
      publishedAt: true,
    },
  });
  if (!assignment) return null;
  if (!(await canManageCourse(user, assignment.courseId, assignment.groupId))) return null;
  return { user, assignment };
}

/** فعال/غیرفعال کردن تکلیف — داده‌ها و امتیازها حفظ می‌شوند */
export async function toggleAssignmentActiveAction(id: number): Promise<ActionState> {
  const managed = await loadManagedAssignment(id);
  if (!managed) return { error: "دسترسی غیرمجاز است." };
  if (managed.assignment.isArchived) {
    return { error: "تکلیف آرشیوشده را ابتدا بازیابی کنید." };
  }

  const isActive = !managed.assignment.isActive;
  await db.assignment.update({ where: { id }, data: { isActive } });

  await writeAudit({
    actor: managed.user,
    action: isActive ? "ASSIGNMENT_ACTIVATED" : "ASSIGNMENT_DEACTIVATED",
    entityType: "Assignment",
    entityId: id,
    details: { title: managed.assignment.title },
  });

  if (isActive && managed.assignment.publishedAt.getTime() <= Date.now()) {
    const studentIds = await getTargetStudentIds(
      id,
      managed.assignment.courseId,
      managed.assignment.audienceAll
    );
    await notifyMany(studentIds, {
      type: NOTIFICATION_TYPES.ASSIGNMENT_PUBLISHED,
      title: `تکلیف «${managed.assignment.title}» منتشر شد`,
      href: `/dashboard/assignments/${id}`,
      dedupeBase: `notif:assign:${id}:active`,
    });
  }

  refreshAssignmentPages(id, managed.assignment.courseId);
  return { success: isActive ? "تکلیف فعال شد." : "تکلیف غیرفعال شد." };
}

async function getTargetStudentIds(
  assignmentId: number,
  courseId: number,
  audienceAll: boolean
): Promise<number[]> {
  if (audienceAll) {
    const enrollments = await db.courseEnrollment.findMany({
      where: { courseId, student: { isActive: true } },
      select: { studentId: true },
    });
    return enrollments.map((e) => e.studentId);
  }
  const recipients = await db.assignmentRecipient.findMany({
    where: { assignmentId, student: { isActive: true } },
    select: { studentId: true },
  });
  return recipients.map((r) => r.studentId);
}

/**
 * حذف نرم (Archive) — اطلاعات و فایل‌ها حفظ می‌شوند.
 * excludeScores=true: امتیازهای این تکلیف از محاسبات خارج و رتبه‌ها بازسازی می‌شوند.
 */
export async function archiveAssignmentAction(
  id: number,
  excludeScores: boolean
): Promise<ActionState> {
  const managed = await loadManagedAssignment(id);
  if (!managed) return { error: "دسترسی غیرمجاز است." };
  if (managed.assignment.isArchived) return { error: "این تکلیف قبلاً آرشیو شده است." };

  await db.assignment.update({
    where: { id },
    data: {
      isArchived: true,
      isActive: false,
      archivedAt: new Date(),
      archivedById: managed.user.id,
      scoresExcluded: excludeScores,
    },
  });

  await writeAudit({
    actor: managed.user,
    action: "ASSIGNMENT_ARCHIVED",
    entityType: "Assignment",
    entityId: id,
    details: { title: managed.assignment.title, excludeScores },
  });

  if (excludeScores) {
    await setAssignmentScoresExcluded({ assignmentId: id, exclude: true, actor: managed.user });
  }

  refreshAssignmentPages(id, managed.assignment.courseId);
  return {
    success: excludeScores
      ? "تکلیف آرشیو شد و امتیازهای آن از محاسبات خارج گردید."
      : "تکلیف آرشیو شد؛ اطلاعات و امتیازها حفظ شدند.",
  };
}

/** بازیابی تکلیف آرشیوشده */
export async function restoreAssignmentAction(
  id: number,
  restoreScores: boolean
): Promise<ActionState> {
  const managed = await loadManagedAssignment(id);
  if (!managed) return { error: "دسترسی غیرمجاز است." };
  if (!managed.assignment.isArchived) return { error: "این تکلیف آرشیو نشده است." };

  await db.assignment.update({
    where: { id },
    data: {
      isArchived: false,
      archivedAt: null,
      archivedById: null,
      scoresExcluded: restoreScores ? false : true,
    },
  });

  await writeAudit({
    actor: managed.user,
    action: "ASSIGNMENT_RESTORED",
    entityType: "Assignment",
    entityId: id,
    details: { title: managed.assignment.title, restoreScores },
  });

  if (restoreScores) {
    await setAssignmentScoresExcluded({ assignmentId: id, exclude: false, actor: managed.user });
  }

  refreshAssignmentPages(id, managed.assignment.courseId);
  return { success: "تکلیف بازیابی شد." };
}

/** حذف یک فایل راهنما از تکلیف */
export async function deleteAssignmentAttachmentAction(
  attachmentId: number
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user || !user.isActive) return { error: "دسترسی غیرمجاز است." };

  const attachment = await db.assignmentAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      assignment: { select: { id: true, courseId: true, groupId: true, title: true } },
    },
  });
  if (!attachment) return { error: "فایل موردنظر پیدا نشد." };
  if (!(await canManageCourse(user, attachment.assignment.courseId, attachment.assignment.groupId))) {
    return { error: "دسترسی غیرمجاز است." };
  }

  await db.assignmentAttachment.delete({ where: { id: attachmentId } });
  await getStorage().delete(attachment.filePath).catch(() => false);

  await writeAudit({
    actor: user,
    action: "ASSIGNMENT_ATTACHMENT_DELETED",
    entityType: "Assignment",
    entityId: attachment.assignment.id,
    details: { file: attachment.originalName },
  });

  refreshAssignmentPages(attachment.assignment.id, attachment.assignment.courseId);
  return { success: "فایل راهنما حذف شد." };
}
