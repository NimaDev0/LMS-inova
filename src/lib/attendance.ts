/**
 * منطق سرورمحور سیستم حضور و غیاب (آپدیت ۰۴)
 *
 * اصول:
 *  - همه تصمیم‌های دسترسی این‌جا و سمت سرور گرفته می‌شود.
 *  - توکن خام QR در دیتابیس ذخیره نمی‌شود؛ فقط nonce تصادفی ذخیره می‌شود و
 *    توکن با HMAC-SHA256 از کلید محرمانه سرور بازسازی می‌شود.
 *  - بسته‌شدن خودکار جلسه وابسته به مرورگر نیست: زمان انقضا در دیتابیس است،
 *    یک زمان‌سنج سراسری (در سرور Node) هر ۳۰ ثانیه بررسی می‌کند و در هر
 *    دسترسی سرور نیز جلسه‌های منقضی بسته می‌شوند. پس از Restart سرور،
 *    کاهش وضعیت‌ها از دیتابیس بازیابی و جلسه‌های منقضی بسته می‌شوند.
 *  - هیچ درصد/امتیاز حضور محاسبه نمی‌شود و برای وضعیت، یادداشت ذخیره نمی‌شود.
 */
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { canManageCourse } from "@/lib/assignments";
import { notify, notifyMany, NOTIFICATION_TYPES } from "@/lib/notifications";
import {
  ATTENDANCE_MAX_DURATION,
  ATTENDANCE_MIN_DURATION,
  ATTENDANCE_STATUS_LABELS,
  DEFAULT_ATTENDANCE_DURATION_MINUTES,
  type AttendanceStatus,
} from "@/lib/validation";
import type { CurrentUser } from "@/lib/session";
import { faNumber } from "@/lib/utils";

const SETTING_DEFAULT_DURATION = "attendance.defaultDurationMinutes";
const QR_SECRET_KEY = ".secrets/attendance-qr.key";
const SCAN_WINDOW_MS = 60_000;
const SCAN_MAX_ATTEMPTS = 20;

export interface AttendanceActionResult {
  error?: string;
  success?: string;
}

// ---------- مدت پیش‌فرض جلسه (تنظیم ادمین) ----------

export async function getDefaultDurationMinutes(): Promise<number> {
  try {
    const row = await db.appSetting.findUnique({
      where: { key: SETTING_DEFAULT_DURATION },
      select: { value: true },
    });
    const value = Number(row?.value);
    if (
      Number.isFinite(value) &&
      Math.round(value) >= ATTENDANCE_MIN_DURATION &&
      Math.round(value) <= ATTENDANCE_MAX_DURATION
    ) {
      return Math.round(value);
    }
  } catch {
    // در صورت خطای خواندن تنظیمات، پیش‌فرض امن استفاده می‌شود
  }
  return DEFAULT_ATTENDANCE_DURATION_MINUTES;
}

export async function setDefaultDurationMinutes(
  minutes: number,
  actor: CurrentUser
): Promise<AttendanceActionResult> {
  if (
    !Number.isInteger(minutes) ||
    minutes < ATTENDANCE_MIN_DURATION ||
    minutes > ATTENDANCE_MAX_DURATION
  ) {
    return {
      error: `مدت جلسه باید بین ${faNumber(ATTENDANCE_MIN_DURATION)} و ${faNumber(
        ATTENDANCE_MAX_DURATION
      )} دقیقه باشد.`,
    };
  }

  const previous = await db.appSetting.findUnique({
    where: { key: SETTING_DEFAULT_DURATION },
    select: { value: true },
  });

  await db.appSetting.upsert({
    where: { key: SETTING_DEFAULT_DURATION },
    update: { value: String(minutes) },
    create: { key: SETTING_DEFAULT_DURATION, value: String(minutes) },
  });

  await writeAttendanceAudit({
    actor,
    action: "SETTINGS_CHANGED",
    details: `مدت پیش‌فرض جلسه از ${previous?.value ?? "—"} به ${minutes} دقیقه تغییر کرد`,
  });

  return { success: "مدت پیش‌فرض جلسه ذخیره شد." };
}

// ---------- ساخت/واکشی جلسه حضور ----------

export async function ensureAttendanceSession(sessionId: number) {
  const existing = await db.attendanceSession.findUnique({ where: { sessionId } });
  if (existing) return existing;

  const session = await db.session.findUnique({
    where: { id: sessionId },
    select: { id: true, courseId: true, groupId: true },
  });
  if (!session) return null;

  try {
    return await db.attendanceSession.create({
      data: { sessionId: session.id, courseId: session.courseId, groupId: session.groupId },
    });
  } catch {
    // در صورت ثبت هم‌زمان توسط درخواست دیگر
    return db.attendanceSession.findUnique({ where: { sessionId } });
  }
}

/** ایجاد ردیف وضعیت «ثبت‌نشده» برای تمام هنرجویان فعلی دوره */
export async function ensureAttendanceRecords(attendanceSessionId: number): Promise<void> {
  const attendance = await db.attendanceSession.findUnique({
    where: { id: attendanceSessionId },
    select: { id: true, courseId: true, groupId: true },
  });
  if (!attendance) return;

  // فقط هنرجویان همان گروه (ترم) — نه کل دوره
  const students = await db.courseEnrollment.findMany({
    where: {
      courseId: attendance.courseId,
      ...(attendance.groupId ? { groupId: attendance.groupId } : {}),
    },
    select: { studentId: true },
  });
  if (students.length === 0) return;

  // SQLite از skipDuplicates پشتیبانی نمی‌کند؛ فقط ردیف‌های جدید ساخته می‌شوند
  const existing = await db.attendanceRecord.findMany({
    where: { attendanceSessionId: attendance.id },
    select: { studentId: true },
  });
  const recorded = new Set(existing.map((row) => row.studentId));
  const missing = students.filter((row) => !recorded.has(row.studentId));
  if (missing.length === 0) return;

  await db.attendanceRecord
    .createMany({
      data: missing.map((row) => ({
        attendanceSessionId: attendance.id,
        studentId: row.studentId,
        courseId: attendance.courseId,
        groupId: attendance.groupId,
        status: "UNRECORDED",
      })),
    })
    .catch(() => undefined);
}

// ---------- Audit Log ----------

export async function writeAttendanceAudit(input: {
  actor?: CurrentUser | null;
  attendanceSessionId?: number | null;
  courseId?: number | null;
  action: string;
  studentId?: number | null;
  studentName?: string | null;
  previousStatus?: string | null;
  newStatus?: string | null;
  details?: string;
}): Promise<void> {
  try {
    await db.attendanceAuditLog.create({
      data: {
        attendanceSessionId: input.attendanceSessionId ?? null,
        courseId: input.courseId ?? null,
        actorId: input.actor?.id ?? null,
        actorName: input.actor?.fullName ?? "سیستم",
        actorRole: input.actor?.role ?? "SYSTEM",
        action: input.action,
        studentId: input.studentId ?? null,
        studentName: input.studentName ?? null,
        previousStatus: input.previousStatus ?? null,
        newStatus: input.newStatus ?? null,
        details: input.details ?? "",
      },
    });
  } catch (error) {
    console.error("[attendance-audit]", error instanceof Error ? error.message : error);
  }
}

// ---------- کلید محرمانه و توکن QR ----------

let cachedQrSecret: Buffer | null = null;

async function getQrSecret(): Promise<Buffer> {
  const fromEnv = process.env.ATTENDANCE_QR_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return Buffer.from(fromEnv, "utf8");
  if (cachedQrSecret) return cachedQrSecret;

  const storage = getStorage();
  const stored = await storage.get(QR_SECRET_KEY).catch(() => null);
  if (stored && stored.length >= 32) {
    cachedQrSecret = stored;
    return stored;
  }

  const secret = randomBytes(32);
  await storage.put(QR_SECRET_KEY, secret).catch(() => undefined);
  cachedQrSecret = secret;
  return secret;
}

function signQrToken(input: {
  id: number;
  nonce: string;
  attendanceSessionId: number;
  expiresAt: Date;
}, secret: Buffer): string {
  const payload = `${input.id}|${input.nonce}|${input.attendanceSessionId}|${input.expiresAt.getTime()}`;
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** ساخت رشته توکن QR از رکورد ذخیره‌شده (توکن خام در دیتابیس نیست) */
export async function buildQrTokenValue(row: {
  id: number;
  nonce: string;
  attendanceSessionId: number;
  expiresAt: Date;
}): Promise<string> {
  const secret = await getQrSecret();
  return `${row.id}.${signQrToken(row, secret)}`;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** توکن فعال و معتبر جلسه (برای نمایش QR) */
export async function getActiveQrToken(attendanceSessionId: number) {
  const now = new Date();
  const row = await db.attendanceQrToken.findFirst({
    where: {
      attendanceSessionId,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { id: "desc" },
  });
  if (!row) return null;
  return { row, token: await buildQrTokenValue(row) };
}

// ---------- اعلان‌ها ----------

async function courseStudentIds(courseId: number, groupId: number | null): Promise<number[]> {
  const rows = await db.courseEnrollment.findMany({
    where: {
      courseId,
      ...(groupId ? { groupId } : {}),
      student: { isActive: true },
    },
    select: { studentId: true },
  });
  return rows.map((row) => row.studentId);
}

// ---------- شروع جلسه ----------

export async function startAttendanceSession(
  user: CurrentUser,
  sessionId: number,
  durationMinutes: number | null
): Promise<AttendanceActionResult> {
  await sweepExpiredSessions().catch(() => undefined);

  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: {
      course: { select: { id: true, title: true, isActive: true } },
      group: { select: { id: true, code: true } },
    },
  });
  if (!session) return { error: "جلسه موردنظر پیدا نشد." };
  if (!(await canManageCourse(user, session.courseId, session.groupId))) {
    return { error: "شما اجازه مدیریت حضور و غیاب این دوره را ندارید." };
  }

  const attendance = await ensureAttendanceSession(sessionId);
  if (!attendance) return { error: "جلسه موردنظر پیدا نشد." };

  if (attendance.status === "ACTIVE") {
    return { error: "این جلسه در حال برگزاری است." };
  }
  if (attendance.status === "COMPLETED") {
    return { error: "این جلسه قبلاً پایان یافته و امکان شروع دوباره ندارد." };
  }

  if (
    durationMinutes !== null &&
    (!Number.isInteger(durationMinutes) ||
      durationMinutes < ATTENDANCE_MIN_DURATION ||
      durationMinutes > ATTENDANCE_MAX_DURATION)
  ) {
    return { error: "مدت جلسه معتبر نیست." };
  }

  const effectiveDuration = durationMinutes ?? (await getDefaultDurationMinutes());
  const now = new Date();
  const expiresAt = new Date(now.getTime() + effectiveDuration * 60_000);

  const claimed = await db.attendanceSession.updateMany({
    where: { id: attendance.id, status: "SCHEDULED" },
    data: {
      status: "ACTIVE",
      startedAt: now,
      expiresAt,
      durationMinutes: durationMinutes,
      startedById: user.id,
      endedAt: null,
      endMode: null,
      endedById: null,
    },
  });
  if (claimed.count === 0) {
    return { error: "این جلسه هم‌اکنون توسط کاربر دیگری آغاز شد." };
  }

  // ابطال توکن‌های قبلی و صدور توکن تازه
  const nonce = randomBytes(24).toString("hex");
  await db.$transaction([
    db.attendanceQrToken.updateMany({
      where: { attendanceSessionId: attendance.id, revokedAt: null },
      data: { revokedAt: now },
    }),
    db.attendanceQrToken.create({
      data: {
        attendanceSessionId: attendance.id,
        nonce,
        expiresAt,
        issuedById: user.id,
      },
    }),
  ]);

  await ensureAttendanceRecords(attendance.id);

  await writeAttendanceAudit({
    actor: user,
    attendanceSessionId: attendance.id,
    courseId: session.courseId,
    action: "SESSION_STARTED",
    newStatus: "ACTIVE",
    details: `مدت جلسه: ${effectiveDuration} دقیقه`,
  });

  const studentIds = await courseStudentIds(session.courseId, session.groupId);
  await notifyMany(studentIds, {
    type: NOTIFICATION_TYPES.ATTENDANCE_SESSION_STARTED,
    title: `جلسه «${session.title}» آغاز شد`,
    body: `جلسه دوره ${session.course.title} در حال برگزاری است؛ در صورت حضور، با QR جلسه حضور خود را ثبت کنید.`,
    href: "/dashboard/attendance",
    dedupeBase: `att:start:${attendance.id}`,
  });

  return { success: "جلسه آغاز شد و QR فعال شد." };
}

// ---------- پایان جلسه (دستی/خودکار) ----------

async function closeAttendanceSession(input: {
  attendanceSessionId: number;
  mode: "MANUAL" | "AUTOMATIC";
  actor: CurrentUser | null;
  now?: Date;
}): Promise<{ closed: boolean; error?: string }> {
  const now = input.now ?? new Date();
  const attendance = await db.attendanceSession.findUnique({
    where: { id: input.attendanceSessionId },
    include: {
      session: { select: { id: true, title: true, sortOrder: true } },
      course: { select: { id: true, title: true } },
    },
  });
  if (!attendance) return { closed: false, error: "جلسه موردنظر پیدا نشد." };
  if (attendance.status !== "ACTIVE") return { closed: false };

  const endedAt =
    input.mode === "AUTOMATIC" && attendance.expiresAt ? attendance.expiresAt : now;

  // Claim اتمیک: فقط اگر هنوز ACTIVE است بسته می‌شود (جلوگیری از پایان دوگانه)
  const claimed = await db.attendanceSession.updateMany({
    where: { id: attendance.id, status: "ACTIVE" },
    data: {
      status: "COMPLETED",
      endedAt,
      endMode: input.mode,
      endedById: input.actor?.id ?? null,
    },
  });
  if (claimed.count === 0) return { closed: false };

  await db.attendanceQrToken.updateMany({
    where: { attendanceSessionId: attendance.id, revokedAt: null },
    data: { revokedAt: now },
  });

  await writeAttendanceAudit({
    actor: input.actor,
    attendanceSessionId: attendance.id,
    courseId: attendance.courseId,
    action: input.mode === "MANUAL" ? "SESSION_ENDED_MANUAL" : "SESSION_ENDED_AUTOMATIC",
    previousStatus: "ACTIVE",
    newStatus: "COMPLETED",
    details:
      input.mode === "AUTOMATIC"
        ? "جلسه بر اساس مدت تعیین‌شده به‌صورت خودکار بسته شد"
        : "جلسه به‌صورت دستی بسته شد",
  });

  const studentIds = await courseStudentIds(attendance.courseId, attendance.groupId);
  await notifyMany(studentIds, {
    type: NOTIFICATION_TYPES.ATTENDANCE_SESSION_ENDED,
    title: `جلسه «${attendance.session.title}» پایان یافت`,
    body: "ثبت حضور با QR برای این جلسه بسته شد.",
    href: "/dashboard/attendance",
    dedupeBase: `att:end:${attendance.id}`,
  });

  const unrecorded = await db.attendanceRecord.findMany({
    where: { attendanceSessionId: attendance.id, status: "UNRECORDED" },
    select: { studentId: true },
  });
  await notifyMany(
    unrecorded.map((row) => row.studentId),
    {
      type: NOTIFICATION_TYPES.ATTENDANCE_NOT_RECORDED,
      title: `وضعیت حضور شما در جلسه «${attendance.session.title}» ثبت نشد`,
      body: "برای این جلسه وضعیت حضوری ثبت نشده است. در صورت نیاز با مدرس یا مدیریت هماهنگ کنید.",
      href: "/dashboard/attendance",
      dedupeBase: `att:missing:${attendance.id}`,
    }
  );

  return { closed: true };
}

export async function endAttendanceSession(
  user: CurrentUser,
  sessionId: number
): Promise<AttendanceActionResult> {
  await sweepExpiredSessions().catch(() => undefined);

  const attendance = await db.attendanceSession.findUnique({
    where: { sessionId },
    select: { id: true, courseId: true, groupId: true, status: true },
  });
  if (!attendance) return { error: "جلسه موردنظر پیدا نشد." };
  if (!(await canManageCourse(user, attendance.courseId, attendance.groupId))) {
    return { error: "شما اجازه مدیریت این جلسه را ندارید." };
  }
  if (attendance.status !== "ACTIVE") {
    return { error: "این جلسه در حال برگزاری نیست." };
  }

  const result = await closeAttendanceSession({
    attendanceSessionId: attendance.id,
    mode: "MANUAL",
    actor: user,
  });
  if (!result.closed) return { error: result.error ?? "پایان جلسه انجام نشد." };
  return { success: "جلسه پایان یافت و QR باطل شد." };
}

// ---------- پایان خودکار (سرورمحور) ----------

/** بستن تمام جلسه‌های ACTIVE که زمان انقضایشان گذشته است */
export async function sweepExpiredSessions(): Promise<number> {
  ensureAttendanceScheduler();
  try {
    const now = new Date();
    const expired = await db.attendanceSession.findMany({
      where: { status: "ACTIVE", expiresAt: { lte: now } },
      orderBy: { expiresAt: "asc" },
      take: 50,
      select: { id: true },
    });

    let closed = 0;
    for (const row of expired) {
      const result = await closeAttendanceSession({
        attendanceSessionId: row.id,
        mode: "AUTOMATIC",
        actor: null,
        now,
      }).catch(() => ({ closed: false }));
      if (result.closed) closed += 1;
    }
    return closed;
  } catch (error) {
    console.error("[attendance-sweep]", error instanceof Error ? error.message : error);
    return 0;
  }
}

/**
 * زمان‌سنج سراسری سرور. در فرایند Node سرور (next start / next dev) زنده می‌ماند
 * و مستقل از مرورگر جلسه‌های منقضی را می‌بندد. اگر سرور خاموش باشد، پس از
 * راه‌اندازی مجدد، اولین دسترسی جلسه‌های منقضی را می‌بندد (وضعیت در دیتابیس است).
 */
export function ensureAttendanceScheduler(): void {
  if (typeof window !== "undefined") return;
  const globalForAttendance = globalThis as unknown as {
    inovaAttendanceTimer?: ReturnType<typeof setInterval>;
  };
  if (globalForAttendance.inovaAttendanceTimer) return;

  const timer = setInterval(() => {
    void sweepExpiredSessions();
  }, 30_000);
  timer.unref?.();
  globalForAttendance.inovaAttendanceTimer = timer;
  void sweepExpiredSessions();
}

// ---------- تولید QR جدید ----------

export async function rotateAttendanceQr(
  user: CurrentUser,
  sessionId: number
): Promise<AttendanceActionResult> {
  await sweepExpiredSessions().catch(() => undefined);

  const attendance = await db.attendanceSession.findUnique({
    where: { sessionId },
    select: { id: true, courseId: true, groupId: true, status: true, expiresAt: true },
  });
  if (!attendance) return { error: "جلسه موردنظر پیدا نشد." };
  if (!(await canManageCourse(user, attendance.courseId, attendance.groupId))) {
    return { error: "شما اجازه مدیریت این جلسه را ندارید." };
  }
  if (attendance.status !== "ACTIVE" || !attendance.expiresAt) {
    return { error: "QR فقط در جلسه در حال برگزاری قابل تولید است." };
  }
  if (attendance.expiresAt.getTime() <= Date.now()) {
    return { error: "زمان جلسه به پایان رسیده است." };
  }

  const now = new Date();
  await db.$transaction([
    db.attendanceQrToken.updateMany({
      where: { attendanceSessionId: attendance.id, revokedAt: null },
      data: { revokedAt: now },
    }),
    db.attendanceQrToken.create({
      data: {
        attendanceSessionId: attendance.id,
        nonce: randomBytes(24).toString("hex"),
        expiresAt: attendance.expiresAt,
        issuedById: user.id,
      },
    }),
  ]);

  await writeAttendanceAudit({
    actor: user,
    attendanceSessionId: attendance.id,
    courseId: attendance.courseId,
    action: "QR_ROTATED",
    details: "QR جدید تولید و QR قبلی باطل شد",
  });

  return { success: "QR جدید تولید شد و QR قبلی باطل گردید." };
}

// ---------- ثبت دستی وضعیت ----------

export async function setAttendanceStatus(input: {
  user: CurrentUser;
  sessionId: number;
  studentId: number;
  status: AttendanceStatus;
}): Promise<AttendanceActionResult> {
  await sweepExpiredSessions().catch(() => undefined);

  const attendance = await db.attendanceSession.findUnique({
    where: { sessionId: input.sessionId },
    include: { course: { select: { id: true, title: true } } },
  });
  if (!attendance) return { error: "جلسه موردنظر پیدا نشد." };

  if (!(await canManageCourse(input.user, attendance.courseId, attendance.groupId))) {
    return { error: "شما اجازه ثبت وضعیت این دوره را ندارید." };
  }

  // مدرس فقط تا پایان جلسه؛ ادمین در جلسه فعال و پایان‌یافته
  if (attendance.status === "SCHEDULED") {
    return { error: "ابتدا جلسه را شروع کنید؛ ثبت وضعیت پیش از شروع جلسه ممکن نیست." };
  }
  if (input.user.role === "TEACHER" && attendance.status === "COMPLETED") {
    return { error: "جلسه پایان یافته است و امکان تغییر وضعیت توسط مدرس وجود ندارد." };
  }
  if (attendance.status === "ACTIVE" && attendance.expiresAt && attendance.expiresAt.getTime() <= Date.now()) {
    return { error: "زمان جلسه به پایان رسیده است." };
  }

  const enrolled = await db.courseEnrollment.findFirst({
    where: {
      studentId: input.studentId,
      courseId: attendance.courseId,
      ...(attendance.groupId ? { groupId: attendance.groupId } : {}),
    },
    select: { id: true },
  });
  if (!enrolled) return { error: "این هنرجو در دوره ثبت‌نام نکرده است." };

  const student = await db.user.findFirst({
    where: { id: input.studentId, role: "STUDENT" },
    select: { id: true, fullName: true },
  });
  if (!student) return { error: "هنرجوی موردنظر پیدا نشد." };

  const previous = await db.attendanceRecord.findUnique({
    where: {
      attendanceSessionId_studentId: {
        attendanceSessionId: attendance.id,
        studentId: input.studentId,
      },
    },
    select: { status: true },
  });

  const now = new Date();
  const isRecorded = input.status !== "UNRECORDED";

  await db.attendanceRecord.upsert({
    where: {
      attendanceSessionId_studentId: {
        attendanceSessionId: attendance.id,
        studentId: input.studentId,
      },
    },
    update: {
      status: input.status,
      source: input.user.role === "ADMIN" ? "ADMIN" : "MANUAL",
      recordedAt: isRecorded ? now : null,
      recordedById: isRecorded ? input.user.id : null,
    },
    create: {
      attendanceSessionId: attendance.id,
      studentId: input.studentId,
      courseId: attendance.courseId,
      groupId: attendance.groupId,
      status: input.status,
      source: input.user.role === "ADMIN" ? "ADMIN" : "MANUAL",
      recordedAt: isRecorded ? now : null,
      recordedById: isRecorded ? input.user.id : null,
    },
  });

  if ((previous?.status ?? "UNRECORDED") !== input.status) {
    await writeAttendanceAudit({
      actor: input.user,
      attendanceSessionId: attendance.id,
      courseId: attendance.courseId,
      action: "RECORD_CHANGED",
      studentId: student.id,
      studentName: student.fullName,
      previousStatus: previous?.status ?? "UNRECORDED",
      newStatus: input.status,
      details: `${ATTENDANCE_STATUS_LABELS[previous?.status ?? "UNRECORDED"] ?? "—"} ← ${
        ATTENDANCE_STATUS_LABELS[input.status] ?? input.status
      }`,
    });
  }

  return { success: "وضعیت حضور ذخیره شد." };
}

// ---------- ثبت حضور با QR (سمت هنرجو) ----------

export type QrScanCode =
  | "OK"
  | "INVALID"
  | "DUPLICATE"
  | "TEACHER_RECORDED"
  | "NOT_MEMBER"
  | "RATE_LIMITED";

export interface QrScanResult {
  ok: boolean;
  code: QrScanCode;
  message: string;
  courseTitle?: string;
  sessionLabel?: string;
}

const scanAttempts = new Map<string, { count: number; windowStart: number }>();

function checkScanRate(key: string): boolean {
  const now = Date.now();
  const record = scanAttempts.get(key);
  if (!record || now - record.windowStart > SCAN_WINDOW_MS) {
    scanAttempts.set(key, { count: 1, windowStart: now });
    return true;
  }
  record.count += 1;
  if (record.count > SCAN_MAX_ATTEMPTS) return false;
  return true;
}

const MESSAGES = {
  invalid: "این QR Code معتبر نیست یا زمان ثبت حضور به پایان رسیده است.",
  duplicate: "حضور شما قبلاً در این جلسه ثبت شده است.",
  teacher: "وضعیت حضور شما در این جلسه توسط مدرس ثبت شده است و با اسکن QR تغییر نمی‌کند.",
  notMember: "شما مجاز به ثبت حضور در این دوره نیستید.",
  rateLimited: "تعداد تلاش‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.",
};

export async function recordQrAttendance(
  student: CurrentUser,
  rawToken: string
): Promise<QrScanResult> {
  if (student.role !== "STUDENT") {
    return { ok: false, code: "NOT_MEMBER", message: MESSAGES.notMember };
  }
  if (!checkScanRate(`u${student.id}`)) {
    return { ok: false, code: "RATE_LIMITED", message: MESSAGES.rateLimited };
  }

  await sweepExpiredSessions().catch(() => undefined);

  const trimmed = String(rawToken ?? "").trim();
  const match = /^(\d{1,12})\.([A-Za-z0-9_-]{10,})$/.exec(trimmed);
  if (!match) return { ok: false, code: "INVALID", message: MESSAGES.invalid };

  const tokenId = Number(match[1]);
  const signature = match[2]!;
  if (!Number.isInteger(tokenId) || tokenId <= 0) {
    return { ok: false, code: "INVALID", message: MESSAGES.invalid };
  }

  const row = await db.attendanceQrToken.findUnique({
    where: { id: tokenId },
    include: {
      attendanceSession: {
        include: {
          course: { select: { id: true, title: true } },
          session: { select: { id: true, title: true, sortOrder: true } },
        },
      },
    },
  });
  if (!row) return { ok: false, code: "INVALID", message: MESSAGES.invalid };

  const secret = await getQrSecret();
  const expected = signQrToken(row, secret);
  if (!safeEqual(signature, expected)) {
    return { ok: false, code: "INVALID", message: MESSAGES.invalid };
  }

  const now = new Date();
  if (row.revokedAt || row.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, code: "INVALID", message: MESSAGES.invalid };
  }

  const attendance = row.attendanceSession;
  if (
    attendance.status !== "ACTIVE" ||
    !attendance.expiresAt ||
    attendance.expiresAt.getTime() <= now.getTime()
  ) {
    return { ok: false, code: "INVALID", message: MESSAGES.invalid };
  }

  const enrolled = await db.courseEnrollment.findFirst({
    where: {
      studentId: student.id,
      courseId: attendance.courseId,
      ...(attendance.groupId ? { groupId: attendance.groupId } : {}),
    },
    select: { id: true },
  });
  if (!enrolled) return { ok: false, code: "NOT_MEMBER", message: MESSAGES.notMember };

  const sessionLabel = `جلسه ${faNumber(attendance.session.sortOrder + 1)}`;
  const courseTitle = attendance.course.title;

  // رقابت امن: فقط ردیف UNRECORDED به‌روزرسانی می‌شود؛ در غیر این صورت ثبت تکراری است
  const outcome = await db.$transaction(async (tx) => {
    const result = await tx.attendanceRecord.updateMany({
      where: {
        attendanceSessionId: attendance.id,
        studentId: student.id,
        status: "UNRECORDED",
      },
      data: { status: "PRESENT", source: "QR", recordedAt: now, recordedById: null },
    });

    if (result.count > 0) {
      return { created: true, existing: null as { status: string; source: string | null } | null };
    }

    const existing = await tx.attendanceRecord.findUnique({
      where: {
        attendanceSessionId_studentId: {
          attendanceSessionId: attendance.id,
          studentId: student.id,
        },
      },
      select: { status: true, source: true },
    });

    if (!existing) {
      await tx.attendanceRecord.create({
        data: {
          attendanceSessionId: attendance.id,
          studentId: student.id,
          courseId: attendance.courseId,
          groupId: attendance.groupId,
          status: "PRESENT",
          source: "QR",
          recordedAt: now,
        },
      });
      return { created: true, existing: null as { status: string; source: string | null } | null };
    }

    return { created: false, existing };
  });

  if (!outcome.created) {
    const byTeacher = outcome.existing?.source !== "QR";
    return {
      ok: false,
      code: byTeacher ? "TEACHER_RECORDED" : "DUPLICATE",
      message: byTeacher ? MESSAGES.teacher : MESSAGES.duplicate,
      courseTitle,
      sessionLabel,
    };
  }

  await writeAttendanceAudit({
    actor: student,
    attendanceSessionId: attendance.id,
    courseId: attendance.courseId,
    action: "RECORD_CREATED_BY_QR",
    studentId: student.id,
    studentName: student.fullName,
    previousStatus: "UNRECORDED",
    newStatus: "PRESENT",
    details: "ثبت حضور با اسکن QR",
  });

  await notify({
    userId: student.id,
    type: NOTIFICATION_TYPES.ATTENDANCE_RECORDED,
    title: `حضور شما در ${sessionLabel} ثبت شد`,
    body: `دوره ${courseTitle}`,
    href: "/dashboard/attendance",
    dedupeKey: `att:qr:${attendance.id}:u${student.id}`,
  });

  return {
    ok: true,
    code: "OK",
    message: `حضور شما در ${sessionLabel} دوره ${courseTitle} با موفقیت ثبت شد.`,
    courseTitle,
    sessionLabel,
  };
}

// ---------- آمار وضعیت‌ها (فقط تعداد، بدون درصد) ----------

export interface AttendanceCounts {
  PRESENT: number;
  ABSENT: number;
  LATE: number;
  EXCUSED: number;
  UNRECORDED: number;
}

export function emptyAttendanceCounts(): AttendanceCounts {
  return { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, UNRECORDED: 0 };
}

export function countAttendanceStatuses(
  records: { status: string }[]
): AttendanceCounts {
  const counts = emptyAttendanceCounts();
  for (const record of records) {
    if (record.status in counts) {
      counts[record.status as keyof AttendanceCounts] += 1;
    }
  }
  return counts;
}
