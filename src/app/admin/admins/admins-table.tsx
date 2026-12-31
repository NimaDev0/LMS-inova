"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import {
  Pencil,
  ShieldCheck,
  ShieldAlert,
  ShieldOff,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/inputs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ActiveBadge } from "@/components/shared/status-badges";
import { deleteAdminAction, setAdminActiveAction } from "@/actions/admins";
import type { AdminManagerRow } from "@/lib/admin-managers";
import { formatJalaliDate, faNumber, cn } from "@/lib/utils";
import { EditAdminDialog } from "./admin-dialogs";

interface Notice {
  type: "success" | "error";
  text: string;
}

export function AdminsTable({
  rows,
  currentAdminId,
  activeAdminCount,
}: {
  rows: AdminManagerRow[];
  currentAdminId: number;
  activeAdminCount: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = React.useState<Notice | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<AdminManagerRow | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = React.useState<AdminManagerRow | null>(null);

  const isLastActive = (admin: AdminManagerRow) =>
    admin.isActive && activeAdminCount <= 1;

  function rowGuard(admin: AdminManagerRow): { blocked: boolean; reason?: string } {
    if (admin.id === currentAdminId) {
      return { blocked: true, reason: "حساب خودتان را نمی‌توانید حذف یا غیرفعال کنید." };
    }
    if (isLastActive(admin)) {
      return { blocked: true, reason: "آخرین ادمین فعال سامانه قابل غیرفعال‌سازی یا حذف نیست." };
    }
    return { blocked: false };
  }

  function handleToggle(admin: AdminManagerRow, nextActive: boolean) {
    if (pending) return;
    if (!nextActive) {
      const guard = rowGuard(admin);
      if (guard.blocked) {
        setNotice({ type: "error", text: guard.reason ?? "این عملیات مجاز نیست." });
        return;
      }
      setConfirmDeactivate(admin);
      return;
    }
    setNotice(null);
    startTransition(async () => {
      const result = await setAdminActiveAction(admin.id, true, admin.isActive);
      if (result.error) {
        setNotice({ type: "error", text: result.error });
        router.refresh();
        return;
      }
      setNotice({ type: "success", text: result.success ?? "حساب فعال شد." });
      router.refresh();
    });
  }

  function confirmDeactivateNow() {
    if (!confirmDeactivate || pending) return;
    const target = confirmDeactivate;
    setNotice(null);
    startTransition(async () => {
      const result = await setAdminActiveAction(target.id, false, target.isActive);
      setConfirmDeactivate(null);
      if (result.error) {
        setNotice({ type: "error", text: result.error });
        router.refresh();
        return;
      }
      setNotice({ type: "success", text: result.success ?? "حساب غیرفعال شد." });
      router.refresh();
    });
  }

  function confirmDeleteNow() {
    if (!confirmDelete || pending) return;
    const target = confirmDelete;
    setNotice(null);
    startTransition(async () => {
      const result = await deleteAdminAction(target.id);
      setConfirmDelete(null);
      if (result.error) {
        setNotice({ type: "error", text: result.error });
        router.refresh();
        return;
      }
      setNotice({ type: "success", text: result.success ?? "ادمین حذف شد." });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {notice ? (
        <p
          role={notice.type === "error" ? "alert" : "status"}
          aria-live="polite"
          className={cn(
            "ui-feedback flex items-start gap-2 rounded-lg px-3 py-2 text-sm font-medium",
            notice.type === "error"
              ? "bg-destructive/10 text-destructive"
              : "bg-success/10 text-success"
          )}
        >
          {notice.type === "error" ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          )}
          <span>{notice.text}</span>
        </p>
      ) : null}

      {/* جدول دسکتاپ */}
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sticky start-0 z-20 bg-surface-inset">ادمین</TableHead>
              <TableHead>نام کاربری</TableHead>
              <TableHead>تاریخ عضویت</TableHead>
              <TableHead>وضعیت</TableHead>
              <TableHead className="w-48">عملیات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((admin) => {
              const isSelf = admin.id === currentAdminId;
              const guard = rowGuard(admin);
              return (
                <TableRow key={admin.id}>
                  <TableCell className="sticky start-0 z-10 bg-card">
                    <div className="flex items-center gap-3">
                      <span className="admin-avatar" aria-hidden="true">
                        {admin.fullName.trim().charAt(0) || "؟"}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                        {admin.fullName}
                        {isSelf ? (
                          <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-primary">
                            شما
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <code dir="ltr" className="admin-id inline-block text-start">
                      {admin.username}
                    </code>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatJalaliDate(admin.createdAt)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={admin.isActive}
                        disabled={pending || (admin.isActive && guard.blocked)}
                        title={
                          admin.isActive && guard.blocked
                            ? guard.reason
                            : admin.isActive
                              ? "غیرفعال‌سازی حساب"
                              : "فعال‌سازی حساب"
                        }
                        aria-label={
                          admin.isActive
                            ? `غیرفعال‌سازی ${admin.fullName}`
                            : `فعال‌سازی ${admin.fullName}`
                        }
                        onCheckedChange={(checked) => handleToggle(admin, checked)}
                      />
                      <ActiveBadge isActive={admin.isActive} />
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <EditAdminDialog
                        admin={admin}
                        currentAdminId={currentAdminId}
                        trigger={
                          <Button
                            variant="ghost"
                            size="iconSm"
                            title="ویرایش اطلاعات"
                            aria-label={`ویرایش ${admin.fullName}`}
                            disabled={pending}
                          >
                            <Pencil />
                          </Button>
                        }
                      />
                      {admin.isActive ? (
                        <Button
                          variant="ghost"
                          size="iconSm"
                          title={guard.blocked ? guard.reason : "غیرفعال‌سازی حساب"}
                          aria-label={`غیرفعال‌سازی ${admin.fullName}`}
                          disabled={pending || guard.blocked}
                          className="text-warning hover:bg-warning/10 hover:text-warning"
                          onClick={() => handleToggle(admin, false)}
                        >
                          <ShieldOff />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="iconSm"
                          title="فعال‌سازی حساب"
                          aria-label={`فعال‌سازی ${admin.fullName}`}
                          disabled={pending}
                          className="text-success hover:bg-success/10 hover:text-success"
                          onClick={() => handleToggle(admin, true)}
                        >
                          <ShieldCheck />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="iconSm"
                        title={guard.blocked ? guard.reason : "حذف ادمین"}
                        aria-label={`حذف ${admin.fullName}`}
                        disabled={pending || guard.blocked}
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => {
                          if (guard.blocked) {
                            setNotice({ type: "error", text: guard.reason ?? "این عملیات مجاز نیست." });
                            return;
                          }
                          setNotice(null);
                          setConfirmDelete(admin);
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* کارت‌های موبایل */}
      <div className="space-y-3 md:hidden">
        {rows.map((admin) => {
          const isSelf = admin.id === currentAdminId;
          const guard = rowGuard(admin);
          return (
            <article key={admin.id} className="admin-person">
              <div className="flex items-start gap-3">
                <span className="admin-avatar" aria-hidden="true">
                  {admin.fullName.trim().charAt(0) || "؟"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-foreground">
                    <span className="truncate">{admin.fullName}</span>
                    {isSelf ? (
                      <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-primary">
                        شما
                      </span>
                    ) : null}
                  </p>
                  <p dir="ltr" className="mt-0.5 truncate text-start font-mono text-[11px] text-muted-foreground">
                    {admin.username}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    عضویت: {formatJalaliDate(admin.createdAt)}
                  </p>
                </div>
                <ActiveBadge isActive={admin.isActive} />
              </div>

              <div className="admin-person-actions">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={admin.isActive}
                    disabled={pending || (admin.isActive && guard.blocked)}
                    title={admin.isActive && guard.blocked ? guard.reason : undefined}
                    aria-label={
                      admin.isActive
                        ? `غیرفعال‌سازی ${admin.fullName}`
                        : `فعال‌سازی ${admin.fullName}`
                    }
                    onCheckedChange={(checked) => handleToggle(admin, checked)}
                  />
                  <span className="text-xs font-semibold text-muted-foreground">
                    {admin.isActive ? "فعال" : "غیرفعال"}
                  </span>
                </div>
                <div className="contents">
                  <EditAdminDialog
                    admin={admin}
                    currentAdminId={currentAdminId}
                    trigger={
                      <Button variant="ghost" size="iconSm" title="ویرایش اطلاعات" aria-label={`ویرایش ${admin.fullName}`}>
                        <Pencil />
                      </Button>
                    }
                  />
                  {admin.isActive ? (
                    <Button
                      variant="ghost"
                      size="iconSm"
                      title={guard.blocked ? guard.reason : "غیرفعال‌سازی حساب"}
                      aria-label={`غیرفعال‌سازی ${admin.fullName}`}
                      disabled={pending || guard.blocked}
                      className="text-warning hover:bg-warning/10 hover:text-warning"
                      onClick={() => handleToggle(admin, false)}
                    >
                      <ShieldOff />
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="iconSm"
                      title="فعال‌سازی حساب"
                      aria-label={`فعال‌سازی ${admin.fullName}`}
                      disabled={pending}
                      className="text-success hover:bg-success/10 hover:text-success"
                      onClick={() => handleToggle(admin, true)}
                    >
                      <ShieldCheck />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="iconSm"
                    title={guard.blocked ? guard.reason : "حذف ادمین"}
                    aria-label={`حذف ${admin.fullName}`}
                    disabled={pending || guard.blocked}
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => {
                      if (guard.blocked) {
                        setNotice({ type: "error", text: guard.reason ?? "این عملیات مجاز نیست." });
                        return;
                      }
                      setNotice(null);
                      setConfirmDelete(admin);
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        {faNumber(activeAdminCount)} ادمین فعال در سامانه وجود دارد.
      </p>

      {/* تأیید غیرفعال‌سازی */}
      <AlertDialog
        open={confirmDeactivate !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirmDeactivate(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-warning" aria-hidden="true" />
              غیرفعال‌سازی حساب ادمین
            </AlertDialogTitle>
            <AlertDialogDescription>
              آیا از غیرفعال‌سازی «<b>{confirmDeactivate?.fullName}</b>» مطمئن هستید؟ این حساب
              نمی‌تواند وارد سامانه شود و همه نشست‌های فعال آن باطل می‌شوند. اطلاعات و سوابق
              حساب حفظ می‌گردد و می‌توانید بعداً آن را دوباره فعال کنید.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                confirmDeactivateNow();
              }}
            >
              {pending ? "در حال انجام…" : "بله، غیرفعال شود"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* تأیید حذف */}
      <AlertDialog
        open={confirmDelete !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirmDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-destructive" aria-hidden="true" />
              حذف حساب ادمین
            </AlertDialogTitle>
            <AlertDialogDescription>
              آیا از حذف «<b>{confirmDelete?.fullName}</b>» مطمئن هستید؟ این عملیات قابل بازگشت
              نیست. حساب حذف می‌شود، همه نشست‌های فعال آن باطل می‌گردد و سابقه عملیات در
              Audit Log باقی می‌ماند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                confirmDeleteNow();
              }}
            >
              {pending ? "در حال حذف…" : "بله، حذف شود"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
