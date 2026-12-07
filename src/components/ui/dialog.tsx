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
    className={cn(
      "fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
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
      className={cn(
        "fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-1rem)] w-[calc(100dvw-1rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100dvw-2rem)]",
        className
      )}
      {...props}
    >
      <div className="dialog-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 sm:py-6">
        {children}
      </div>
      <DialogPrimitive.Close className="absolute inset-e-3 top-3 z-20 rounded-md bg-card/80 p-1 text-slate-400 backdrop-blur transition-colors hover:bg-secondary hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 sm:inset-e-4 sm:top-4">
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
        "sticky top-0 z-10 -mx-4 -mt-5 mb-1 flex flex-col gap-1.5 border-b border-border/50 bg-card px-4 pb-2.5 pt-5 pe-10 text-start sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6 sm:pe-12",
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
        "sticky bottom-0 z-10 -mx-4 -mb-5 mt-1 flex flex-col-reverse gap-2 border-t border-border/50 bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:-mb-6 sm:flex-row sm:justify-start sm:px-6 sm:pb-[max(1rem,env(safe-area-inset-bottom))]",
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
    className={cn("text-lg font-bold leading-snug text-slate-900", className)}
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
    className={cn("text-sm leading-relaxed text-slate-500", className)}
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
