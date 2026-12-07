import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
      <div className="flex size-16 items-center justify-center rounded-2xl bg-violet-100/70 text-violet-600">
        <Compass className="size-8" />
      </div>
      <h1 className="text-2xl font-extrabold text-slate-900">صفحه پیدا نشد</h1>
      <p className="max-w-sm text-sm leading-relaxed text-slate-500">
        صفحه‌ای که دنبال آن هستید وجود ندارد یا دسترسی شما به آن مجاز نیست.
      </p>
      <Link
        href="/"
        className="rounded-lg bg-brand-gradient px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-90"
      >
        بازگشت به صفحه اصلی
      </Link>
    </main>
  );
}
