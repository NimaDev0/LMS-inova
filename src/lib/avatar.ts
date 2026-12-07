/**
 * تصویر پروفایل — کلید ذخیره‌سازی، محدودیت‌ها و کمک‌تابع‌های امنیتی
 *
 * فایل‌ها در همان لایه Storage فعلی و خارج از public ذخیره می‌شوند و
 * تنها از طریق Route Handler کنترل‌شده ارائه می‌گردند.
 */
import { randomName } from "@/lib/storage";

/** پسوندهای مجاز تصویر پروفایل */
export const AVATAR_ALLOWED_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;

/** سقف حجم تصویر پروفایل بر حسب مگابایت (قابل تنظیم با AVATAR_MAX_UPLOAD_MB) */
export function getAvatarMaxUploadMb(): number {
  const mb = Number(process.env.AVATAR_MAX_UPLOAD_MB ?? 2);
  return Number.isFinite(mb) && mb > 0 ? mb : 2;
}

export function getAvatarMaxUploadBytes(): number {
  return getAvatarMaxUploadMb() * 1024 * 1024;
}

/** کلید تصادفی تصویر پروفایل — نام فایل قابل حدس نیست */
export function buildAvatarKey(userId: number, ext: string): string {
  return `uploads/avatars/${userId}/${randomName()}.${ext}`;
}

// کمک‌تابع آدرس تصویر در ماژول مستقل و سازگار با کلاینت نگه داشته شده است
export { avatarSrc } from "@/lib/avatar-url";

/**
 * حذف متادیتاهای غیرضروری JPEG (EXIF/XMP/ICC گامـا و Comment)
 * فقط قطعه‌های APP1 (0xFFE1)، APP13 (0xFFED) و COM (0xFFFE) حذف می‌شوند؛
 * داده تصویر و ساختار فایل دست‌نخورده می‌ماند.
 */
export function stripJpegMetadata(buffer: Buffer): Buffer {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return buffer;

  const parts: Buffer[] = [buffer.subarray(0, 2)];
  let offset = 2;

  while (offset + 1 < buffer.length) {
    if (buffer[offset] !== 0xff) return buffer; // ساختار نامعتبر → فایل اصلی برگردانده می‌شود

    const marker = buffer[offset + 1];

    // شروع داده فشرده تصویر یا پایان فایل: بقیه بایت‌ها بدون تغییر
    if (marker === 0xda || marker === 0xd9) {
      parts.push(buffer.subarray(offset));
      return Buffer.concat(parts);
    }

    // قطعه‌های بدون طول (RSTn / TEM)
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(buffer.subarray(offset, offset + 2));
      offset += 2;
      continue;
    }

    if (offset + 4 > buffer.length) return buffer;
    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (segmentLength < 2 || offset + 2 + segmentLength > buffer.length) return buffer;

    const isMetadata =
      marker === 0xe1 || // APP1 (EXIF / XMP)
      marker === 0xed || // APP13 (IPTC / Photoshop)
      marker === 0xfe; // COM (comment)

    if (!isMetadata) {
      parts.push(buffer.subarray(offset, offset + 2 + segmentLength));
    }
    offset += 2 + segmentLength;
  }

  return buffer;
}
