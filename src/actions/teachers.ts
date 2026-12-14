"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { requireAdminApi } from "@/lib/guards";
import {
  DUPLICATE_NATIONAL_ID_MESSAGE,
  isNationalIdTaken,
  isNationalIdUniqueViolation,
  isUniqueViolation,
} from "@/lib/national-id";
import {
  studentCreateSchema,
  studentUpdateSchema,
  passwordResetSchema,
  nationalIdSchema,
  firstZodError,
  fdString,
  fdBool,
} from "@/lib/validation";
import type { ActionState } from "@/actions/students";

function refreshTeachers() {
  revalidatePath("/admin/teachers");
  revalidatePath("/admin");
  revalidatePath("/teacher");
}

export async function createTeacherAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsed = studentCreateSchema.safeParse({
    fullName: fdString(formData, "fullName"),
    username: fdString(formData, "username"),
    password: formData.get("password") ?? "",
    isActive: fdBool(formData, "isActive"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  // کد ملی مدرس — فقط در پنل ادمین نمایش داده می‌شود
  const nationalIdParsed = nationalIdSchema.safeParse(fdString(formData, "nationalId"));
  if (!nationalIdParsed.success) {
    return { error: nationalIdParsed.error.issues[0]?.message ?? "کد ملی معتبر نیست" };
  }

  const { fullName, username, password, isActive } = parsed.data;

  const existing = await db.user.findUnique({ where: { username } });
  if (existing) return { error: "این نام کاربری قبلاً ثبت شده است. نام دیگری انتخاب کنید." };

  if (await isNationalIdTaken(nationalIdParsed.data)) {
    return { error: DUPLICATE_NATIONAL_ID_MESSAGE };
  }

  const passwordHash = await hashPassword(password);
  try {
    await db.user.create({
      data: {
        fullName,
        username,
        passwordHash,
        role: "TEACHER",
        isActive,
        nationalId: nationalIdParsed.data,
      },
    });
  } catch (error) {
    if (isNationalIdUniqueViolation(error)) return { error: DUPLICATE_NATIONAL_ID_MESSAGE };
    if (isUniqueViolation(error)) {
      return { error: "این نام کاربری قبلاً ثبت شده است. نام دیگری انتخاب کنید." };
    }
    throw error;
  }

  refreshTeachers();
  return { success: `مدرس «${fullName}» با موفقیت ساخته شد.`, generatedPassword: password };
}

export async function updateTeacherAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه مدرس نامعتبر است." };

  const parsed = studentUpdateSchema.safeParse({
    fullName: fdString(formData, "fullName"),
    username: fdString(formData, "username"),
    isActive: fdBool(formData, "isActive"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const nationalIdParsed = nationalIdSchema.safeParse(fdString(formData, "nationalId"));
  if (!nationalIdParsed.success) {
    return { error: nationalIdParsed.error.issues[0]?.message ?? "کد ملی معتبر نیست" };
  }

  const teacher = await db.user.findFirst({ where: { id, role: "TEACHER" } });
  if (!teacher) return { error: "مدرس موردنظر پیدا نشد." };

  if (parsed.data.username !== teacher.username) {
    const taken = await db.user.findUnique({ where: { username: parsed.data.username } });
    if (taken) return { error: "این نام کاربری قبلاً ثبت شده است. نام دیگری انتخاب کنید." };
  }

  // کد ملی خود این مدرس تعارض محسوب می‌شود؛ فقط تغییر واقعی مقدار بررسی می‌شود
  // تا حساب‌های قدیمی دارای تعارض هم بتوانند سایر اطلاعاتشان را ویرایش کنند.
  if (
    nationalIdParsed.data !== teacher.nationalId &&
    (await isNationalIdTaken(nationalIdParsed.data, id))
  ) {
    return { error: DUPLICATE_NATIONAL_ID_MESSAGE };
  }

  try {
    await db.user.update({
      where: { id },
      data: { ...parsed.data, nationalId: nationalIdParsed.data },
    });
  } catch (error) {
    if (isNationalIdUniqueViolation(error)) return { error: DUPLICATE_NATIONAL_ID_MESSAGE };
    if (isUniqueViolation(error)) {
      return { error: "این نام کاربری قبلاً ثبت شده است. نام دیگری انتخاب کنید." };
    }
    throw error;
  }

  // اگر حساب مدرس غیرفعال شود، نشست‌های فعال او هم بی‌اعتبار می‌شوند
  if (!parsed.data.isActive && teacher.isActive) {
    await db.authSession.deleteMany({ where: { userId: id } });
  }

  refreshTeachers();
  return { success: "اطلاعات مدرس به‌روزرسانی شد." };
}

export async function resetTeacherPasswordAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه مدرس نامعتبر است." };

  const parsed = passwordResetSchema.safeParse({
    password: formData.get("password") ?? "",
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const teacher = await db.user.findFirst({ where: { id, role: "TEACHER" } });
  if (!teacher) return { error: "مدرس موردنظر پیدا نشد." };

  await db.user.update({
    where: { id },
    data: { passwordHash: await hashPassword(parsed.data.password) },
  });

  // با تغییر رمز، همه نشست‌های قبلی بی‌اعتبار می‌شوند
  await db.authSession.deleteMany({ where: { userId: id } });

  refreshTeachers();
  return {
    success: "رمز عبور مدرس تغییر کرد. رمز جدید را در اختیار او قرار دهید.",
    generatedPassword: parsed.data.password,
  };
}

export async function toggleTeacherActiveAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const teacher = await db.user.findFirst({ where: { id, role: "TEACHER" } });
  if (!teacher) return { error: "مدرس موردنظر پیدا نشد." };

  const isActive = !teacher.isActive;
  await db.user.update({ where: { id }, data: { isActive } });
  if (!isActive) {
    await db.authSession.deleteMany({ where: { userId: id } });
  }

  refreshTeachers();
  return { success: isActive ? "حساب مدرس فعال شد." : "حساب مدرس غیرفعال شد." };
}

/**
 * حذف مدرس با حفظ یکپارچگی سوابق:
 * - تخصیص دوره‌ها حذف می‌شود
 * - تیکت‌ها و پیام‌های او حفظ می‌شوند (teacherId/senderId تهی می‌شود؛ نام و نقش به‌صورت snapshot ذخیره است)
 * - نشست‌های فعال او باطل می‌شوند
 */
export async function deleteTeacherAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const teacher = await db.user.findFirst({
    where: { id, role: "TEACHER" },
    include: { _count: { select: { teacherCourses: true, ticketsAsTeacher: true } } },
  });
  if (!teacher) return { error: "مدرس موردنظر پیدا نشد." };

  await db.$transaction([
    db.teacherCourse.deleteMany({ where: { teacherId: id } }),
    db.authSession.deleteMany({ where: { userId: id } }),
    db.user.delete({ where: { id } }),
    // ردیف‌های Ticket/TicketMessage به‌صورت خودکار SetNull می‌شوند و سوابق حفظ می‌گردد
  ]);

  refreshTeachers();
  revalidatePath("/admin/courses");
  return {
    success: `مدرس «${teacher.fullName}» حذف شد. تخصیص ${teacher._count.teacherCourses} دوره برداشته شد و سوابق مکاتبات (${teacher._count.ticketsAsTeacher} مکاتبه) حفظ گردید.`,
  };
}

/**
 * تخصیص «دوره + گروه» به مدرس (جایگزینی کامل فهرست).
 * هر مقدار فرم به شکل `courseId:groupId` است؛ انتخاب گروه اجباری است.
 */
export async function setTeacherCoursesAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه مدرس نامعتبر است." };

  const teacher = await db.user.findFirst({ where: { id, role: "TEACHER" } });
  if (!teacher) return { error: "مدرس موردنظر پیدا نشد." };

  const pairs = formData
    .getAll("assignments")
    .map((value) => String(value).split(":"))
    .map(([courseId, groupId]) => ({ courseId: Number(courseId), groupId: Number(groupId) }))
    .filter(
      (pair) =>
        Number.isInteger(pair.courseId) &&
        pair.courseId > 0 &&
        Number.isInteger(pair.groupId) &&
        pair.groupId > 0
    );

  if (pairs.length === 0) {
    return { error: "حداقل یک گروه را برای این مدرس انتخاب کنید." };
  }

  // فقط گروه‌هایی که واقعاً به همین دوره تعلق دارند پذیرفته می‌شوند
  const groups = await db.courseGroup.findMany({
    where: {
      id: { in: pairs.map((p) => p.groupId) },
      OR: pairs.map((p) => ({ id: p.groupId, courseId: p.courseId })),
    },
    select: { id: true, courseId: true },
  });
  const validGroupIds = new Set(groups.map((g) => g.id));
  const validPairs = pairs.filter((p) => validGroupIds.has(p.groupId));

  if (validPairs.length !== pairs.length) {
    return { error: "گروه انتخاب‌شده با دوره‌اش هم‌خوانی ندارد." };
  }

  await db.$transaction([
    db.teacherCourse.deleteMany({ where: { teacherId: id } }),
    db.teacherCourse.createMany({
      data: groups.map((group) => ({
        teacherId: id,
        courseId: group.courseId,
        groupId: group.id,
      })),
    }),
  ]);

  refreshTeachers();
  revalidatePath("/admin/courses");
  revalidatePath("/teacher");
  return {
    success: `${groups.length} گروه به این مدرس تخصیص یافت.`,
  };
}
