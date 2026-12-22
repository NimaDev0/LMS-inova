import type { NextConfig } from "next";

/**
 * آپدیت ۲۱ — Content-Security-Policy
 *
 * گام اول: حالت «گزارش‌محور» (Report-Only). در این حالت مرورگر سیاست را
 * اجرا نمی‌کند و فقط تخلف‌ها را در Console گزارش می‌دهد؛ بنابراین هیچ قابلیت
 * فعلی نمی‌شکند. پس از بازبینی گزارش‌ها، با گذاشتن CSP_ENFORCE=1 همین سیاست
 * اجرایی می‌شود، بدون تغییر کد.
 *
 * 'unsafe-inline' برای اسکریپت و استایل لازم است چون Next.js داده‌های RSC را
 * در اسکریپت درون‌خطی می‌فرستد و اسکریپت آغازین تم (src/app/layout.tsx) هم
 * درون‌خطی است. حذف آن فقط با روش nonce ممکن است (گام بعدی).
 */
const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const cspEnforced = process.env.CSP_ENFORCE === "1";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@node-rs/argon2", "sharp"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
          {
            key: cspEnforced
              ? "Content-Security-Policy"
              : "Content-Security-Policy-Report-Only",
            value: CSP_POLICY,
          },
        ],
      },
      {
        source: "/images/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=86400",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
