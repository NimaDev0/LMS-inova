/**
 * آپدیت ۱۷ — تبدیل امن دو تصویر ورودی به دارایی‌های بهینه پروژه
 *
 * ورودی‌ها همان دو فایل پیوست کاربر هستند و هیچ تصویر دیگری از اینترنت
 * دریافت یا جایگزین نمی‌شود. خروجی‌ها:
 *   public/images/inova-logo.webp        — نشان برند (۲۵۶px)
 *   public/images/hero-inova-mascot.webp — تصویر Hero داشبورد هنرجو (640px)
 *
 * نسبت تصویر حفظ می‌شود، کیفیت با کیفیت فشرده‌سازی کنترل‌شده و کانال شفافیت
 * (در صورت وجود) حفظ می‌گردد.
 */
import { promises as fs } from "fs";
import path from "path";
import sharp from "sharp";

const SRC_DIR = ".cloud-attachments";
const LOGO_SRC = path.join(
  SRC_DIR,
  "f2412e51d853cc2a6a3520e7cdafe5cfbdeec7c131eacd6c01d2ac9641364652.webp"
);
const HERO_SRC = path.join(
  SRC_DIR,
  "cbf99c04107d5489a870690d182426190580fb36df17823b4818bbd753653803.webp"
);
const OUT_DIR = "public/images";

async function convert(src, out, size, quality) {
  const meta = await sharp(src).metadata();
  await sharp(src)
    .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
    .webp({ quality, alphaQuality: 100, effort: 6 })
    .toFile(out);
  const stat = await fs.stat(out);
  return {
    out,
    inputBytes: (await fs.stat(src)).size,
    outputBytes: stat.size,
    inputSize: `${meta.width}x${meta.height}`,
    hasAlpha: meta.hasAlpha,
  };
}

const logo = await convert(LOGO_SRC, path.join(OUT_DIR, "inova-logo.webp"), 256, 88);
const hero = await convert(
  HERO_SRC,
  path.join(OUT_DIR, "hero-inova-mascot.webp"),
  640,
  82
);

console.log(JSON.stringify({ logo, hero }, null, 2));
