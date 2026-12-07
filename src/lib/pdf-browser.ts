/**
 * آپدیت ۱۶ — اجرای مرورگر محلی برای تبدیل HTML به PDF
 *
 * از همان روشی استفاده می‌شود که اسکریپت گزارش‌های پروژه دارد (Chrome/Edge نصب‌شده
 * روی همان سیستم، حالت headless). هیچ سرویس ابری یا وابستگی جدیدی اضافه نمی‌شود.
 * فایل موقت در پوشه موقت سیستم ساخته و بلافاصله پاک می‌شود؛ خروجی PDF هرگز در
 * مسیر public یا فضای ذخیره‌سازی عمومی ذخیره نمی‌شود.
 */
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";

const CANDIDATES = [
  process.env.INOVA_PDF_BROWSER,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
].filter((value): value is string => Boolean(value));

let cachedBrowser: string | null | undefined;

function resolveBrowser(): string | null {
  if (cachedBrowser !== undefined) return cachedBrowser;
  cachedBrowser = CANDIDATES.find((candidate) => {
    try {
      return existsSync(candidate);
    } catch {
      return false;
    }
  }) ?? null;
  return cachedBrowser;
}

export class PdfEngineUnavailableError extends Error {}

/** حداکثر دو تبدیل هم‌زمان تا پردازش PDF بقیه درخواست‌ها را کند نکند */
const MAX_CONCURRENT = 2;
let active = 0;
const waiting: (() => void)[] = [];

async function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active += 1;
    return;
  }
  await new Promise<void>((resolve) => waiting.push(resolve));
  active += 1;
}

function release(): void {
  active -= 1;
  const next = waiting.shift();
  if (next) next();
}

const RENDER_TIMEOUT_MS = 25_000;

function runBrowser(browser: string, htmlPath: string, pdfPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-sync",
        "--no-first-run",
        "--no-default-browser-check",
        "--no-pdf-header-footer",
        "--disable-dev-shm-usage",
        "--font-render-hinting=none",
        "--virtual-time-budget=1500",
        `--print-to-pdf=${pdfPath}`,
        `file:///${htmlPath.replace(/\\/g, "/")}`,
      ],
      { timeout: RENDER_TIMEOUT_MS, windowsHide: true, maxBuffer: 1024 * 1024 },
      (error) => {
        if (error) reject(error);
        else resolve();
      }
    );
  });
}

/** تبدیل HTML به بایت‌های PDF با موتور مرورگر محلی */
export async function htmlToPdf(html: string): Promise<Buffer> {
  const browser = resolveBrowser();
  if (!browser) {
    throw new PdfEngineUnavailableError(
      "موتور تولید PDF روی این سرور یافت نشد. Chrome یا Edge نصب‌شده لازم است."
    );
  }

  await acquire();
  const dir = path.join(os.tmpdir(), `inova-pdf-${randomBytes(8).toString("hex")}`);
  try {
    await fs.mkdir(dir, { recursive: true });
    const htmlPath = path.join(dir, "report.html");
    const pdfPath = path.join(dir, "report.pdf");
    await fs.writeFile(htmlPath, html, "utf8");
    await runBrowser(browser, htmlPath, pdfPath);
    return await fs.readFile(pdfPath);
  } finally {
    release();
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** آیا موتور PDF در دسترس است؟ (برای نمایش/پنهان‌کردن دکمه) */
export function isPdfEngineAvailable(): boolean {
  return resolveBrowser() !== null;
}
