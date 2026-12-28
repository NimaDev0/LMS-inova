"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn("ui-overlay", className)}
    {...props}
  />
));
DialogOverlay.displayName = "DialogOverlay";

/**
 * محتوای مودال مشترک — یک نقطه اصلاح برای تمام مودال‌های سامانه
 *
 * - مرکز واقعی صفحه (چیدمان فیزیکی left/translate؛ مستقل از RTL)
 * - عرض موبایل با حاشیه امن و بدون سرریز افقی
 * - سقف ارتفاع بر اساس dvh (نوار آدرس موبایل) + اسکرول داخلی
 * - هدر و فوتر چسبان تا دکمه‌های ثبت/لغو همیشه در دسترس باشند
 * - رعایت safe-area پایین صفحه در iOS
 * - قفل اسکرول پس‌زمینه، Escape و Focus Management توسط Radix انجام می‌شود
 */
const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      className={cn("ui-modal flex max-w-lg flex-col overflow-hidden", className)}
      {...props}
    >
      <div className="dialog-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-panel">
        {children}
      </div>
      <DialogPrimitive.Close className="absolute end-3 top-3 z-20 grid size-9 cursor-pointer place-items-center rounded-lg bg-surface-inset text-muted-foreground transition-colors hover:bg-accent hover:text-primary">
        <X className="size-4" />
        <span className="sr-only">بستن پنجره</span>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
));
DialogContent.displayName = "DialogContent";

/** هدر چسبان مودال — با اسکرول محتوا از دید خارج نمی‌شود */
function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "sticky top-0 z-10 -mx-panel mb-4 flex flex-col gap-1.5 border-b border-border bg-card px-panel py-4 pe-15 text-start",
        className
      )}
      {...props}
    />
  );
}

/** فوتر چسبان مودال — دکمه‌های ثبت/لغو همیشه در دسترس */
function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 -mx-panel mt-4 flex flex-col-reverse gap-2 border-t border-border bg-card px-panel pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:justify-start",
        className
      )}
      {...props}
    />
  );
}

const DialogTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("text-lg font-extrabold text-foreground", className)}
    {...props}
  />
));
DialogTitle.displayName = "DialogTitle";

const DialogDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm leading-relaxed text-muted-foreground", className)}
    {...props}
  />
));
DialogDescription.displayName = "DialogDescription";

export {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
