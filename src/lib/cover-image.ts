/**
 * پردازش و کش تصاویر کاور دوره (فقط سمت سرور)
 *
 * - تصویر آپلودی به WebP بهینه (عرض ۱۲۸۰) تبدیل می‌شود.
 * - نسخه‌های کوچک‌تر (۴۸۰ و ۹۶۰ پیکسل) برای کارت‌ها ساخته و در همان
 *   فضای ذخیره‌سازی امن (کنار فایل اصلی) نگهداری می‌شوند.
 * - برای کاورهای قدیمی، نسخه بهینه فقط در نخستین درخواست ساخته و ذخیره
 *   می‌شود؛ بنابراین نیازی به تبدیل دسته‌جمعی یا آپلود مجدد نیست.
 * - فایل اصلی و کلید ذخیره‌شده در دیتابیس دست‌نخورده می‌ماند.
 */
import sharp from "sharp";
import type { StorageAdapter } from "@/lib/storage";

export const COVER_WIDTHS = [480, 960, 1280] as const;
export type CoverWidth = (typeof COVER_WIDTHS)[number];
export const DEFAULT_COVER_WIDTH: CoverWidth = 1280;
export const COVER_FULL_SIZE = { width: 1280, height: 720 } as const;

const WEBP_QUALITY = 80;
const WEBP_EFFORT = 4;
const MAX_MEMORY_ENTRIES = 64;

export interface CoverImage {
  data: Buffer;
  mime: string;
  key: string;
}

/** تبدیل پارامتر w به عرض مجاز؛ مقدار نامعتبر → null */
export function parseCoverWidth(raw: string | null): CoverWidth | null {
  if (!raw) return null;
  const value = Number(raw);
  return (COVER_WIDTHS as readonly number[]).includes(value) ? (value as CoverWidth) : null;
}

function isWebpKey(key: string): boolean {
  return /\.webp$/i.test(key);
}

export function coverMimeFromKey(key: string): string {
  const ext = key.split(".").pop()?.toLowerCase();
  if (ext === "webp") return "image/webp";
  if (ext === "png") return "image/png";
  return "image/jpeg";
}

/** کلید نسخه بهینه: name.webp → name.w480.webp */
export function coverVariantKey(coverKey: string, width: CoverWidth): string {
  const base = coverKey.replace(/\.[^./]+$/, "");
  return `${base}.w${width}.webp`;
}

export function coverVariantKeys(coverKey: string): string[] {
  return COVER_WIDTHS.map((width) => coverVariantKey(coverKey, width));
}

/** تبدیل تصویر آپلودی کاور به WebP 16:9 با عرض حداکثر ۱۲۸۰ */
export async function optimizeCoverUpload(data: Buffer): Promise<Buffer> {
  return sharp(data)
    .rotate()
    .resize({
      width: COVER_FULL_SIZE.width,
      height: COVER_FULL_SIZE.height,
      fit: "cover",
      position: "centre",
      withoutEnlargement: true,
    })
    .webp({ quality: WEBP_QUALITY, effort: WEBP_EFFORT })
    .toBuffer();
}

async function renderVariant(source: Buffer, width: CoverWidth): Promise<Buffer> {
  return sharp(source)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY, effort: WEBP_EFFORT })
    .toBuffer();
}

/** ساخت و ذخیره نسخه‌های کارت (۴۸۰ و ۹۶۰) هنگام آپلود — یک بار برای همیشه */
export async function writeCoverThumbnails(
  storage: StorageAdapter,
  coverKey: string,
  source: Buffer
): Promise<void> {
  await Promise.all(
    COVER_WIDTHS.filter((width) => width !== DEFAULT_COVER_WIDTH).map(async (width) => {
      try {
        const variant = await renderVariant(source, width);
        await storage.put(coverVariantKey(coverKey, width), variant);
        remember(coverVariantKey(coverKey, width), variant);
      } catch {
        // اگر پردازش ناموفق بود، تصویر اصلی همچنان سالم می‌ماند و در درخواست بعدی تلاش می‌شود
      }
    })
  );
}

// ---------- کش حافظه و جلوگیری از پردازش هم‌زمان تکراری ----------

const globalForCover = globalThis as unknown as {
  inovaCoverCache?: Map<string, Buffer>;
  inovaCoverInflight?: Map<string, Promise<{ data: Buffer; mime: string } | null>>;
};

function memoryCache(): Map<string, Buffer> {
  if (!globalForCover.inovaCoverCache) globalForCover.inovaCoverCache = new Map();
  return globalForCover.inovaCoverCache;
}

function inflightMap(): Map<string, Promise<{ data: Buffer; mime: string } | null>> {
  if (!globalForCover.inovaCoverInflight) globalForCover.inovaCoverInflight = new Map();
  return globalForCover.inovaCoverInflight;
}

function remember(key: string, data: Buffer): void {
  const cache = memoryCache();
  cache.delete(key);
  cache.set(key, data);
  while (cache.size > MAX_MEMORY_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** حذف فایل اصلی و همه نسخه‌های بهینه از حافظه و کش حافظه */
export async function deleteCoverFiles(
  storage: StorageAdapter,
  coverKey: string
): Promise<void> {
  const keys = new Set<string>([coverKey, ...coverVariantKeys(coverKey)]);
  await Promise.allSettled([...keys].map((key) => storage.delete(key)));
  const base = coverKey.replace(/\.[^./]+$/, "");
  for (const key of memoryCache().keys()) {
    if (key === coverKey || key.startsWith(`${base}.`)) memoryCache().delete(key);
  }
}

/**
 * دریافت تصویر کاور با عرض درخواستی.
 *
 * - اگر نسخه بهینه روی دیسک باشد، مستقیم خوانده می‌شود (بدون پردازش مجدد).
 * - اگر نباشد (کاور قدیمی)، یک بار ساخته و ذخیره می‌شود.
 * - درخواست‌های هم‌زمان برای یک نسخه، یک پردازش مشترک دارند.
 * - در صورت خطای پردازش، فایل اصلی با MIME واقعی برگردانده می‌شود.
 */
export async function loadCoverImage(
  storage: StorageAdapter,
  coverKey: string,
  width: CoverWidth
): Promise<CoverImage | null> {
  const serveOriginal =
    width === DEFAULT_COVER_WIDTH && isWebpKey(coverKey);
  const targetKey = serveOriginal ? coverKey : coverVariantKey(coverKey, width);
  const targetMime = serveOriginal ? "image/webp" : "image/webp";

  const cached = memoryCache().get(targetKey);
  if (cached) return { data: cached, mime: targetMime, key: targetKey };

  const existing = await storage.get(targetKey);
  if (existing) {
    remember(targetKey, existing);
    return { data: existing, mime: targetMime, key: targetKey };
  }

  // کاور قدیمی یا نسخه ساخته‌نشده
  const inflight = inflightMap();
  let task = inflight.get(targetKey);
  if (!task) {
    task = (async () => {
      const source = await storage.get(coverKey);
      if (!source) return null;
      try {
        const variant = await renderVariant(source, width);
        await storage.put(targetKey, variant);
        remember(targetKey, variant);
        return { data: variant, mime: "image/webp" };
      } catch {
        return { data: source, mime: coverMimeFromKey(coverKey) };
      }
    })().finally(() => inflight.delete(targetKey));
    inflight.set(targetKey, task);
  }

  const loaded = await task;
  if (!loaded) return null;
  return { data: loaded.data, mime: loaded.mime, key: targetKey };
}
