"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { getStorage } from "@/lib/storage";
import { requireAdminApi } from "@/lib/guards";
import { writeAudit } from "@/lib/audit";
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
  phoneSchema,
  nationalIdSchema,
  parentPhoneSchema,
  deactivationInputSchema,
  firstZodError,
  fdString,
  fdBool,
} from "@/lib/validation";

export interface ActionState {
  error?: string;
  success?: string;
  /** رمز عبور ایجادشده — فقط یک‌بار برای نمایش به مدیر */
  generatedPassword?: string;
}

function refreshStudents() {
  revalidatePath("/admin/students");
  revalidatePath("/admin");
}

export async function createStudentAction(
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

  // شماره تماس — اختیاری؛ فقط ادمین آن را می‌بیند
  const phoneParsed = phoneSchema.safeParse(fdString(formData, "phone"));
  if (!phoneParsed.success) return { error: phoneParsed.error.issues[0]?.message ?? "شماره تماس معتبر نیست" };

  // کد ملی و شماره تماس والدین — هر دو فقط در پنل ادمین نمایش داده می‌شوند
  const nationalIdParsed = nationalIdSchema.safeParse(fdString(formData, "nationalId"));
  if (!nationalIdParsed.success) {
    return { error: nationalIdParsed.error.issues[0]?.message ?? "کد ملی معتبر نیست" };
  }

  const parentPhoneParsed = parentPhoneSchema.safeParse(fdString(formData, "parentPhone"));
  if (!parentPhoneParsed.success) {
    return { error: parentPhoneParsed.error.issues[0]?.message ?? "شماره تماس والدین معتبر نیست" };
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
        role: "STUDENT",
        isActive,
        phone: phoneParsed.data,
        nationalId: nationalIdParsed.data,
        parentPhone: parentPhoneParsed.data,
      },
    });
  } catch (error) {
    if (isNationalIdUniqueViolation(error)) return { error: DUPLICATE_NATIONAL_ID_MESSAGE };
    if (isUniqueViolation(error)) {
      return { error: "این نام کاربری قبلاً ثبت شده است. نام دیگری انتخاب کنید." };
    }
    throw error;
  }

  refreshStudents();
  return { success: `هنرجوی «${fullName}» با موفقیت ساخته شد.`, generatedPassword: password };
}

export async function updateStudentAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه هنرجو نامعتبر است." };

  const parsed = studentUpdateSchema.safeParse({
    fullName: fdString(formData, "fullName"),
    username: fdString(formData, "username"),
    isActive: fdBool(formData, "isActive"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const phoneParsed = phoneSchema.safeParse(fdString(formData, "phone"));
  if (!phoneParsed.success) return { error: phoneParsed.error.issues[0]?.message ?? "شماره تماس معتبر نیست" };

  const nationalIdParsed = nationalIdSchema.safeParse(fdString(formData, "nationalId"));
  if (!nationalIdParsed.success) {
    return { error: nationalIdParsed.error.issues[0]?.message ?? "کد ملی معتبر نیست" };
  }

  const parentPhoneParsed = parentPhoneSchema.safeParse(fdString(formData, "parentPhone"));
  if (!parentPhoneParsed.success) {
    return { error: parentPhoneParsed.error.issues[0]?.message ?? "شماره تماس والدین معتبر نیست" };
  }

  const student = await db.user.findFirst({
    where: { id, role: "STUDENT" },
  });
  if (!student) return { error: "هنرجوی موردنظر پیدا نشد." };

  if (parsed.data.username !== student.username) {
    const taken = await db.user.findUnique({ where: { username: parsed.data.username } });
    if (taken) return { error: "این نام کاربری قبلاً ثبت شده است. نام دیگری انتخاب کنید." };
  }

  // کد ملی خود این هنرجو تعارض محسوب می‌شود؛ فقط تغییر واقعی مقدار بررسی می‌شود
  // تا حساب‌های قدیمی دارای تعارض هم بتوانند سایر اطلاعاتشان را ویرایش کنند.
  if (
    nationalIdParsed.data !== student.nationalId &&
    (await isNationalIdTaken(nationalIdParsed.data, id))
  ) {
    return { error: DUPLICATE_NATIONAL_ID_MESSAGE };
  }

  // آپدیت ۱۰ — ویرایش فرم وضعیت حساب:
  // غیرفعال‌سازی از این مسیر، اطلاعیه قبلی را پاک می‌کند (وضعیت بدون اطلاعیه)
  // و فعال‌سازی، اطلاعیه قبلی را کامل حذف می‌کند.
  const statusPatch = !parsed.data.isActive
    ? {
        deactivationReason: null,
        deactivationAmount: null,
        deactivationPayUrl: null,
        deactivationPayTitle: null,
        deactivatedAt: student.isActive ? new Date() : student.deactivatedAt ?? new Date(),
        deactivatedById: student.isActive ? admin.id : student.deactivatedById ?? admin.id,
      }
    : {
        deactivationReason: null,
        deactivationAmount: null,
        deactivationPayUrl: null,
        deactivationPayTitle: null,
        deactivatedAt: null,
        deactivatedById: null,
      };

  try {
    await db.user.update({
      where: { id },
      data: {
        ...parsed.data,
        phone: phoneParsed.data,
        nationalId: nationalIdParsed.data,
        parentPhone: parentPhoneParsed.data,
        ...statusPatch,
      },
    });
  } catch (error) {
    if (isNationalIdUniqueViolation(error)) return { error: DUPLICATE_NATIONAL_ID_MESSAGE };
    if (isUniqueViolation(error)) {
      return { error: "این نام کاربری قبلاً ثبت شده است. نام دیگری انتخاب کنید." };
    }
    throw error;
  }

  // اگر حساب غیرفعال شود، نشست‌های فعال او هم بی‌اعتبار می‌شوند
  if (!parsed.data.isActive && student.isActive) {
    await db.authSession.deleteMany({ where: { userId: id } });
  }

  refreshStudents();
  return { success: "اطلاعات هنرجو به‌روزرسانی شد." };
}

export async function resetStudentPasswordAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه هنرجو نامعتبر است." };

  const parsed = passwordResetSchema.safeParse({
    password: formData.get("password") ?? "",
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const student = await db.user.findFirst({ where: { id, role: "STUDENT" } });
  if (!student) return { error: "هنرجوی موردنظر پیدا نشد." };

  await db.user.update({
    where: { id },
    data: { passwordHash: await hashPassword(parsed.data.password) },
  });

  // با تغییر رمز، همه نشست‌های قبلی بی‌اعتبار می‌شوند
  await db.authSession.deleteMany({ where: { userId: id } });

  refreshStudents();
  return {
    success: "رمز عبور با موفقیت تغییر کرد. رمز جدید را در اختیار هنرجو قرار دهید.",
    generatedPassword: parsed.data.password,
  };
}

/** فعال/غیرفعال‌سازی حساب (بدون فرم — از طریق کلید وضعیت) */
export async function toggleStudentActiveAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const student = await db.user.findFirst({ where: { id, role: "STUDENT" } });
  if (!student) return { error: "هنرجوی موردنظر پیدا نشد." };

  const isActive = !student.isActive;
  await db.user.update({
    where: { id },
    data: isActive
      ? {
          isActive: true,
          deactivationReason: null,
          deactivationAmount: null,
          deactivationPayUrl: null,
          deactivationPayTitle: null,
          deactivatedAt: null,
          deactivatedById: null,
        }
      : { isActive: false, deactivatedAt: new Date(), deactivatedById: admin.id },
  });
  if (!isActive) {
    await db.authSession.deleteMany({ where: { userId: id } });
  }

  refreshStudents();
  return { success: isActive ? "حساب هنرجو فعال شد." : "حساب هنرجو غیرفعال شد." };
}

// ===============================================================
// آپدیت ۱۰ — غیرفعال‌سازی هنرجو با اطلاعیه اختصاصی (فقط ADMIN)
// ===============================================================

/**
 * غیرفعال‌سازی حساب هنرجو همراه با علت (اختیاری)، مبلغ بدهی (اختیاری) و
 * لینک پرداخت اختصاصی همین هنرجو (اختیاری).
 *
 * - فقط ADMIN (بررسی سمت سرور؛ مدرس و هنرجو دسترسی ندارند)
 * - همه ورودی‌ها با Zod اعتبارسنجی می‌شوند (فقط HTTPS برای لینک پرداخت)
 * - نشست‌های فعال هنرجو (شامل نشست صفحه اطلاعیه) بی‌درنگ باطل می‌شوند
 * - رویداد در Audit Log ثبت می‌شود؛ متن علت و مبلغ در لاگ ذخیره نمی‌شود
 */
export async function deactivateStudentAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه هنرجو نامعتبر است." };

  const parsed = deactivationInputSchema.safeParse({
    reason: fdString(formData, "reason"),
    amount: fdString(formData, "amount"),
    payUrl: fdString(formData, "payUrl"),
    payTitle: fdString(formData, "payTitle"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const student = await db.user.findFirst({ where: { id, role: "STUDENT" } });
  if (!student) return { error: "هنرجوی موردنظر پیدا نشد." };

  const { reason, amount, payUrl, payTitle } = parsed.data;

  await db.$transaction([
    db.user.update({
      where: { id },
      data: {
        isActive: false,
        deactivationReason: reason,
        deactivationAmount: amount,
        deactivationPayUrl: payUrl,
        deactivationPayTitle: payUrl ? payTitle?.slice(0, 60) ?? null : null,
        deactivatedAt: new Date(),
        deactivatedById: admin.id,
      },
    }),
    // ابطال فوری همه نشست‌های قبلی هنرجو
    db.authSession.deleteMany({ where: { userId: id } }),
  ]);

  await writeAudit({
    actor: admin,
    action: "STUDENT_DEACTIVATED_WITH_NOTICE",
    entityType: "User",
    entityId: id,
    // فقط وجود یا نبود اطلاعات ثبت می‌شود؛ متن علت و مبلغ در لاگ نمی‌آید
    details: {
      role: "STUDENT",
      hasReason: Boolean(reason),
      hasAmount: amount !== null,
      hasPayUrl: Boolean(payUrl),
    },
  });

  refreshStudents();
  return { success: `حساب «${student.fullName}» غیرفعال شد و اطلاعیه ثبت گردید.` };
}

/** فعال‌سازی مجدد حساب هنرجو — فقط ADMIN؛ اطلاعیه، مبلغ و لینک قبلی پاک می‌شوند */
export async function reactivateStudentAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const student = await db.user.findFirst({ where: { id, role: "STUDENT" } });
  if (!student) return { error: "هنرجوی موردنظر پیدا نشد." };
  if (student.isActive) return { error: "این حساب از قبل فعال است." };

  await db.$transaction([
    db.user.update({
      where: { id },
      data: {
        isActive: true,
        deactivationReason: null,
        deactivationAmount: null,
        deactivationPayUrl: null,
        deactivationPayTitle: null,
        deactivatedAt: null,
        deactivatedById: null,
      },
    }),
    db.authSession.deleteMany({ where: { userId: id } }),
  ]);

  await writeAudit({
    actor: admin,
    action: "STUDENT_REACTIVATED",
    entityType: "User",
    entityId: id,
    details: { role: "STUDENT", noticeCleared: true },
  });

  refreshStudents();
  return { success: `حساب «${student.fullName}» فعال شد و اطلاعیه قبلی حذف گردید.` };
}

export async function deleteStudentAction(id: number): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const student = await db.user.findFirst({ where: { id, role: "STUDENT" } });
  if (!student) return { error: "هنرجوی موردنظر پیدا نشد." };

  // کلید فایل‌های پیوست تیکت‌های این هنرجو را قبل از حذف جمع می‌کنیم
  const ticketAttachments = await db.ticketAttachment.findMany({
    where: { ticketMessage: { ticket: { studentId: id } } },
    select: { filePath: true },
  });
  const fileKeys = ticketAttachments
    .map((a) => a.filePath)
    .filter((k): k is string => Boolean(k));

  // حذف هماهنگ: نشست‌ها، پیام‌ها، تیکت‌ها و ثبت‌نام‌ها (به شکل صریح و تضمین‌شده)
  await db.$transaction([
    db.authSession.deleteMany({ where: { userId: id } }),
    db.message.deleteMany({ where: { studentId: id } }),
    db.ticket.deleteMany({ where: { studentId: id } }), // پیام‌ها و پیوست‌ها هم Cascade می‌شوند
    db.courseEnrollment.deleteMany({ where: { studentId: id } }),
    db.user.delete({ where: { id } }),
  ]);

  // پاک‌سازی فایل‌های پیوست از فضای ذخیره‌سازی (best-effort)
  const storage = getStorage();
  await Promise.allSettled(fileKeys.map((key) => storage.delete(key)));

  refreshStudents();
  revalidatePath("/admin/courses");
  revalidatePath("/admin/tickets");
  return { success: `هنرجوی «${student.fullName}» حذف شد.` };
}

/** تخصیص چند دوره به هنرجو (جایگزینی کامل فهرست) */
export async function setStudentCoursesAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const id = Number(fdString(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "شناسه هنرجو نامعتبر است." };

  const student = await db.user.findFirst({ where: { id, role: "STUDENT" } });
  if (!student) return { error: "هنرجوی موردنظر پیدا نشد." };

  const courseIds = formData
    .getAll("courseIds")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);

  const validCourses = await db.course.findMany({
    where: { id: { in: courseIds } },
    select: { id: true },
  });

  await db.$transaction([
    db.courseEnrollment.deleteMany({ where: { studentId: id } }),
    db.courseEnrollment.createMany({
      data: validCourses.map((c) => ({ studentId: id, courseId: c.id })),
    }),
  ]);

  refreshStudents();
  revalidatePath(`/admin/courses`);
  return {
    success: validCourses.length
      ? `دوره‌های هنرجو ذخیره شد (${validCourses.length} دوره).`
      : "هیچ دوره‌ای به این هنرجو تخصیص نیافت.",
  };
}
