/** بهینه‌سازی تصویر داشبورد. لوگوی رسمی مستقیماً در public/images نگهداری می‌شود. */
import { promises as fs } from "fs";
import path from "path";
import sharp from "sharp";

const SRC_DIR = ".cloud-attachments";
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

const hero = await convert(
  HERO_SRC,
  path.join(OUT_DIR, "hero-inova-mascot.webp"),
  640,
  82
);

console.log(JSON.stringify({ hero }, null, 2));
