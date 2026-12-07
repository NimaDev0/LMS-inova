#!/usr/bin/env node
/**
 * پشتیبان‌گیری از دیتابیس و فایل‌های آموزشی
 * اجرا:  npm run db:backup
 *
 * خروجی: پوشه‌ای در storage/backups شامل نسخه SQLite و فایل‌های uploads
 * نکته: هنگام پشتیبان‌گیری، سرور در حال اجرا نباشد (یا از دستور sqlite3 .backup استفاده کنید).
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dbPath = path.join(root, "prisma", "dev.db");
const backupsDir = path.join(root, "storage", "backups");
const uploadsDir = path.join(root, "storage", "uploads");

const stamp = new Date()
  .toISOString()
  .replace(/[:T]/g, "-")
  .replace(/\..+$/, "");
const target = path.join(backupsDir, `backup-${stamp}`);

async function main() {
  await fs.mkdir(target, { recursive: true });

  // ۱) کپی دیتابیس SQLite
  if (await fs.stat(dbPath).catch(() => null)) {
    await fs.copyFile(dbPath, path.join(target, "dev.db"));
    console.log("✔ دیتابیس کپی شد: dev.db");
  } else {
    console.warn("⚠ فایل دیتابیس prisma/dev.db پیدا نشد.");
  }

  // ۲) کپی فایل‌های بارگذاری‌شده
  if (await fs.stat(uploadsDir).catch(() => null)) {
    await fs.cp(uploadsDir, path.join(target, "uploads"), { recursive: true });
    console.log("✔ پوشه uploads کپی شد.");
  } else {
    console.warn("⚠ پوشه storage/uploads پیدا نشد.");
  }

  console.log(`\nپشتیبان در مسیر زیر ساخته شد:\n  ${path.relative(root, target)}`);
  console.log("برای بازیابی، سرور را متوقف کرده و محتویات این پوشه را جایگزین کنید.");
}

main().catch((e) => {
  console.error("خطا در پشتیبان‌گیری:", e instanceof Error ? e.message : e);
  process.exit(1);
});
