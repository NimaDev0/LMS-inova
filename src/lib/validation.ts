import { z } from "zod";
import { jalaliStringToStorageDate, parseJalaliParts } from "@/lib/jalali";

// ---------- ثابت‌ها ----------

export const ROLES = { ADMIN: "ADMIN", TEACHER: "TEACHER", STUDENT: "STUDENT" } as const;
export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "مدیر سامانه",
  TEACHER: "مدرس",
  STUDENT: "هنرجو",
};

export const TICKET_STATUSES = { OPEN: "OPEN", ANSWERED: "ANSWERED", CLOSED: "CLOSED" } as const;
export type TicketStatus = (typeof TICKET_STATUSES)[keyof typeof TICKET_STATUSES];

export const TICKET_STATUS_LABELS: Record<string, string> = {
  OPEN: "باز (در انتظار پاسخ)",
  ANSWERED: "پاسخ داده شده",
  CLOSED: "بسته شده",
};

/** وضعیت‌های قدیمی سیستم پیام نسخه ۱ (فقط برای داده‌های Legacy) */
export const MESSAGE_STATUSES = { PENDING: "PENDING", ANSWERED: "ANSWERED" } as const;

export const MATERIAL_TYPES = { FILE: "FILE", VIDEO_LINK: "VIDEO_LINK" } as const;
export type MaterialType = (typeof MATERIAL_TYPES)[keyof typeof MATERIAL_TYPES];

// ---------- فایل‌ها ----------

export const ALLOWED_MATERIAL_EXTENSIONS = [
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "docx",
  "pptx",
  "zip",
] as const;
export type AllowedMaterialExt = (typeof ALLOWED_MATERIAL_EXTENSIONS)[number];

export const ALLOWED_COVER_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;

/** MIME معتبر برای هر پسوند — منبع مرجع سمت سرور (نه ادعای مرورگر) */
export const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  zip: "application/zip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export const EXTENSION_LABELS: Record<string, string> = {
  pdf: "PDF",
  jpg: "تصویر JPG",
  jpeg: "تصویر JPEG",
  png: "تصویر PNG",
  webp: "تصویر WebP",
  zip: "فایل ZIP",
  docx: "سند Word",
  pptx: "پاورپوینت",
};

export function getFileExtension(name: string): string {
  const parts = name.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

export function getMaxUploadBytes(): number {
  const mb = Number(process.env.MAX_UPLOAD_MB ?? 200);
  return (Number.isFinite(mb) && mb > 0 ? mb : 200) * 1024 * 1024;
}

/** سقف حجم پیوست تیکت‌ها (مگابایت) — قابل تنظیم با TICKET_MAX_UPLOAD_MB */
export function getTicketMaxUploadMb(): number {
  const mb = Number(process.env.TICKET_MAX_UPLOAD_MB ?? 10);
  return Number.isFinite(mb) && mb > 0 ? mb : 10;
}

export function getTicketMaxUploadBytes(): number {
  return getTicketMaxUploadMb() * 1024 * 1024;
}

/** پسوندهای مجاز پیوست تیکت */
export const ALLOWED_TICKET_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "pdf",
  "docx",
  "pptx",
  "zip",
] as const;

/** حداکثر تعداد فایل پیوست در هر پیام تیکت */
export const MAX_TICKET_ATTACHMENTS = 5;

// ---------- کمکی‌های FormData ----------

export function fdString(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export function fdBool(fd: FormData, key: string): boolean {
  const v = fd.get(key);
  return v === "on" || v === "true" || v === "1";
}

export function fdInt(fd: FormData, key: string): number | null {
  const raw = fdString(fd, key);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// ---------- اسکیماهای اعتبارسنجی ----------

const usernameRegex = /^[a-zA-Z0-9._-]+$/;

export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "نام کاربری را وارد کنید")
    .max(50, "نام کاربری حداکثر ۵۰ کاراکتر است"),
  password: z.string().min(1, "رمز عبور را وارد کنید").max(200, "رمز عبور نامعتبر است"),
});

export const studentCreateSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "نام و نام خانوادگی حداقل ۲ کاراکتر است")
    .max(100, "نام و نام خانوادگی حداکثر ۱۰۰ کاراکتر است"),
  username: z
    .string()
    .trim()
    .min(3, "نام کاربری حداقل ۳ کاراکتر است")
    .max(50, "نام کاربری حداکثر ۵۰ کاراکتر است")
    .regex(usernameRegex, "نام کاربری فقط می‌تواند شامل حروف لاتین، عدد، نقطه، خط تیره و زیرخط باشد"),
  password: z
    .string()
    .min(8, "رمز عبور باید حداقل ۸ کاراکتر باشد")
    .max(200, "رمز عبور حداکثر ۲۰۰ کاراکتر است"),
  isActive: z.boolean(),
});

export const studentUpdateSchema = studentCreateSchema.omit({ password: true });

// ---------- شماره تماس (فقط هنرجو — نمایش انحصاری به ادمین) ----------

const IRAN_MOBILE_RE = /^(\+98|0098|0)?9\d{9}$/;

/** تبدیل ارقام فارسی/عربی و حذف جداکننده‌های رایج شماره تماس */
export function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[\s\-()]/g, "");
}

/** خروجی: شماره نرمال‌شده یا null (خالی مجاز است) */
export const phoneSchema = z
  .string()
  .trim()
  .max(30, "شماره تماس نامعتبر است")
  .transform((v) => (v ? normalizeDigits(v) : ""))
  .refine((v) => v === "" || IRAN_MOBILE_RE.test(v), {
    message: "شماره تماس معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹)",
  })
  .transform((v) => (v === "" ? null : v));

/** فرم نمایشی شماره در پنل ادمین */
export function formatPhone(phone: string | null | undefined): string {
  return phone ?? "—";
}

// ---------- کد ملی (هنرجو و مدرس — نمایش انحصاری به ادمین) ----------

/**
 * اعتبارسنجی کد ملی ایران با الگوریتم رسمی (۱۰ رقم + رقم کنترل)
 * مقدار همیشه به‌صورت String نگه داشته می‌شود تا صفرهای ابتدایی حفظ شوند.
 */
export function isValidIranNationalId(value: string): boolean {
  if (!/^\d{10}$/.test(value)) return false;
  if (/^(\d)\1{9}$/.test(value)) return false;

  const checkDigit = Number(value[9]);
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(value[i]) * (10 - i);
  }
  const remainder = sum % 11;
  return remainder < 2 ? checkDigit === remainder : checkDigit === 11 - remainder;
}

/** خروجی: کد ملی نرمال‌شده (String) یا null (خالی مجاز است) */
export const nationalIdSchema = z
  .string()
  .trim()
  .max(20, "کد ملی نامعتبر است")
  .transform((v) => (v ? normalizeDigits(v) : ""))
  .refine((v) => v === "" || /^\d{10}$/.test(v), {
    message: "کد ملی باید دقیقاً ۱۰ رقم باشد.",
  })
  .refine((v) => v === "" || isValidIranNationalId(v), {
    message: "کد ملی واردشده معتبر نیست؛ رقم‌ها را بررسی کنید.",
  })
  .transform((v) => (v === "" ? null : v));

/** شماره تماس والدین — اختیاری؛ نمایش انحصاری به ادمین */
export const parentPhoneSchema = z
  .string()
  .trim()
  .max(30, "شماره تماس والدین نامعتبر است")
  .transform((v) => (v ? normalizeDigits(v) : ""))
  .refine((v) => v === "" || IRAN_MOBILE_RE.test(v), {
    message: "شماره تماس والدین معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹)",
  })
  .transform((v) => (v === "" ? null : v));

export const passwordResetSchema = z.object({
  password: z
    .string()
    .min(8, "رمز عبور باید حداقل ۸ کاراکتر باشد")
    .max(200, "رمز عبور حداکثر ۲۰۰ کاراکتر است"),
});

export const courseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "عنوان دوره حداقل ۲ کاراکتر است")
    .max(150, "عنوان دوره حداکثر ۱۵۰ کاراکتر است"),
  description: z.string().trim().max(2000, "توضیحات حداکثر ۲۰۰۰ کاراکتر است").optional().default(""),
  isActive: z.boolean(),
});

// ---------- گروه‌های دوره (ترم‌ها) ----------
// حرف A-Z الزامی است و ترم اختیاری؛ code از ترکیب آن‌ها ساخته می‌شود (A، A1، B2).
export const GROUP_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

const planInteger = (message: string, min: number, max: number) =>
  z.string().trim().regex(/^[0-9۰-۹٠-٩]+$/, message)
    .transform(value => Number(normalizeDigits(value)))
    .refine(value => Number.isInteger(value) && value >= min && value <= max, message);

export const courseGroupSchema = z.object({
  sessionMinutes: planInteger("مدت جلسه باید عدد صحیح بین ۵ و ۶۰۰ دقیقه باشد.", 5, 600),
  totalSessions: z.union([z.literal("").transform(() => null),
    planInteger("تعداد جلسات باید عدد صحیح مثبت و معتبر باشد.", 1, 2147483647)]),
  letter: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(
      z
        .string()
        .regex(/^[A-Z]$/, "حرف گروه باید یک حرف انگلیسی A تا Z باشد")
    ),
  term: z
    .number({ invalid_type_error: "شماره ترم باید عدد باشد" })
    .int("شماره ترم باید عدد صحیح باشد")
    .min(1, "شماره ترم حداقل ۱ است")
    .max(99, "شماره ترم حداکثر ۹۹ است")
    .nullable(),
});

/** آپدیت ۲۸ — انتقال گروهی هنرجویان (انتخاب چندتایی) */
export const bulkGroupTransferSchema = z.object({
  studentIds: z
    .array(z.number({ invalid_type_error: "شناسه هنرجو نامعتبر است" }).int().positive())
    .min(1, "حداقل یک هنرجو را انتخاب کنید")
    .max(200, "حداکثر ۲۰۰ هنرجو در هر انتقال قابل انتخاب است"),
  courseId: z
    .number({ invalid_type_error: "دوره را انتخاب کنید" })
    .int()
    .positive("دوره را انتخاب کنید"),
  groupId: z
    .number({ invalid_type_error: "گروه مقصد را انتخاب کنید" })
    .int()
    .positive("گروه مقصد را انتخاب کنید"),
});

export const sessionSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "عنوان جلسه حداقل ۲ کاراکتر است")
    .max(150, "عنوان جلسه حداکثر ۱۵۰ کاراکتر است"),
  description: z.string().trim().max(4000, "توضیحات حداکثر ۴۰۰۰ کاراکتر است").optional().default(""),
  // آپدیت ۱۹ — دسته‌بندی اختیاری جلسه
  category: z.string().trim().max(60, "دسته‌بندی حداکثر ۶۰ کاراکتر است").optional().default(""),
});

export const materialMetaSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "عنوان حداقل ۲ کاراکتر است")
    .max(200, "عنوان حداکثر ۲۰۰ کاراکتر است"),
  description: z.string().trim().max(2000, "توضیحات حداکثر ۲۰۰۰ کاراکتر است").optional().default(""),
  // آپدیت ۱۹ — دسته‌بندی اختیاری جزوه/ویدیو
  category: z.string().trim().max(60, "دسته‌بندی حداکثر ۶۰ کاراکتر است").optional().default(""),
});

export const videoLinkSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "عنوان حداقل ۲ کاراکتر است")
    .max(200, "عنوان حداکثر ۲۰۰ کاراکتر است"),
  description: z.string().trim().max(2000, "توضیحات حداکثر ۲۰۰۰ کاراکتر است").optional().default(""),
  url: z
    .string()
    .trim()
    .max(1000, "نشانی لینک حداکثر ۱۰۰۰ کاراکتر است")
    .url("نشانی لینک معتبر نیست")
    .refine((u) => u.startsWith("https://") || u.startsWith("http://"), {
      message: "لینک باید با http یا https شروع شود (https توصیه می‌شود)",
    }),
});

// ---------- تیکت‌های پشتیبانی ----------

/** برچسب گیرنده مدیریت در تمام رابط‌ها و API */
export const MANAGEMENT_RECIPIENT_LABEL = "مدیریت سامانه";

export const ticketCreateSchema = z
  .object({
    recipientType: z
      .enum(["TEACHER", "MANAGEMENT"], {
        errorMap: () => ({ message: "گیرنده انتخاب‌شده معتبر نیست." }),
      })
      .optional()
      .default("TEACHER"),
    courseId: z
      .number({ invalid_type_error: "دوره را انتخاب کنید" })
      .int()
      .positive("دوره را انتخاب کنید")
      .nullable()
      .optional(),
    teacherId: z
      .number({ invalid_type_error: "مدرس را انتخاب کنید" })
      .int()
      .positive("مدرس را انتخاب کنید")
      .nullable()
      .optional(),
    subject: z
      .string()
      .trim()
      .min(2, "عنوان پیام حداقل ۲ کاراکتر است")
      .max(150, "عنوان پیام حداکثر ۱۵۰ کاراکتر است"),
    messageBody: z
      .string()
      .trim()
      .min(2, "متن پیام حداقل ۲ کاراکتر است")
      .max(5000, "متن پیام حداکثر ۵۰۰۰ کاراکتر است"),
  })
  .superRefine((data, ctx) => {
    if (data.recipientType !== "TEACHER") return;
    if (!data.courseId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["courseId"],
        message: "دوره را انتخاب کنید",
      });
    }
    if (!data.teacherId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["teacherId"],
        message: "مدرس را انتخاب کنید",
      });
    }
  });

export const ticketReplySchema = z.object({
  messageBody: z
    .string()
    .trim()
    .min(1, "متن پیام را وارد کنید")
    .max(5000, "متن پیام حداکثر ۵۰۰۰ کاراکتر است"),
});

export function isTicketStatus(value: string): value is TicketStatus {
  return value === "OPEN" || value === "ANSWERED" || value === "CLOSED";
}

/** اسکیماهای قدیمی سیستم پیام نسخه ۱ (فقط برای داده‌های Legacy) */
export const messageSchema = z.object({
  subject: z.string().trim().min(2).max(150),
  messageBody: z.string().trim().min(2).max(5000),
  courseId: z.number().int().positive().nullable().optional(),
  sessionId: z.number().int().positive().nullable().optional(),
});

/** اولین پیام خطای زد به فارسی */
export function firstZodError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "اطلاعات واردشده معتبر نیست";
}

// ===============================================================
// آپدیت ۰۷ — اعتبارسنجی برنامه هفتگی کلاس‌ها (سمت سرور)
// ===============================================================

/** اسکیمای برنامه هفتگی — تاریخ‌ها رشته شمسی YYYY-MM-DD و ساعت‌ها دقیقه‌اند */
export const scheduleFormSchema = z
  .object({
    courseId: z
      .number({ invalid_type_error: "دوره را انتخاب کنید" })
      .int()
      .positive("دوره را انتخاب کنید"),
    teacherId: z
      .number({ invalid_type_error: "مدرس را انتخاب کنید" })
      .int()
      .positive("مدرس را انتخاب کنید"),
    weekday: z
      .number({ invalid_type_error: "روز هفته را انتخاب کنید" })
      .int()
      .min(0, "روز هفته نامعتبر است")
      .max(6, "روز هفته نامعتبر است"),
    startMinutes: z.number().int().min(0, "ساعت شروع نامعتبر است").max(1439),
    endMinutes: z.number().int().min(1, "ساعت پایان نامعتبر است").max(1439),
    validFrom: z.string().trim().min(1, "تاریخ شروع اعتبار را انتخاب کنید"),
    validTo: z.string().trim().min(1, "تاریخ پایان اعتبار را انتخاب کنید"),
    location: z.string().trim().max(150, "محل برگزاری حداکثر ۱۵۰ کاراکتر است"),
    description: z.string().trim().max(1000, "توضیحات حداکثر ۱۰۰۰ کاراکتر است"),
    isActive: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.endMinutes <= value.startMinutes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endMinutes"],
        message: "ساعت پایان باید بعد از ساعت شروع باشد.",
      });
    }

    if (!parseJalaliParts(value.validFrom)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["validFrom"],
        message: "تاریخ شروع اعتبار معتبر نیست.",
      });
    }
    if (!parseJalaliParts(value.validTo)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["validTo"],
        message: "تاریخ پایان اعتبار معتبر نیست.",
      });
    }

    const from = jalaliStringToStorageDate(value.validFrom);
    const to = jalaliStringToStorageDate(value.validTo);
    if (from && to && to.getTime() < from.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["validTo"],
        message: "تاریخ پایان اعتبار نباید قبل از تاریخ شروع باشد.",
      });
    }
  });

/** ورودی حذف اعلان توسط ادمین */
export const adminNotificationDeleteSchema = z.object({
  scope: z.enum(["selected", "all", "read", "unread"]),
  ids: z.array(z.number().int().positive()).max(500).optional(),
});

// ---------- آپدیت ۰۸: مدیریت سراسری اعلان‌های همه کاربران (فقط ادمین) ----------

export const globalNotificationDeleteSchema = z.object({
  scope: z.enum(["selected", "all", "read", "unread"]),
  ids: z.array(z.number().int().positive()).max(500).optional(),
});

export const globalNotificationMarkReadSchema = z.object({
  ids: z
    .array(z.number().int().positive())
    .min(1, "هیچ اعلانی انتخاب نشده است")
    .max(500, "تعداد اعلان‌های انتخاب‌شده بیش از حد مجاز است"),
});

// ===============================================================
// آپدیت ۰۳ — تکالیف، ارزیابی، امتیاز و گیمیفیکیشن
// ===============================================================

// ---------- وضعیت‌های پاسخ ----------

export const SUBMISSION_STATUSES = {
  SUBMITTED: "SUBMITTED",
  NEEDS_REVISION: "NEEDS_REVISION",
  EVALUATED: "EVALUATED",
} as const;
export type SubmissionStatus =
  (typeof SUBMISSION_STATUSES)[keyof typeof SUBMISSION_STATUSES];

export const SUBMISSION_STATUS_LABELS: Record<string, string> = {
  SUBMITTED: "در انتظار ارزیابی",
  NEEDS_REVISION: "نیازمند اصلاح",
  EVALUATED: "ارزیابی‌شده",
};

export const EVALUATION_DECISIONS = {
  APPROVED: "APPROVED",
  RETURNED: "RETURNED",
} as const;
export type EvaluationDecision =
  (typeof EVALUATION_DECISIONS)[keyof typeof EVALUATION_DECISIONS];

// ---------- فایل‌های تکلیف ----------

export const ALLOWED_ASSIGNMENT_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "pdf",
  "docx",
  "pptx",
] as const;

export const ALLOWED_SUBMISSION_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "pdf",
  "docx",
  "pptx",
  "zip",
] as const;

export const ALLOWED_FEEDBACK_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "pdf",
  "docx",
  "pptx",
  "zip",
] as const;

export const MAX_ASSIGNMENT_ATTACHMENTS = 5;
export const MAX_SUBMISSION_ATTACHMENTS = 5;
export const MAX_EVALUATION_ATTACHMENTS = 3;

/** سقف حجم فایل تکلیف/پاسخ (مگابایت) — ASSIGNMENT_MAX_UPLOAD_MB */
export function getAssignmentMaxUploadMb(): number {
  const mb = Number(process.env.ASSIGNMENT_MAX_UPLOAD_MB ?? 20);
  return Number.isFinite(mb) && mb > 0 ? mb : 20;
}

export function getAssignmentMaxUploadBytes(): number {
  return getAssignmentMaxUploadMb() * 1024 * 1024;
}

/** سقف‌های پیشنهادی امتیاز تکلیف */
export const ASSIGNMENT_SCORE_OPTIONS = [10, 20, 50, 100] as const;

// ---------- اسکیماهای تکلیف ----------

export const assignmentInputSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, "عنوان تکلیف حداقل ۲ کاراکتر است")
      .max(200, "عنوان تکلیف حداکثر ۲۰۰ کاراکتر است"),
    description: z
      .string()
      .trim()
      .max(8000, "توضیحات حداکثر ۸۰۰۰ کاراکتر است")
      .optional()
      .default(""),
    maxScore: z
      .number({ invalid_type_error: "سقف امتیاز را وارد کنید" })
      .min(1, "سقف امتیاز باید حداقل ۱ باشد")
      .max(1000, "سقف امتیاز حداکثر ۱۰۰۰ است"),
    publishedAt: z.date({ invalid_type_error: "زمان انتشار نامعتبر است" }),
    dueAt: z.date({ invalid_type_error: "زمان پایان مهلت نامعتبر است" }),
    allowLate: z.boolean(),
    audienceAll: z.boolean(),
    studentIds: z.array(z.number().int().positive()).max(500).optional().default([]),
    isActive: z.boolean(),
  })
  .refine((data) => data.dueAt.getTime() > data.publishedAt.getTime(), {
    message: "زمان پایان مهلت باید بعد از زمان انتشار باشد",
    path: ["dueAt"],
  });

export const submissionNoteSchema = z
  .string()
  .trim()
  .max(2000, "توضیح پاسخ حداکثر ۲۰۰۰ کاراکتر است")
  .optional()
  .default("");

export const evaluationInputSchema = z.object({
  score: z
    .number({ invalid_type_error: "امتیاز را وارد کنید" })
    .min(0, "امتیاز نمی‌تواند منفی باشد")
    .max(1000, "امتیاز بیش از حد مجاز است"),
  feedback: z
    .string()
    .trim()
    .max(5000, "بازخورد حداکثر ۵۰۰۰ کاراکتر است")
    .optional()
    .default(""),
  decision: z.enum(["APPROVED", "RETURNED"], {
    errorMap: () => ({ message: "نوع تصمیم ارزیابی نامعتبر است" }),
  }),
  reason: z.string().trim().max(500, "علت حداکثر ۵۰۰ کاراکتر است").optional().default(""),
});

export const scoreAdjustSchema = z.object({
  score: z.number({ invalid_type_error: "امتیاز را وارد کنید" }).min(0).max(1000),
  reason: z
    .string()
    .trim()
    .min(3, "علت اصلاح نمره را وارد کنید (حداقل ۳ کاراکتر)")
    .max(500, "علت حداکثر ۵۰۰ کاراکتر است"),
});

// ---------- گیمیفیکیشن ----------

export const RANK_COLORS = [
  "slate",
  "amber",
  "slate",
  "yellow",
  "cyan",
  "violet",
] as const;

export const rankInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "عنوان مقام را وارد کنید")
    .max(50, "عنوان مقام حداکثر ۵۰ کاراکتر است"),
  minScore: z
    .number({ invalid_type_error: "حداقل امتیاز را وارد کنید" })
    .min(0, "حداقل امتیاز نمی‌تواند منفی باشد")
    .max(1000000, "حداقل امتیاز بیش از حد مجاز است"),
  color: z.string().trim().max(20).optional().default("violet"),
  isActive: z.boolean(),
});

export const BADGE_KINDS = {
  SCORE_RANK: "SCORE_RANK",
  SUCCESS_COUNT: "SUCCESS_COUNT",
  MONTHLY_TOP: "MONTHLY_TOP",
  COURSE_TOP: "COURSE_TOP",
} as const;

export const BADGE_KIND_LABELS: Record<string, string> = {
  SCORE_RANK: "امتیازی (آستانه امتیاز)",
  SUCCESS_COUNT: "تعداد تکالیف موفق",
  MONTHLY_TOP: "هنرجوی برتر ماه",
  COURSE_TOP: "رتبه اول دوره",
};

export const badgeInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "عنوان Badge را وارد کنید")
    .max(60, "عنوان Badge حداکثر ۶۰ کاراکتر است"),
  description: z
    .string()
    .trim()
    .max(300, "توضیحات Badge حداکثر ۳۰۰ کاراکتر است")
    .optional()
    .default(""),
  kind: z.enum(["SCORE_RANK", "SUCCESS_COUNT", "MONTHLY_TOP", "COURSE_TOP"], {
    errorMap: () => ({ message: "نوع Badge نامعتبر است" }),
  }),
  threshold: z
    .number({ invalid_type_error: "آستانه را وارد کنید" })
    .min(0, "آستانه نمی‌تواند منفی باشد")
    .max(1000000, "آستانه بیش از حد مجاز است"),
  repeatable: z.boolean(),
  isActive: z.boolean(),
});

/** تبدیل رشته تاریخ/ساعت به Date معتبر یا null */
export function parseDateTime(value: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** کلید ماه بر اساس زمان ارسال (UTC) — مثال: 2026-11 */
export function monthKeyOf(value: Date): string {
  const y = value.getUTCFullYear();
  const m = String(value.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** نمایش خوانای کلید ماه — مثال: آذر ۱۴۰۵ */
export function formatMonthKeyFa(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  try {
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "long",
    }).format(new Date(Date.UTC(y, m - 1, 15)));
  } catch {
    return monthKey;
  }
}

// ===============================================================
// آپدیت ۰۴ — سیستم حضور و غیاب
// ===============================================================

export const ATTENDANCE_STATUSES = {
  PRESENT: "PRESENT",
  ABSENT: "ABSENT",
  LATE: "LATE",
  EXCUSED: "EXCUSED",
  UNRECORDED: "UNRECORDED",
} as const;

export type AttendanceStatus =
  (typeof ATTENDANCE_STATUSES)[keyof typeof ATTENDANCE_STATUSES];

export const ATTENDANCE_STATUS_LABELS: Record<string, string> = {
  PRESENT: "حاضر",
  ABSENT: "غایب",
  LATE: "تأخیر",
  EXCUSED: "غیبت موجه",
  UNRECORDED: "ثبت‌نشده",
};

/** وضعیت‌هایی که مدرس/ادمین می‌تواند به‌صورت دستی ثبت کند */
export const RECORDABLE_ATTENDANCE_STATUSES: AttendanceStatus[] = [
  "PRESENT",
  "ABSENT",
  "LATE",
  "EXCUSED",
];

export const ATTENDANCE_SESSION_STATUSES = {
  SCHEDULED: "SCHEDULED",
  ACTIVE: "ACTIVE",
  COMPLETED: "COMPLETED",
} as const;

export type AttendanceSessionStatus =
  (typeof ATTENDANCE_SESSION_STATUSES)[keyof typeof ATTENDANCE_SESSION_STATUSES];

export const ATTENDANCE_SESSION_STATUS_LABELS: Record<string, string> = {
  SCHEDULED: "برنامه‌ریزی‌شده",
  ACTIVE: "در حال برگزاری",
  COMPLETED: "پایان‌یافته",
};

export const ATTENDANCE_END_MODE_LABELS: Record<string, string> = {
  MANUAL: "پایان دستی",
  AUTOMATIC: "پایان خودکار",
};

export const attendanceStatusSchema = z.enum(
  ["PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"],
  { errorMap: () => ({ message: "وضعیت حضور نامعتبر است" }) }
);

/** محدوده مجاز مدت جلسه (دقیقه) */
export const ATTENDANCE_MIN_DURATION = 5;
export const ATTENDANCE_MAX_DURATION = 600;
export const DEFAULT_ATTENDANCE_DURATION_MINUTES = 90;

/** تبدیل ورودی مدت جلسه به عدد مجاز یا null */
export function parseAttendanceDuration(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(normalizeDigits(String(value)));
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
  if (n < ATTENDANCE_MIN_DURATION || n > ATTENDANCE_MAX_DURATION) return null;
  return n;
}

export function isAttendanceStatus(value: string): value is AttendanceStatus {
  return value in ATTENDANCE_STATUSES;
}

// ===============================================================
// آپدیت ۰۸ — سیستم مسابقات (اعتبارسنجی سمت سرور)
// ===============================================================

export const COMPETITION_STATUSES = {
  DRAFT: "DRAFT",
  SCHEDULED: "SCHEDULED",
  ACTIVE: "ACTIVE",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
} as const;
export type CompetitionStatus = (typeof COMPETITION_STATUSES)[keyof typeof COMPETITION_STATUSES];

export const COMPETITION_STATUS_LABELS: Record<string, string> = {
  DRAFT: "پیش‌نویس",
  SCHEDULED: "زمان‌بندی‌شده",
  ACTIVE: "در حال برگزاری",
  COMPLETED: "پایان‌یافته",
  CANCELLED: "لغو شده",
};

export const COMPETITION_AUDIENCE = {
  COURSE: "COURSE",
  SELECTED: "SELECTED",
  GLOBAL: "GLOBAL",
} as const;
export type CompetitionAudience =
  (typeof COMPETITION_AUDIENCE)[keyof typeof COMPETITION_AUDIENCE];

export const COMPETITION_AUDIENCE_LABELS: Record<string, string> = {
  COURSE: "اختصاصی یک دوره",
  SELECTED: "هنرجویان انتخابی",
  GLOBAL: "سراسری (تمام هنرجویان)",
};

/** فرمت‌های پایه قابل انتخاب برای هر مسابقه */
export const COMPETITION_ALLOWED_EXTENSIONS = [
  "zip",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "pdf",
] as const;

/**
 * Allowlist فایل‌های سورس‌کد.
 * این فایل‌ها فقط با بررسی محتوا (متنی بودن و نبود بایت اجرایی) پذیرفته می‌شوند؛
 * پسوند به‌تنهایی هرگز دلیل معتبر بودن نیست.
 */
export const COMPETITION_SOURCE_EXTENSIONS = [
  "txt",
  "md",
  "json",
  "csv",
  "xml",
  "yml",
  "yaml",
  "js",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "jsx",
  "py",
  "java",
  "c",
  "h",
  "cpp",
  "hpp",
  "cs",
  "go",
  "rb",
  "php",
  "html",
  "css",
  "scss",
  "sql",
  "sh",
  "ipynb",
] as const;

export const COMPETITION_EXTENSION_LABELS: Record<string, string> = {
  zip: "ZIP",
  jpg: "JPG",
  jpeg: "JPEG",
  png: "PNG",
  webp: "WebP",
  pdf: "PDF",
  txt: "متن",
  md: "Markdown",
  json: "JSON",
  csv: "CSV",
  xml: "XML",
  yml: "YAML",
  yaml: "YAML",
  js: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  ts: "TypeScript",
  tsx: "TSX",
  jsx: "JSX",
  py: "Python",
  java: "Java",
  c: "C",
  h: "هدر C",
  cpp: "C++",
  hpp: "هدر C++",
  cs: "C#",
  go: "Go",
  rb: "Ruby",
  php: "PHP",
  html: "HTML",
  css: "CSS",
  scss: "SCSS",
  sql: "SQL",
  sh: "Shell",
  ipynb: "نوت‌بوک",
};

/** همه پسوندهایی که ممکن است در یک مسابقه مجاز باشند */
export const COMPETITION_SUBMISSION_EXTENSIONS = [
  ...COMPETITION_ALLOWED_EXTENSIONS,
  ...COMPETITION_SOURCE_EXTENSIONS,
] as const;

export const MAX_COMPETITION_PROBLEM_FILES = 5;
export const MAX_COMPETITION_GUIDE_FILES = 6;
export const MAX_COMPETITION_SUBMISSION_FILES = 5;

/** سقف حجم فایل مسابقات (مگابایت) — COMPETITION_MAX_UPLOAD_MB */
export function getCompetitionMaxUploadMb(): number {
  const mb = Number(process.env.COMPETITION_MAX_UPLOAD_MB ?? 50);
  return Number.isFinite(mb) && mb > 0 ? Math.min(mb, 200) : 50;
}

export function getCompetitionMaxUploadBytes(): number {
  return getCompetitionMaxUploadMb() * 1024 * 1024;
}

/** فهرست پسوندهای ذخیره‌شده در ستون allowedExtensions */
export function parseExtensionsField(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item, index, list) => item.length > 0 && list.indexOf(item) === index);
}

export function isSourceExtension(ext: string): boolean {
  return (COMPETITION_SOURCE_EXTENSIONS as readonly string[]).includes(ext);
}

/** حداکثر سقف امتیاز داوری یک مسابقه */
export const COMPETITION_MAX_SCORE_LIMIT = 1000;
export const COMPETITION_DEFAULT_MAX_SCORE = 100;

export const competitionFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, "عنوان مسابقه حداقل ۲ کاراکتر است")
      .max(200, "عنوان مسابقه حداکثر ۲۰۰ کاراکتر است"),
    description: z
      .string()
      .trim()
      .max(8000, "توضیحات حداکثر ۸۰۰۰ کاراکتر است")
      .optional()
      .default(""),
    rules: z
      .string()
      .trim()
      .max(8000, "قوانین حداکثر ۸۰۰۰ کاراکتر است")
      .optional()
      .default(""),
    audienceType: z.enum(["COURSE", "SELECTED", "GLOBAL"], {
      errorMap: () => ({ message: "نوع مخاطب مسابقه نامعتبر است" }),
    }),
    courseId: z.number().int().positive().nullable().optional(),
    startsAt: z.date({ invalid_type_error: "زمان شروع نامعتبر است" }),
    endsAt: z.date({ invalid_type_error: "زمان پایان نامعتبر است" }),
    maxFileSizeMb: z
      .number({ invalid_type_error: "حداکثر حجم فایل را وارد کنید" })
      .int()
      .min(1, "حداکثر حجم فایل حداقل ۱ مگابایت است")
      .max(200, "حداکثر حجم فایل حداکثر ۲۰۰ مگابایت است"),
    allowedExtensions: z
      .array(z.string().trim().toLowerCase())
      .min(1, "حداقل یک فرمت فایل مجاز را انتخاب کنید")
      .max(60),
    maxScore: z
      .number({ invalid_type_error: "سقف امتیاز داوری را وارد کنید" })
      .min(1, "سقف امتیاز باید حداقل ۱ باشد")
      .max(COMPETITION_MAX_SCORE_LIMIT, `سقف امتیاز حداکثر ${COMPETITION_MAX_SCORE_LIMIT} است`),
    gamificationEnabled: z.boolean(),
    resultsAt: z.date().nullable().optional(),
    isActive: z.boolean(),
    studentIds: z.array(z.number().int().positive()).max(2000).optional().default([]),
  })
  .superRefine((value, ctx) => {
    if (value.endsAt.getTime() <= value.startsAt.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAt"],
        message: "زمان پایان باید بعد از زمان شروع باشد.",
      });
    }
    if (value.audienceType === "COURSE" && !value.courseId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["courseId"],
        message: "برای مسابقه اختصاصی، دوره را انتخاب کنید.",
      });
    }
    if (value.audienceType === "SELECTED" && value.studentIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["studentIds"],
        message: "برای مسابقه انتخابی، حداقل یک هنرجو انتخاب کنید.",
      });
    }
    const unknown = value.allowedExtensions.filter(
      (ext) => !(COMPETITION_SUBMISSION_EXTENSIONS as readonly string[]).includes(ext)
    );
    if (unknown.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["allowedExtensions"],
        message: `فرمت‌های غیرمجاز انتخاب شده‌اند: ${unknown.join("، ")}`,
      });
    }
    if (value.resultsAt && value.resultsAt.getTime() < value.endsAt.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["resultsAt"],
        message: "زمان انتشار نتیجه نباید قبل از زمان پایان مسابقه باشد.",
      });
    }
    if (value.maxScore * 1 > COMPETITION_MAX_SCORE_LIMIT) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxScore"],
        message: "سقف امتیاز بیش از حد مجاز است.",
      });
    }
  });

/** اطلاعات قابل ویرایش مسابقه (ویرایش کامل؛ همه فیلدها الزامی‌اند) */
export const competitionUpdateSchema = competitionFormSchema;

/** ثبت داوری — امتیاز و بازخورد */
export const competitionJudgmentSchema = z.object({
  score: z
    .number({ invalid_type_error: "امتیاز را وارد کنید" })
    .min(0, "امتیاز نمی‌تواند منفی باشد")
    .max(COMPETITION_MAX_SCORE_LIMIT, "امتیاز بیش از حد مجاز است"),
  feedback: z
    .string()
    .trim()
    .max(5000, "توضیحات داور حداکثر ۵۰۰۰ کاراکتر است")
    .optional()
    .default(""),
  reason: z
    .string()
    .trim()
    .max(500, "علت اصلاح حداکثر ۵۰۰ کاراکتر است")
    .optional()
    .default(""),
});

export const competitionSubmissionNoteSchema = z
  .string()
  .trim()
  .max(2000, "توضیح پاسخ حداکثر ۲۰۰۰ کاراکتر است")
  .optional()
  .default("");

// ===============================================================
// آپدیت ۱۰ — اطلاعیه غیرفعال‌سازی حساب هنرجو
// ===============================================================

/** دلایل آماده غیرفعال‌سازی — انتخاب در مودال ادمین (ثبت علت اختیاری است) */
export const DEACTIVATION_REASON_PRESETS = [
  "عدم پرداخت شهریه",
  "وجود مانده بدهی",
  "اتمام دوره آموزشی",
  "درخواست ادمین",
  "مسائل اداری",
  "سایر موارد",
] as const;

/** پیام عمومی و محترمانه وقتی ادمین علتی ثبت نکرده است */
export const DEFAULT_DEACTIVATION_MESSAGE =
  "حساب کاربری شما در حال حاضر غیرفعال است. برای دریافت اطلاعات بیشتر با پشتیبانی تماس بگیرید.";

/**
 * فقط URL معتبر HTTPS پذیرفته می‌شود.
 * javascript:، data:، http: و پروتکل‌های نامعتبر رد می‌شوند.
 */
export function isSafeHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^\s*(javascript|data|vbscript|file):/i.test(trimmed)) return false;
  try {
    const url = new URL(trimmed);
    return (
      url.protocol === "https:" &&
      url.hostname.length > 0 &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
}

/**
 * پاک‌سازی ورودی مبلغ بدون حذف علامت منفی.
 * (normalizeDigits خط تیره را برای شماره تماس حذف می‌کند؛ برای مبلغ از این تابع استفاده می‌شود.)
 */
export function cleanTomanInput(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[,٬،\s\u200c]/g, "")
    .trim();
}

/** تبدیل ورودی مبلغ (ارقام فارسی/عربی و جداکننده) به عدد صحیح تومان یا null */
export function parseTomanAmount(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const cleaned = cleanTomanInput(String(value));
  if (cleaned === "") return null;
  if (!/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isSafeInteger(n) || n < 0 || n > 1_000_000_000_000) return null;
  return n;
}

/** نمایش مبلغ تومان با جداکننده فارسی — مثال: ۲,۵۰۰,۰۰۰ تومان */
export function formatToman(value: number): string {
  return `${new Intl.NumberFormat("fa-IR").format(value)} تومان`;
}

const deactivationAmountSchema = z
  .string()
  .trim()
  .max(30, "مبلغ نامعتبر است")
  .transform((v) => cleanTomanInput(v))
  .refine((v) => v === "" || /^\d+$/.test(v), {
    message: "مبلغ باید عدد صحیح مثبت یا صفر باشد.",
  })
  .transform((v) => (v === "" ? null : Number(v)))
  .refine((v) => v === null || (Number.isSafeInteger(v) && v >= 0 && v <= 1_000_000_000_000), {
    message: "مبلغ نامعتبر است؛ فقط عدد صحیح مثبت یا صفر مجاز است.",
  });

const deactivationPayUrlSchema = z
  .string()
  .trim()
  .max(1000, "نشانی لینک پرداخت حداکثر ۱۰۰۰ کاراکتر است")
  .refine((v) => v === "" || isSafeHttpsUrl(v), {
    message: "لینک پرداخت باید یک نشانی معتبر با HTTPS باشد.",
  })
  .transform((v) => (v === "" ? null : v));

const deactivationPayTitleSchema = z
  .string()
  .trim()
  .max(60, "عنوان لینک پرداخت حداکثر ۶۰ کاراکتر است")
  .transform((v) => (v === "" ? null : v));

const deactivationReasonSchema = z
  .string()
  .trim()
  .max(500, "علت غیرفعال‌سازی حداکثر ۵۰۰ کاراکتر است")
  .transform((v) => (v === "" ? null : v));

/** ورودی کامل مودال غیرفعال‌سازی — همه فیلدها اختیاری‌اند */
export const deactivationInputSchema = z.object({
  reason: deactivationReasonSchema,
  amount: deactivationAmountSchema,
  payUrl: deactivationPayUrlSchema,
  payTitle: deactivationPayTitleSchema,
});

export type DeactivationInput = z.infer<typeof deactivationInputSchema>;

// ---------- آپدیت ۲۶: اعلان به گروه ----------
export const GROUP_NOTIFICATION_TYPE = "GROUP_ANNOUNCEMENT";

/**
 * برچسب فارسی کوتاه برای نوع اعلان — برای نمایش در صندوق اعلان‌ها.
 * نوع ناشناخته با «اعلان» نمایش داده می‌شود.
 */
export const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  ASSIGNMENT_PUBLISHED: "تکلیف جدید",
  SUBMISSION_RECEIVED: "پاسخ جدید",
  REVISION_REQUESTED: "درخواست اصلاح",
  SUBMISSION_RESUBMITTED: "پاسخ اصلاح‌شده",
  ASSIGNMENT_EVALUATED: "ارزیابی تکلیف",
  SCORE_RECORDED: "ثبت نمره",
  BADGE_EARNED: "نشان جدید",
  RANK_PROMOTED: "ارتقای رتبه",
  MONTHLY_TOP: "برتر ماه",
  ATTENDANCE_SESSION_STARTED: "شروع حضور",
  ATTENDANCE_SESSION_ENDED: "پایان حضور",
  ATTENDANCE_RECORDED: "ثبت حضور",
  ATTENDANCE_NOT_RECORDED: "عدم ثبت حضور",
  SCHEDULE_CREATED: "برنامه جدید",
  SCHEDULE_UPDATED: "برنامه به‌روز",
  SCHEDULE_CANCELLED: "لغو برنامه",
  SCHEDULE_REACTIVATED: "برنامه فعال",
  COMPETITION_PUBLISHED: "مسابقه جدید",
  COMPETITION_STARTING_SOON: "شروع نزدیک",
  COMPETITION_STARTED: "شروع مسابقه",
  COMPETITION_ENDING_SOON: "پایان نزدیک",
  COMPETITION_SUBMISSION_RECEIVED: "پاسخ مسابقه",
  COMPETITION_SUBMISSION_REPLACED: "جایگزینی پاسخ",
  COMPETITION_ENDED: "پایان مسابقه",
  COMPETITION_JUDGED: "داوری مسابقه",
  COMPETITION_SCORE_RECORDED: "نمره مسابقه",
  COMPETITION_CANCELLED: "لغو مسابقه",
  COMPETITION_SCHEDULE_CHANGED: "تغییر زمان",
  TICKET_MESSAGE: "پیام تیکت",
  GROUP_ANNOUNCEMENT: "اعلان گروهی",
  GENERAL: "اعلان عمومی",
  INFO: "اطلاعیه",
};

export function notificationTypeLabel(type: string): string {
  return NOTIFICATION_TYPE_LABELS[type] ?? "اعلان";
}
export const GROUP_NOTIFICATION_TITLE_MAX = 120;
export const GROUP_NOTIFICATION_BODY_MAX = 1000;

/** ورودی فرم اعلان گروهی — عنوان و متن اجباری و محدود به طول مشخص */
export const groupNotificationSchema = z.object({
  courseId: z
    .number({ invalid_type_error: "دوره انتخاب‌شده معتبر نیست" })
    .int("دوره انتخاب‌شده معتبر نیست")
    .positive("دوره انتخاب‌شده معتبر نیست"),
  groupIds: z
    .array(z.number().int().positive(), { invalid_type_error: "گروه انتخاب‌شده معتبر نیست" })
    .min(1, "حداقل یک گروه را انتخاب کنید.")
    .max(100, "تعداد گروه‌های انتخاب‌شده بیش از حد مجاز است."),
  title: z
    .string()
    .trim()
    .min(3, "عنوان اعلان حداقل ۳ کاراکتر است")
    .max(GROUP_NOTIFICATION_TITLE_MAX, `عنوان اعلان حداکثر ${GROUP_NOTIFICATION_TITLE_MAX} کاراکتر است`),
  body: z
    .string()
    .trim()
    .min(1, "متن اعلان را وارد کنید")
    .max(GROUP_NOTIFICATION_BODY_MAX, `متن اعلان حداکثر ${GROUP_NOTIFICATION_BODY_MAX} کاراکتر است`),
  requestId: z
    .string()
    .trim()
    .uuid("درخواست ارسال معتبر نیست؛ صفحه را دوباره باز کنید."),
});

/** ورودی حذف تکی/دسته‌جمعی اعلان‌های گروهی ارسال‌شده مدرس */
export const teacherGroupBroadcastDeleteSchema = z.object({
  ids: z
    .array(
      z
        .number({ invalid_type_error: "شناسه اعلان نامعتبر است" })
        .int("شناسه اعلان نامعتبر است")
        .positive("شناسه اعلان نامعتبر است")
    )
    .min(1, "هیچ اعلانی برای حذف انتخاب نشده است")
    .max(100, "تعداد اعلان‌های انتخاب‌شده بیش از حد مجاز است"),
});

/** تنظیمات قابل تغییر مسابقه پس از شروع (فقط ادمین) */
export const competitionScheduleChangeSchema = z.object({
  startsAt: z.date({ invalid_type_error: "زمان شروع نامعتبر است" }),
  endsAt: z.date({ invalid_type_error: "زمان پایان نامعتبر است" }),
  reason: z
    .string()
    .trim()
    .min(3, "علت تغییر زمان مسابقه را وارد کنید (حداقل ۳ کاراکتر)")
    .max(500, "علت حداکثر ۵۰۰ کاراکتر است"),
});

// ===============================================================
// مدیریت ادمین‌ها (فقط ADMIN)
// نقش هرگز از ورودی خوانده نمی‌شود؛ در Backend ثابت ADMIN است.
// ===============================================================

const adminFullNameSchema = z
  .string()
  .trim()
  .min(2, "نام و نام خانوادگی حداقل ۲ کاراکتر است")
  .max(100, "نام و نام خانوادگی حداکثر ۱۰۰ کاراکتر است");

const adminUsernameSchema = z
  .string()
  .trim()
  .min(3, "نام کاربری حداقل ۳ کاراکتر است")
  .max(50, "نام کاربری حداکثر ۵۰ کاراکتر است")
  .regex(usernameRegex, "نام کاربری فقط می‌تواند شامل حروف لاتین، عدد، نقطه، خط تیره و زیرخط باشد");

const adminPasswordSchema = z
  .string()
  .min(8, "رمز عبور باید حداقل ۸ کاراکتر باشد")
  .max(200, "رمز عبور حداکثر ۲۰۰ کاراکتر است");

export const adminCreateSchema = z.object({
  fullName: adminFullNameSchema,
  username: adminUsernameSchema,
  password: adminPasswordSchema,
  isActive: z.boolean(),
});

export const adminUpdateSchema = z.object({
  fullName: adminFullNameSchema,
  username: adminUsernameSchema,
  isActive: z.boolean(),
});

export const adminIdSchema = z
  .number({ invalid_type_error: "شناسه ادمین نامعتبر است" })
  .int("شناسه ادمین نامعتبر است")
  .positive("شناسه ادمین نامعتبر است");
