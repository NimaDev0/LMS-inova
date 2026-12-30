"use server";

import { z } from "zod";
import { requireTeacherApi } from "@/lib/guards";
import { grantPositive } from "@/lib/attendance-positive";

const input = z.object({
  sessionId: z.number().int().positive().max(2147483647),
  studentId: z.number().int().positive().max(2147483647),
  requestId: z.string().regex(/^[0-9a-f]{32}$/),
});

export async function givePositive(data: z.infer<typeof input>) {
  const parsed = input.safeParse(data);
  if (!parsed.success) return null;
  const teacher = await requireTeacherApi();
  if (!teacher) return null;
  const { sessionId, studentId, requestId } = parsed.data;
  return grantPositive(teacher.id, sessionId, studentId, requestId);
}
