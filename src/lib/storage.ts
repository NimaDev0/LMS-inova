/**
 * لایه ذخیره‌سازی فایل — مستقل از نوع مقصد
 *
 * در نسخه فعلی: LocalStorageAdapter (ذخیره روی دیسک محلی)
 * در آینده: با پیاده‌سازی رابط StorageAdapter روی فضای سرور یا Object Storage
 * قابل جایگزینی است، بدون تغییر در منطق برنامه.
 */
import { promises as fs } from "fs";
import path from "path";
import { randomBytes } from "crypto";

export interface StorageAdapter {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<boolean>;
  exists(key: string): Promise<boolean>;
}

/** الگوی مجاز کلیدها: فقط حروف، عدد، خط تیره، زیرخط، نقطه و جداکننده پوشه */
const SAFE_KEY_RE = /^[a-zA-Z0-9._-]+(\/[a-zA-Z0-9._-]+)*$/;

export class StorageError extends Error {}

export class LocalStorageAdapter implements StorageAdapter {
  private readonly root: string;

  constructor(rootDir: string) {
    this.root = path.resolve(process.cwd(), rootDir);
  }

  /** حل‌کردن امن کلید به مسیر مطلق داخل ریشه ذخیره‌سازی (ضد Path Traversal) */
  private resolveKey(key: string): string {
    if (!key || key.length > 300 || key.includes("..") || !SAFE_KEY_RE.test(key)) {
      throw new StorageError("کلید ذخیره‌سازی نامعتبر است");
    }
    const abs = path.resolve(this.root, key);
    if (abs !== this.root && !abs.startsWith(`${this.root}${path.sep}`)) {
      throw new StorageError("کلید ذخیره‌سازی خارج از محدوده مجاز است");
    }
    return abs;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const abs = this.resolveKey(key);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, data);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      const abs = this.resolveKey(key);
      return await fs.readFile(abs);
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<boolean> {
    try {
      const abs = this.resolveKey(key);
      await fs.unlink(abs);
      return true;
    } catch {
      return false;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      const abs = this.resolveKey(key);
      await fs.access(abs);
      return true;
    } catch {
      return false;
    }
  }
}

// ---------- نمونه سراسری (تزریق‌پذیر برای تست) ----------

const globalForStorage = globalThis as unknown as { inovaStorage?: StorageAdapter };

export function getStorage(): StorageAdapter {
  if (!globalForStorage.inovaStorage) {
    globalForStorage.inovaStorage = new LocalStorageAdapter(
      process.env.STORAGE_DIR?.trim() || "./storage"
    );
  }
  return globalForStorage.inovaStorage;
}

// ---------- سازندگان کلید ----------

export function randomName(length = 24): string {
  return randomBytes(length).toString("hex");
}

/** کلید ذخیره‌سازی جزوه/فایل آموزشی جلسه */
export function buildMaterialKey(
  courseId: number,
  sessionId: number,
  ext: string
): string {
  return `uploads/courses/${courseId}/sessions/${sessionId}/${randomName()}.${ext}`;
}

/** کلید ذخیره‌سازی تصویر کاور دوره */
export function buildCoverKey(courseId: number, ext: string): string {
  return `uploads/courses/${courseId}/covers/${randomName()}.${ext}`;
}

// ---------- آپدیت ۰۳: فایل‌های تکالیف، پاسخ‌ها و بازخورد ----------

/** فایل راهنمای تکلیف */
export function buildAssignmentKey(assignmentId: number, ext: string): string {
  return `uploads/assignments/${assignmentId}/${randomName()}.${ext}`;
}

/** فایل پاسخ هنرجو — جدا بر اساس تکلیف، هنرجو و نسخه */
export function buildSubmissionKey(
  assignmentId: number,
  studentId: number,
  versionNo: number,
  ext: string
): string {
  return `uploads/submissions/${assignmentId}/${studentId}/v${versionNo}-${randomName()}.${ext}`;
}

/** فایل بازخورد/راهنمای مدرس */
export function buildFeedbackKey(submissionId: number, ext: string): string {
  return `uploads/feedback/${submissionId}/${randomName()}.${ext}`;
}

// ---------- آپدیت ۰۸: فایل‌های مسابقات ----------

/** فایل کاور، صورت‌مسئله یا راهنمای مسابقه */
export function buildCompetitionFileKey(
  competitionId: number,
  kind: string,
  ext: string
): string {
  const folder =
    kind === "COVER" ? "cover" : kind === "PROBLEM" ? "problem" : "guides";
  return `uploads/competitions/${competitionId}/${folder}/${randomName()}.${ext}`;
}

/** فایل پاسخ مسابقه — جدا بر اساس مسابقه، هنرجو و نسخه */
export function buildCompetitionSubmissionKey(
  competitionId: number,
  studentId: number,
  versionNo: number,
  ext: string
): string {
  return `uploads/competitions/${competitionId}/submissions/${studentId}/v${versionNo}-${randomName()}.${ext}`;
}
