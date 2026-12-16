"use server";

/**
 * Server Action «بارگذاری بیشتر» جلسات یک گروه
 *
 * - شناسه دوره/گروه و Cursor از کلاینت می‌آید، اما دسترسی سمت سرور بررسی می‌شود.
 * - مدرس فقط برای گروه‌های تخصیص‌یافته خودش پاسخ می‌گیرد؛ ادمین برای همه گروه‌های دوره.
 * - هر بار حداکثر ۶ جلسه بعدی برگردانده می‌شود و هیچ صفحه‌ای دوباره بارگذاری نمی‌شود.
 */
import { requireUserApi } from "@/lib/guards";
import {
  findAccessibleSessionGroup,
  loadGroupSessionsMore,
} from "@/lib/group-sessions";
import {
  decodeSessionCursor,
  type GroupSessionChunk,
} from "@/lib/group-sessions-types";

function denied(): GroupSessionChunk {
  return { sessions: [], nextCursor: null, error: "دسترسی غیرمجاز است." };
}

function invalid(): GroupSessionChunk {
  return { sessions: [], nextCursor: null, error: "درخواست نامعتبر است." };
}

export async function loadMoreGroupSessionsAction(input: {
  courseId: number;
  groupId: number;
  cursor: string;
}): Promise<GroupSessionChunk> {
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

  const cursor = decodeSessionCursor(input?.cursor);
  if (!cursor) return invalid();

  // گروه باید متعلق به همین دوره باشد؛ برای مدرس، تخصیص دقیق همان گروه لازم است.
  const allowed = await findAccessibleSessionGroup({
    userId: user.id,
    role: user.role,
    courseId,
    groupId,
  });
  if (!allowed) return denied();

  return loadGroupSessionsMore({ courseId, groupId, cursor });
}
