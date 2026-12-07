/**
 * اعتبارسنجی فایل‌های آپلودی سمت سرور: پسوند، حجم و امضای باینری (Magic Bytes)
 */
import {
  getFileExtension,
  MIME_BY_EXTENSION,
  getMaxUploadBytes,
} from "@/lib/validation";

/** بررسی امضای باینری واقعی فایل مطابق پسوند اعلام‌شده */
export function sniffMatchesExtension(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  switch (ext) {
    case "pdf":
      return buf.subarray(0, 5).toString("latin1") === "%PDF-";
    case "png":
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case "jpg":
    case "jpeg":
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case "zip":
    case "docx":
    case "pptx":
      // خانواده ZIP (شامل docx/pptx): PK\x03/\x05/\x07
      return buf[0] === 0x50 && buf[1] === 0x4b && [3, 5, 7].includes(buf[2]);
    case "webp":
      return (
        buf.subarray(0, 4).toString("latin1") === "RIFF" &&
        buf.subarray(8, 12).toString("latin1") === "WEBP"
      );
    default:
      return false;
  }
}

export interface ValidatedUpload {
  ext: string;
  mimeType: string;
  data: Buffer;
  size: number;
  originalName: string;
}

/**
 * اعتبارسنجی کامل یک فایل دریافتی؛ در صورت مشکل، پیام فارسی برمی‌گرداند.
 */
export function validateUpload(
  file: File,
  allowedExtensions: readonly string[]
): { ok: true; file: ValidatedUpload } | { ok: false; error: string } {
  const originalName = (file.name ?? "").replace(/[\r\n"/\\]+/g, " ").trim();
  const ext = getFileExtension(originalName);

  if (!originalName || !ext) {
    return { ok: false, error: "نام فایل نامعتبر است" };
  }
  if (!allowedExtensions.includes(ext)) {
    return {
      ok: false,
      error: `فرمت «${ext}» مجاز نیست. فرمت‌های مجاز: ${allowedExtensions.join("، ")}`,
    };
  }

  const maxBytes = getMaxUploadBytes();
  if (file.size <= 0) {
    return { ok: false, error: "فایل خالی است" };
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `حجم فایل از سقف مجاز (${Math.floor(maxBytes / (1024 * 1024))} مگابایت) بیشتر است`,
    };
  }

  return {
    ok: true,
    file: {
      ext,
      mimeType: MIME_BY_EXTENSION[ext] ?? "application/octet-stream",
      data: Buffer.alloc(0), // در Route با arrayBuffer پر می‌شود
      size: file.size,
      originalName,
    },
  };
}

// ===============================================================
// آپدیت ۰۸ — بررسی فایل‌های مسابقات
// ===============================================================

export interface ZipInspection {
  ok: boolean;
  error?: string;
  entries: number;
  totalUncompressed: number;
}

/** سقف‌های ایمنی آرشیو (ضد ZIP Bomb) */
export const ZIP_LIMITS = {
  maxEntries: 2000,
  maxTotalUncompressed: 200 * 1024 * 1024, // ۲۰۰ مگابایت
  maxRatio: 200, // نسبت حداکثر فشرده‌سازی برای هر ورودی
} as const;

/**
 * بررسی ساختار ZIP بدون استخراج و بدون اجرای هیچ محتوایی.
 * موارد بررسی‌شده: وجود EOCD، عدم رمزگذاری، تعداد ورودی‌ها، مجموع حجم
 * استخراج‌شده، نسبت فشرده‌سازی، و نام‌های ناامن (Path Traversal/مسیر مطلق).
 */
export function inspectZip(buffer: Buffer): ZipInspection {
  const result: ZipInspection = { ok: false, entries: 0, totalUncompressed: 0 };
  if (buffer.length < 22) {
    return { ...result, error: "آرشیو ZIP معتبر نیست." };
  }

  // یافتن End of Central Directory (حداکثر ۶۶ کیلوبایت انتهای فایل)
  const searchFrom = Math.max(0, buffer.length - 66 * 1024);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= searchFrom; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    return { ...result, error: "آرشیو ZIP معتبر نیست یا ناقص است." };
  }

  const totalEntries = buffer.readUInt16LE(eocd + 10);
  const cdSize = buffer.readUInt32LE(eocd + 12);
  const cdOffset = buffer.readUInt32LE(eocd + 16);

  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    return { ...result, error: "آرشیوهای ZIP64 برای بررسی پشتیبانی نمی‌شوند." };
  }
  if (totalEntries === 0) {
    return { ...result, error: "آرشیو ZIP خالی است." };
  }
  if (totalEntries > ZIP_LIMITS.maxEntries) {
    return {
      ...result,
      error: `تعداد فایل‌های آرشیو (${totalEntries}) از سقف ${ZIP_LIMITS.maxEntries} بیشتر است.`,
    };
  }
  if (cdOffset + cdSize > buffer.length) {
    return { ...result, error: "ساختار آرشیو ZIP نامعتبر است." };
  }

  let offset = cdOffset;
  let total = 0;
  for (let index = 0; index < totalEntries; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      return { ...result, error: "ساختار آرشیو ZIP نامعتبر است." };
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const compressed = buffer.readUInt32LE(offset + 20);
    const uncompressed = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);

    if ((flags & 0x1) !== 0) {
      return { ...result, error: "آرشیوهای رمزگذاری‌شده مجاز نیستند." };
    }
    if (compressed === 0xffffffff || uncompressed === 0xffffffff) {
      return { ...result, error: "آرشیوهای ZIP64 برای بررسی پشتیبانی نمی‌شوند." };
    }

    const nameStart = offset + 46;
    if (nameStart + nameLength > buffer.length) {
      return { ...result, error: "ساختار آرشیو ZIP نامعتبر است." };
    }
    const name = buffer.subarray(nameStart, nameStart + nameLength).toString("utf8");
    const normalized = name.replace(/\\/g, "/");
    if (
      !normalized ||
      normalized.startsWith("/") ||
      /^[a-zA-Z]:/.test(normalized) ||
      normalized.split("/").some((part) => part === "..")
    ) {
      return {
        ...result,
        error: "آرشیو شامل مسیر ناامن است و پذیرفته نمی‌شود.",
      };
    }
    if (normalized.includes("\u0000")) {
      return { ...result, error: "نام فایل داخل آرشیو نامعتبر است." };
    }

    if (uncompressed > 0 && compressed > 0) {
      const ratio = uncompressed / compressed;
      if (ratio > ZIP_LIMITS.maxRatio && uncompressed > 1024 * 1024) {
        return {
          ...result,
          error: "آرشیو بیش از حد فشرده شده است و پذیرفته نمی‌شود (احتمال ZIP Bomb).",
        };
      }
    }

    total += uncompressed;
    if (total > ZIP_LIMITS.maxTotalUncompressed) {
      return {
        ...result,
        error: "حجم استخراج‌شده آرشیو بیش از حد مجاز است (احتمال ZIP Bomb).",
      };
    }

    offset = nameStart + nameLength + extraLength + commentLength;
  }

  return { ok: true, entries: totalEntries, totalUncompressed: total };
}

/** بررسی این‌که محتوای فایل متن ساده است (برای فایل‌های سورس Allowlist) */
export function isProbablyText(buffer: Buffer): boolean {
  if (buffer.length === 0) return false;
  if (buffer.subarray(0, Math.min(buffer.length, 8192)).includes(0x00)) return false;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    let control = 0;
    for (const char of text) {
      const code = char.codePointAt(0) ?? 0;
      if (code < 9 || (code > 13 && code < 32)) control += 1;
    }
    return control / Math.max(text.length, 1) < 0.02;
  } catch {
    return false;
  }
}
