import type { Metadata } from "next";
import Link from "next/link";
import { Search, ShieldCheck, ShieldAlert, Users, X } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import {
  listAdminManagers,
  countActiveAdmins,
  normalizeAdminSearch,
} from "@/lib/admin-managers";
import { parseServerPage } from "@/lib/pagination";
import { ServerPagination } from "@/components/shared/server-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/inputs";
import { CreateAdminDialog } from "./admin-dialogs";
import { AdminsTable } from "./admins-table";

export const metadata: Metadata = { title: "مدیریت ادمین‌ها" };
export const dynamic = "force-dynamic";

/**
 * مدیریت ادمین‌ها — فقط ADMIN (کنترل در Layout و همین صفحه سمت سرور)
 * جست‌وجو و صفحه‌بندی کاملاً سمت سرور است: هر تغییر آدرس، فقط همان صفحه از
 * دیتابیس خوانده می‌شود (skip/take) و کل فهرست به مرورگر فرستاده نمی‌شود.
 */
export default async function AdminManagersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const admin = await requireAdmin();
  const params = await searchParams;

  const q = normalizeAdminSearch(params.q);
  const [adminsPage, activeAdminCount] = await Promise.all([
    listAdminManagers({ page: parseServerPage(params.page), q }),
    countActiveAdmins(),
  ]);

  return (
    <div className="admin-page admin-people">
      <header className="admin-heading admin-heading-row">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
            مدیریت ادمین‌ها
          </h1>
          <p className="text-sm text-muted-foreground">
            افزودن، ویرایش، فعال‌سازی و حذف حساب مدیران سامانه — دسترسی ویژه مدیران
          </p>
        </div>
      </header>

      <div className="admin-search">
        <form
          method="get"
          action="/admin/admins"
          role="search"
          className="flex w-full flex-col gap-2 sm:max-w-xl sm:flex-row sm:items-center"
        >
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <Input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="جست‌وجو بر اساس نام یا نام کاربری…"
              className="ps-9"
              aria-label="جست‌وجوی ادمین"
              maxLength={100}
              autoComplete="off"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="outline">
              <Search />
              جست‌وجو
            </Button>
            {q ? (
              <Button asChild variant="ghost">
                <Link href="/admin/admins">
                  <X />
                  پاک‌کردن
                </Link>
              </Button>
            ) : null}
          </div>
        </form>
        <CreateAdminDialog />
      </div>

      {adminsPage.total === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title={q ? "نتیجه‌ای پیدا نشد" : "هنوز ادمینی ثبت نشده است"}
          description={
            q
              ? `برای «${q}» ادمینی یافت نشد. عبارت دیگری را امتحان کنید.`
              : "اولین ادمین را از دکمه «ادمین جدید» بسازید."
          }
        />
      ) : adminsPage.rows.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="نتیجه‌ای پیدا نشد"
          description="در این صفحه ادمینی وجود ندارد."
        />
      ) : (
        <AdminsTable
          rows={adminsPage.rows}
          currentAdminId={admin.id}
          activeAdminCount={activeAdminCount}
        />
      )}

      {adminsPage.total > 0 ? (
        <ServerPagination
          basePath="/admin/admins"
          params={{ q: q || undefined }}
          page={adminsPage.page}
          totalPages={adminsPage.totalPages}
          total={adminsPage.total}
          pageSize={adminsPage.pageSize}
          itemLabel="ادمین"
          ariaLabel="صفحه‌بندی ادمین‌ها"
        />
      ) : null}

      <p className="admin-footnote">
        <ShieldAlert className="size-3.5" />
        ادمین نمی‌تواند حساب خودش را حذف یا غیرفعال کند؛ حذف یا غیرفعال‌سازی آخرین ادمین فعال
        سامانه نیز ممنوع است.
        <Users className="size-3.5" />
        با غیرفعال‌سازی یا حذف، نشست‌های فعال آن حساب بی‌درنگ باطل می‌شوند و همه عملیات در
        Audit Log ثبت می‌گردد.
      </p>
    </div>
  );
}
