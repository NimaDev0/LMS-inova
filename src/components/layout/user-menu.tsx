"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  ChevronDown,
  GraduationCap,
  IdCard,
  LifeBuoy,
  LogOut,
  type LucideIcon,
} from "lucide-react";
import { useTransition } from "react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { logoutAction } from "@/actions/auth";
import { cn, faNumber } from "@/lib/utils";

export type UserMenuRole = "ADMIN" | "TEACHER" | "STUDENT";

interface UserMenuLink {
  href: string;
  label: string;
  icon: LucideIcon;
  /** شمارنده پیام‌های خوانده‌نشده/بی‌پاسخ همین نقش (در صورت وجود) */
  count?: number;
  /** آیا مسیر فعلی زیر این لینک است (برای حالت فعال) */
  active?: boolean;
}

/** مسیر نشان‌ها هر نقش */
const BADGES_HREF: Record<UserMenuRole, string> = {
  ADMIN: "/admin/gamification",
  TEACHER: "/teacher/badges",
  STUDENT: "/dashboard/badges",
};

const BADGES_LABEL: Record<UserMenuRole, string> = {
  ADMIN: "نشان‌ها و مقام‌ها",
  TEACHER: "نشان‌های هنرجویان",
  STUDENT: "نشان‌های من",
};

/** مسیر صفحه پیام‌های هر نقش — همان مسیرهای موجود سیستم تیکت (بدون مسیر تکراری) */
const MESSAGES_HREF: Record<UserMenuRole, string> = {
  ADMIN: "/admin/tickets",
  TEACHER: "/teacher/tickets",
  STUDENT: "/dashboard/tickets",
};

/**
 * منوی پروفایل — اطلاعات شخصی، نشان‌ها، پیام‌ها و پشتیبانی و خروج.
 * برای هر سه نقش یک ساختار است؛ فقط مقصد و برچسب نشان‌ها و پیام‌ها متفاوت است.
 * آپدیت ۱۵: گزینهٔ «پیام‌ها و پشتیبانی» به همان مسیر تیکت هر نقش بازگشت؛ هیچ
 * مسیر یا API جدیدی ساخته نشد و دسترسی‌ها همان مجوزهای فعلی هر نقش است.
 */
export function UserMenu({
  fullName,
  roleLabel,
  role,
  avatarUrl,
  messagesCount = 0,
  light = false,
}: {
  fullName: string;
  roleLabel: string;
  role: UserMenuRole;
  avatarUrl?: string | null;
  /** شمارنده پیام‌های خوانده‌نشده/بی‌پاسخ — از همان مقدار موجود هر نقش */
  messagesCount?: number;
  light?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const pathname = usePathname();

  const links: UserMenuLink[] = [
    { href: "/account", label: "اطلاعات شخصی و تصویر پروفایل", icon: IdCard },
    { href: BADGES_HREF[role], label: BADGES_LABEL[role], icon: Award },
    ...(role === "STUDENT"
      ? [
          {
            href: "/dashboard/report-card",
            label: "کارنامه",
            icon: GraduationCap,
            active: pathname.startsWith("/dashboard/report-card"),
          },
        ]
      : []),
    {
      href: MESSAGES_HREF[role],
      label: "پیام‌ها و پشتیبانی",
      icon: LifeBuoy,
      count: messagesCount,
    },
  ];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={fullName}
        className={cn("panel-user", light && "panel-user-light")}
      >
        <span className="panel-avatar" aria-hidden="true">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt="" className="size-full object-cover" width={32} height={32} />
          ) : (
            fullName.trim().charAt(0) || "؟"
          )}
        </span>
        <span className="panel-user-name">{fullName}</span>
        <ChevronDown aria-hidden="true" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className="panel-user-menu"
      >
        <DropdownMenuLabel className="flex flex-col items-start gap-1 rounded-lg bg-brand-gradient-soft">
          <span className="max-w-full truncate text-sm font-bold text-foreground">{fullName}</span>
          <span className="text-xs font-semibold text-primary">{roleLabel}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {links.map((item) => (
          <DropdownMenuItem key={item.href} asChild>
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "w-full cursor-pointer",
                item.active && "bg-accent text-primary"
              )}
            >
              <item.icon />
              <span className="truncate">{item.label}</span>
              {item.count && item.count > 0 ? (
                <span
                  className="panel-count"
                  aria-label={`${faNumber(item.count)} پیام خوانده‌نشده`}
                >
                  {faNumber(item.count)}
                </span>
              ) : null}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild disabled={pending}>
          <button
            type="button"
            onClick={() => startTransition(() => logoutAction())}
            className="w-full cursor-pointer text-start text-destructive focus:bg-destructive/10 focus:text-destructive [&_svg]:text-destructive"
          >
            <LogOut />
            {pending ? "در حال خروج…" : "خروج از حساب"}
          </button>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
