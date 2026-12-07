/**
 * آپدیت ۱۷ — آپلود و ذخیره آیکون اختصاصی Badge (سمت سرور)
 *
 * قواعد امنیتی:
 *   - فقط PNG و WebP (SVG پذیرفته نمی‌شود؛ Sanitization امن ندارد)
 *   - محتوای واقعی فایل با امضای باینری بررسی می‌شود، نه فقط MIME اعلامی
 *   - سقف حجم و سقف/کف ابعاد کنترل می‌شود
 *   - نام فایل تصادفی توسط سرور تولید می‌شود (ضد Path Traversal)
 *   - فایل خارج از public و در همان لایه Storage فعلی ذخیره می‌شود
 */
import { db } from "@/lib/db";
import { getStorage, randomName } from "@/lib/storage";

export type BadgeIconExt = "png" | "webp";

export const BADGE_ICON_MIME: Record<BadgeIconExt, string> = {
  png: "image/png",
  webp: "image/webp",
};

/** سقف حجم آپلود — پیش‌فرض ۵۱۲ کیلوبایت (قابل تنظیم با BADGE_ICON_MAX_UPLOAD_KB) */
export function getBadgeIconMaxBytes(): number {
  const kb = Number(process.env.BADGE_ICON_MAX_UPLOAD_KB ?? 512);
  const safeKb = Number.isFinite(kb) && kb > 0 ? kb : 512;
  return safeKb * 1024;
}

/** بیشترین ابعاد مجاز — آیکون بزرگ‌تر از این برای نمایش کوچک بی‌معناست */
export const BADGE_ICON_MAX_DIMENSION = 1024;
export const BADGE_ICON_MIN_DIMENSION = 16;

/** کلید تصادفی فایل آیکون Badge */
export function buildBadgeIconKey(badgeId: number, ext: BadgeIconExt): string {
  return `uploads/badges/${badgeId}/${randomName()}.${ext}`;
}

interface ImageMeta {
  ext: BadgeIconExt;
  mime: string;
  width: number;
  height: number;
}

/** تشخیص امضای PNG — IHDR در بایت ۱۶ و ۲۰ ابعاد را دارد */
function detectPng(buffer: Buffer): ImageMeta | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buffer.length < 24) return null;
  for (let i = 0; i < signature.length; i++) {
    if (buffer[i] !== signature[i]) return null;
  }
  return {
    ext: "png",
    mime: BADGE_ICON_MIME.png,
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

/** تشخیص امضای WebP و ابعاد در سه حالت VP8X / VP8L / VP8 */
function detectWebp(buffer: Buffer): ImageMeta | null {
  if (buffer.length < 30) return null;
  if (buffer.toString("ascii", 0, 4) !== "RIFF") return null;
  if (buffer.toString("ascii", 8, 12) !== "WEBP") return null;

  const chunk = buffer.toString("ascii", 12, 16);

  if (chunk === "VP8X") {
    return {
      ext: "webp",
      mime: BADGE_ICON_MIME.webp,
      width: 1 + buffer.readUIntLE(24, 3),
      height: 1 + buffer.readUIntLE(27, 3),
    };
  }

  if (chunk === "VP8L") {
    if (buffer[20] !== 0x2f) return null;
    const bits = buffer.readUInt32LE(21);
    return {
      ext: "webp",
      mime: BADGE_ICON_MIME.webp,
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }

  if (chunk === "VP8 ") {
    // فریم هدر: ۳ بایت frame tag + کد شروع 9D 01 2A
    let offset = 20;
    if (buffer[offset] === 0x9d && buffer[offset + 1] === 0x01 && buffer[offset + 2] === 0x2a) {
      offset += 3;
    } else {
      offset = 26;
    }
    if (offset + 4 > buffer.length) return null;
    return {
      ext: "webp",
      mime: BADGE_ICON_MIME.webp,
      width: buffer.readUInt16LE(offset) & 0x3fff,
      height: buffer.readUInt16LE(offset + 2) & 0x3fff,
    };
  }

  return null;
}

/** تشخیص محتوای واقعی تصویر (PNG/WebP) — هر چیز دیگر رد می‌شود */
export function detectBadgeIcon(buffer: Buffer): ImageMeta | null {
  return detectPng(buffer) ?? detectWebp(buffer);
}

export type BadgeIconUpload =
  | { ok: true; ext: BadgeIconExt; mime: string; buffer: Buffer; width: number; height: number }
  | { ok: false; error: string };

export type ValidBadgeIconUpload = Extract<BadgeIconUpload, { ok: true }>;

/** اعتبارسنجی کامل فایل آپلودی پیش از هر نوشتن در حافظه/دیتابیس */
export async function readBadgeIconUpload(file: File): Promise<BadgeIconUpload> {
  const maxBytes = getBadgeIconMaxBytes();
  if (file.size === 0) return { ok: false, error: "فایل آیکون خالی است." };
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `حجم آیکون حداکثر ${Math.round(maxBytes / 1024)} کیلوبایت است.`,
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const meta = detectBadgeIcon(buffer);
  if (!meta) {
    return { ok: false, error: "فقط فایل تصویری معتبر PNG یا WebP پذیرفته می‌شود." };
  }
  if (
    !Number.isFinite(meta.width) ||
    !Number.isFinite(meta.height) ||
    meta.width < BADGE_ICON_MIN_DIMENSION ||
    meta.height < BADGE_ICON_MIN_DIMENSION
  ) {
    return {
      ok: false,
      error: `ابعاد آیکون باید حداقل ${BADGE_ICON_MIN_DIMENSION}×${BADGE_ICON_MIN_DIMENSION} پیکسل باشد.`,
    };
  }
  if (meta.width > BADGE_ICON_MAX_DIMENSION || meta.height > BADGE_ICON_MAX_DIMENSION) {
    return {
      ok: false,
      error: `ابعاد آیکون حداکثر ${BADGE_ICON_MAX_DIMENSION}×${BADGE_ICON_MAX_DIMENSION} پیکسل است.`,
    };
  }

  return {
    ok: true,
    ext: meta.ext,
    mime: meta.mime,
    buffer,
    width: meta.width,
    height: meta.height,
  };
}

/**
 * حذف فایل آیکون فقط اگر هیچ Badge دیگری به آن اشاره نکند.
 * فایل مشترک یا فایل Badgeهای دیگر هرگز حذف نمی‌شود.
 */
export async function deleteBadgeIconIfUnused(iconKey: string | null): Promise<void> {
  if (!iconKey) return;
  const used = await db.gamificationBadge.count({ where: { iconKey } });
  if (used > 0) return;
  await getStorage().delete(iconKey);
}

/** ذخیره فایل آیکون در لایه Storage موجود */
export async function storeBadgeIcon(
  badgeId: number,
  upload: Extract<BadgeIconUpload, { ok: true }>
): Promise<string> {
  const key = buildBadgeIconKey(badgeId, upload.ext);
  await getStorage().put(key, upload.buffer);
  return key;
}
