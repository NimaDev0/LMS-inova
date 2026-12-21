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
        className={cn(
          "flex cursor-pointer items-center gap-2.5 rounded-full py-1 pe-2 ps-1 transition-[background-color,box-shadow,color] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
          light
            ? "border border-white/25 bg-white/10 text-white hover:bg-white/15"
            : "neu-raised text-foreground"
        )}
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full font-bold",
            light ? "bg-white/20 text-white" : "bg-brand-gradient text-white"
          )}
          aria-hidden="true"
        >
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt="" className="size-full object-cover" width={32} height={32} />
          ) : (
            fullName.trim().charAt(0) || "؟"
          )}
        </span>
        <span className="hidden max-w-32 truncate text-xs font-semibold sm:block">
          {fullName}
        </span>
        <ChevronDown
          className={cn("size-4 opacity-60", light ? "text-white" : "text-muted-foreground")}
          aria-hidden="true"
        />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className="max-h-[min(70vh,26rem)] min-w-60 overflow-y-auto"
      >
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="truncate text-sm font-bold text-foreground">{fullName}</span>
          <span className="text-[11px] font-medium text-muted-foreground">{roleLabel}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {links.map((item) => (
          <DropdownMenuItem key={item.href} asChild>
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "w-full cursor-pointer",
                item.active && "bg-secondary text-foreground"
              )}
            >
              <item.icon />
              <span className="truncate">{item.label}</span>
              {item.count && item.count > 0 ? (
                <span
                  className="ms-auto flex min-w-5 items-center justify-center rounded-full bg-primary/15 px-1.5 text-[10px] font-bold tabular-nums text-primary"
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
            className="w-full cursor-pointer text-start text-destructive focus:bg-destructive/10 [&_svg]:text-destructive"
          >
            <LogOut />
            {pending ? "در حال خروج…" : "خروج از حساب"}
          </button>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
