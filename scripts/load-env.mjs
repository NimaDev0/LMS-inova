/**
 * بارگذاری فایل .env برای اسکریپت‌های Node — سازگار با Node 20 و بالاتر.
 *
 * چرا این فایل؟ فلگ `--env-file-if-exists` فقط از Node 22 در دسترس است و روی Node 20
 * خطای «bad option» می‌دهد. این ماژول همان کار را داخل خود اسکریپت انجام می‌دهد.
 *
 * قاعده‌ها (مطابق رفتار `--env-file` در Node):
 *   • متغیرهایی که از قبل در محیط تنظیم شده‌اند تغییر نمی‌کنند (اولویت با محیط).
 *   • اگر فایل .env نباشد، هیچ خطایی رخ نمی‌دهد.
 *   • خطوط خالی و خطوطی که با # شروع می‌شوند نادیده گرفته می‌شوند.
 *   • پشتیبانی از پیشوند `export` و از مقدار داخل کوتیشن.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseValue(raw) {
  const value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    return value.slice(1, -1);
  }
  // حذف توضیح پایانی مثل: KEY=value # comment
  const commentAt = value.indexOf(" #");
  return commentAt === -1 ? value : value.slice(0, commentAt).trim();
}

/** فایل .env را می‌خواند و متغیرهای تنظیم‌نشده را در process.env می‌گذارد. */
export function loadEnv(file = ".env") {
  const envPath = path.isAbsolute(file) ? file : path.join(root, file);
  let text;
  try {
    text = readFileSync(envPath, "utf8");
  } catch {
    return { loaded: false, path: envPath, keys: [] };
  }

  const keys = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(trimmed);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    process.env[key] = parseValue(rawValue);
    keys.push(key);
  }
  return { loaded: true, path: envPath, keys };
}

loadEnv();
