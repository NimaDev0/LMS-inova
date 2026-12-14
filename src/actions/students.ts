"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { getStorage } from "@/lib/storage";
import { requireAdminApi } from "@/lib/guards";
import { writeAudit } from "@/lib/audit";
import { faNumber } from "@/lib/utils";
import { resolveEnrollmentGrouping } from "@/lib/course-groups";
import {
  runGroupTransfer,
  type GroupTransferInvalid,
  type GroupTransferMove,
  type GroupTransferOutcome,
  type GroupTransferSkip,
} from "@/lib/student-group-transfer";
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
  bulkGroupTransferSchema,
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

/**
 * تخصیص دوره به هنرجو — هر ثبت‌نام «دوره + گروه» است.
 * انتخاب گروه اجباری است و بدون آن هیچ ثبت‌نامی نوشته نمی‌شود (کنترل سمت سرور).
 * برای دوره‌ای که از قبل ثبت‌نام دارد، فقط گروه عوض می‌شود تا سوابق حفظ شود.
 */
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

  const courseIds = [
    ...new Set(
      formData
        .getAll("courseIds")
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0)
    ),
  ];

  const validCourses = courseIds.length
    ? await db.course.findMany({
        where: { id: { in: courseIds } },
        select: { id: true, title: true },
      })
    : [];

  const groups = validCourses.length
    ? await db.courseGroup.findMany({
        where: { courseId: { in: validCourses.map((course) => course.id) } },
        select: { id: true, courseId: true, code: true, isActive: true },
      })
    : [];
  const grouping = resolveEnrollmentGrouping({
    courses: validCourses,
    groups,
    selections: validCourses.map((course) => {
      const raw = formData.get(`group-${course.id}`);
      const parsed = typeof raw === "string" ? Number(raw) : Number.NaN;
      return {
        courseId: course.id,
        groupId: Number.isInteger(parsed) && parsed > 0 ? parsed : null,
      };
    }),
  });
  if (!grouping.rows) {
    return { error: grouping.error ?? "انتخاب گروه معتبر نیست." };
  }

  const rows = grouping.rows.map((row) => ({ studentId: id, ...row }));

  const existing = await db.courseEnrollment.findMany({
    where: { studentId: id },
    select: { id: true, courseId: true, groupId: true },
  });
  const existingByCourse = new Map(existing.map((row) => [row.courseId, row]));
  const keepCourseIds = new Set(rows.map((row) => row.courseId));
  const changes: { courseId: number; fromGroupId: number | null; toGroupId: number }[] = [];

  await db.$transaction(async (tx) => {
    for (const enrollment of existing) {
      if (!keepCourseIds.has(enrollment.courseId)) {
        await tx.courseEnrollment.delete({ where: { id: enrollment.id } });
      }
    }
    for (const row of rows) {
      const current = existingByCourse.get(row.courseId);
      if (!current) {
        await tx.courseEnrollment.create({ data: row });
        changes.push({ courseId: row.courseId, fromGroupId: null, toGroupId: row.groupId });
      } else if (current.groupId !== row.groupId) {
        await tx.courseEnrollment.update({
          where: { id: current.id },
          data: { groupId: row.groupId },
        });
        changes.push({
          courseId: row.courseId,
          fromGroupId: current.groupId,
          toGroupId: row.groupId,
        });
      }
    }
  });

  if (changes.length > 0) {
    await writeAudit({
      actor: admin,
      action: "STUDENT_COURSES_UPDATED",
      entityType: "User",
      entityId: id,
      details: {
        changes: changes.map((change) => ({
          courseId: change.courseId,
          groupId: change.toGroupId,
          fromGroupId: change.fromGroupId,
          toGroupId: change.toGroupId,
        })),
      },
    });
  }

  refreshStudents();
  revalidatePath(`/admin/courses`);
  return {
    success: rows.length
      ? `دوره‌ها و گروه‌های هنرجو ذخیره شد (${rows.length} ثبت‌نام).`
      : "همه دوره‌های این هنرجو برداشته شد.",
  };
}

/**
 * انتقال صریح هنرجو بین گروه‌های یک دوره (فقط ادمین).
 * سوابق گروه قبلی (حضور، نمره، کارنامه) با groupId قبلی دست‌نخورده می‌مانند.
 * هسته منطق با انتقال گروهی مشترک است (`runGroupTransfer`).
 */
export async function transferStudentGroupAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const studentId = Number(fdString(formData, "studentId"));
  const courseId = Number(fdString(formData, "courseId"));
  const groupId = Number(fdString(formData, "groupId"));
  if (!Number.isInteger(studentId) || studentId <= 0) return { error: "شناسه هنرجو نامعتبر است." };
  if (!Number.isInteger(courseId) || courseId <= 0) return { error: "شناسه دوره نامعتبر است." };
  if (!Number.isInteger(groupId) || groupId <= 0) return { error: "انتخاب گروه مقصد الزامی است." };

  const outcome = await runGroupTransfer({ studentIds: [studentId], courseId, groupId });
  if (!outcome.ok) return { error: singleTransferErrorMessage(outcome) };

  const move = outcome.moved[0]!;
  await writeAudit({
    actor: admin,
    action: "STUDENT_GROUP_TRANSFERRED",
    entityType: "CourseEnrollment",
    entityId: move.enrollmentId,
    details: {
      studentId: move.studentId,
      courseId,
      groupId: outcome.target.id,
      fromGroupId: move.fromGroupId,
      toGroupId: outcome.target.id,
      fromGroupCode: move.fromGroupCode,
      toGroupCode: outcome.target.code,
      courseTitle: outcome.courseTitle,
    },
  });

  refreshStudents();
  revalidatePath(`/admin/courses`);
  return {
    success: `«${move.fullName}» از گروه ${move.fromGroupCode ?? "بدون گروه"} به گروه ${
      outcome.target.code
    } منتقل شد.`,
  };
}

/** پیام دقیق انتقال تکی بر اساس دلیل خطای هسته مشترک */
function singleTransferErrorMessage(
  outcome: Extract<GroupTransferOutcome, { ok: false }>
): string {
  if (outcome.code === "INVALID_STUDENTS") {
    const reason = outcome.invalid[0]?.reason;
    if (reason === "NOT_ENROLLED") return "این هنرجو در این دوره ثبت‌نام نشده است.";
    if (reason === "NOT_STUDENT") return "کاربر انتخاب‌شده هنرجو نیست.";
  }
  if (outcome.code === "NOTHING_TO_MOVE") return "هنرجو از قبل در همین گروه است.";
  return outcome.message;
}

export interface BulkGroupTransferResult {
  error?: string;
  success?: string;
  movedCount?: number;
  moved?: GroupTransferMove[];
  skipped?: GroupTransferSkip[];
  invalid?: GroupTransferInvalid[];
}

/**
 * انتقال گروهی هنرجویان به گروه مقصد در همان دوره (فقط ادمین).
 * این عملیات «Move» است: عضویت فعال از گروه مبدأ برداشته و در گروه مقصد
 * ثبت می‌شود. اگر حتی یک شناسه نامعتبر باشد هیچ تغییری ثبت نمی‌شود.
 */
export async function bulkTransferStudentGroupAction(
  input: unknown
): Promise<BulkGroupTransferResult> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsed = bulkGroupTransferSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const outcome = await runGroupTransfer(parsed.data);
  if (!outcome.ok) {
    return { error: outcome.message, invalid: outcome.invalid };
  }

  for (const move of outcome.moved) {
    await writeAudit({
      actor: admin,
      action: "STUDENT_GROUP_TRANSFERRED",
      entityType: "CourseEnrollment",
      entityId: move.enrollmentId,
      details: {
        studentId: move.studentId,
        courseId: parsed.data.courseId,
        groupId: outcome.target.id,
        fromGroupId: move.fromGroupId,
        toGroupId: outcome.target.id,
        fromGroupCode: move.fromGroupCode,
        toGroupCode: outcome.target.code,
        courseTitle: outcome.courseTitle,
        bulk: true,
      },
    });
  }

  refreshStudents();
  revalidatePath("/admin/courses");
  revalidatePath(`/admin/courses/${parsed.data.courseId}`);

  const skippedNote =
    outcome.skipped.length > 0
      ? ` ${faNumber(outcome.skipped.length)} هنرجو از قبل در این گروه بود و تغییری نکرد.`
      : "";
  return {
    success: `${faNumber(outcome.moved.length)} هنرجو از دوره «${outcome.courseTitle}» به گروه «${outcome.target.code}» منتقل شدند.${skippedNote}`,
    movedCount: outcome.moved.length,
    moved: outcome.moved,
    skipped: outcome.skipped,
  };
}
