"use server";

/**
 * Server Action «بارگذاری بیشتر» جزوه‌های یک گروه
 *
 * - شناسه دوره/گروه و Cursor از کلاینت می‌آید، اما تعلق گروه به دوره و
 *   دسترسی کاربر سمت سرور بررسی می‌شود.
 * - مدرس فقط برای گروه‌های تخصیص‌یافته خودش پاسخ می‌گیرد؛ ادمین برای همه
 *   گروه‌های دوره.
 * - هر بار حداکثر ۶ جزوه بعدی برگردانده می‌شود.
 */
import { requireUserApi } from "@/lib/guards";
import { findAccessibleSessionGroup } from "@/lib/group-sessions";
import { loadGroupHandoutsMore } from "@/lib/group-handouts";
import {
  decodeHandoutCursor,
  type GroupHandoutChunk,
} from "@/lib/group-handouts-types";

function denied(): GroupHandoutChunk {
  return { handouts: [], nextCursor: null, error: "دسترسی غیرمجاز است." };
}

function invalid(): GroupHandoutChunk {
  return { handouts: [], nextCursor: null, error: "درخواست نامعتبر است." };
}

export async function loadMoreGroupHandoutsAction(input: {
  courseId: number;
  groupId: number;
  cursor: string;
}): Promise<GroupHandoutChunk> {
  const user = await requireUserApi();
  if (!user || (user.role !== "ADMIN" && user.role !== "TEACHER")) return denied();

  const courseId = Number(input?.courseId);
  const groupId = Number(input?.groupId);
  if (
    !Number.isInteger(courseId) ||
    courseId <= 0 ||
    !Number.isInteger(groupId) ||
    groupId <= 0
  ) {
    return invalid();
  }

  const cursor = decodeHandoutCursor(input?.cursor);
  if (!cursor) return invalid();

  // گروه باید متعلق به همین دوره باشد؛ برای مدرس، تخصیص دقیق همان گروه لازم است.
  const allowed = await findAccessibleSessionGroup({
    userId: user.id,
    role: user.role,
    courseId,
    groupId,
  });
  if (!allowed) return denied();

  return loadGroupHandoutsMore({ courseId, groupId, cursor });
}
