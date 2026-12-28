import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <main className="access-page">
      <div className="access-status rise">
        <div className="access-symbol text-primary" aria-hidden="true">
          <Compass className="size-10" />
        </div>
        <h1 className="text-2xl font-black">صفحه پیدا نشد</h1>
        <p className="text-sm leading-7 text-muted-foreground">
          صفحه‌ای که دنبال آن هستید وجود ندارد یا دسترسی شما به آن مجاز نیست.
        </p>
        <Link
          href="/"
          className="ui-button ui-action bg-brand-gradient px-5 py-3 text-sm text-white hover:brightness-110"
        >
          بازگشت به صفحه اصلی
        </Link>
      </div>
    </main>
  );
}
