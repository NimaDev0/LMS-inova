import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const vazirmatn = localFont({
  src: "./fonts/Vazirmatn-Variable.woff2",
  variable: "--font-vazirmatn",
  weight: "100 900",
  display: "swap",
  preload: true,
});

export const metadata: Metadata = {
  title: {
    default: "سامانه آموزشی اینوا | مرکز هوش مصنوعی",
    template: "%s | سامانه آموزشی اینوا",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "سامانه آموزشی اینوا",
  },
  description:
    "سامانه آموزشی اختصاصی مرکز هوش مصنوعی اینوا — دسترسی هنرجویان به دوره‌ها، جلسات و جزوه‌های آموزشی",
  icons: {
    icon: [{ url: "/icon.png?v=89da8474-transparent", type: "image/png" }],
    apple: [{ url: "/apple-touch-icon.png?v=89da8474", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f3fa" },
    { media: "(prefers-color-scheme: dark)", color: "#10111b" },
  ],
};

/**
 * اسکریپت آغازین تم — پیش از اولین رنگ‌آمیزی اجرا می‌شود تا
 * پرش تم (theme flash) رخ ندهد. انتخاب ذخیره‌شده اولویت دارد و در
 * نبود آن، ترجیح سیستم‌عامل استفاده می‌شود.
 */
const themeInitScript = `
(function(){
  try {
    var stored = localStorage.getItem('inova-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = stored === 'dark' || stored === 'light' ? stored : (prefersDark ? 'dark' : 'light');
    var root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="fa"
      dir="rtl"
      className={vazirmatn.variable}
      suppressHydrationWarning
    >
      <head>
        <script
          id="inova-theme-init"
          // اجرای همگام پیش از رندر برای جلوگیری از پرش تم
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
