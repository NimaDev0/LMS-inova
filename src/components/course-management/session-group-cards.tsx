"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, FileText, ListOrdered, Loader2 } from "lucide-react";
import type { SessionGroupRow } from "@/lib/group-sessions-types";
import { cn, faNumber } from "@/lib/utils";

/**
 * کارت‌های انتخاب گروه — نام/کد گروه و تعداد جلسات.
 * گروه انتخاب‌شده با رنگ برند مشخص می‌شود و انتخاب در آدرس (`?group=`) می‌ماند.
 * کلیک روی کارت با Transition سمت کلاینت انجام می‌شود تا هنگام تغییر گروه،
 * اسکلت بارگذاری نمایش داده شود و اطلاعات گروه قبلی پاک شود.
 */
export function SessionGroupCards({
  basePath,
  groups,
  selectedGroupId,
  pendingGroupId,
  compact = false,
  onSelect,
}: {
  basePath: string;
  groups: SessionGroupRow[];
  selectedGroupId?: number | null;
  pendingGroupId?: number | null;
  compact?: boolean;
  onSelect?: (groupId: number) => void;
}) {
  return (
    <div className={compact
      ? "grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] sm:gap-3"
      : "grid gap-3 sm:grid-cols-2 xl:grid-cols-3"}>
      {groups.map((group) => {
        const selected = group.id === selectedGroupId;
        const pending = group.id === pendingGroupId;
        const Indicator = pending ? Loader2 : selected ? CheckCircle2 : ChevronLeft;
        return (
          <Link
            key={group.id}
            href={`${basePath}?group=${group.id}`}
            aria-current={selected ? "page" : undefined}
            aria-busy={pending || undefined}
            onClick={(event) => {
              if (!onSelect) return;
              if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              ) {
                return;
              }
              event.preventDefault();
              onSelect(group.id);
            }}
            className={cn(
              "group relative flex min-w-0 overflow-hidden rounded-2xl border transition-colors",
              compact ? "items-center gap-2 p-3" : "flex-col gap-3 p-4 transition-all",
              selected
                ? "border-primary/60 bg-accent shadow-soft"
                : "border-border bg-card shadow-soft hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft-lg",
              pending && "opacity-80"
            )}
          >
            {compact ? (
              <>
                <span className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl text-sm font-extrabold",
                  selected ? "bg-brand-gradient text-white" : "bg-accent text-primary"
                )}>
                  <span className="sr-only">گروه </span><bdi>{group.code}</bdi>
                </span>
                <span className="flex-1 text-xs font-semibold text-secondary-foreground">
                  {faNumber(group.sessionCount)} جلسه
                  {!group.isActive && <span className="block text-warning">غیرفعال</span>}
                </span>
                <Indicator aria-hidden="true" className={cn("size-4 shrink-0 text-primary", pending && "animate-spin")} />
              </>
            ) : (
              <>
                <span
                  className={cn(
                    "absolute inset-x-0 top-0 h-1",
                    selected ? "bg-brand-gradient" : "bg-border"
                  )}
                  aria-hidden="true"
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "flex size-11 shrink-0 items-center justify-center rounded-xl text-base font-extrabold",
                        selected
                          ? "bg-brand-gradient text-white"
                          : "bg-violet-50 text-violet-600"
                      )}
                      aria-hidden="true"
                    >
                      {group.code}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">
                        گروه {group.code}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] font-semibold text-muted-foreground">
                        کد گروه: {group.code}
                      </p>
                      {group.courseTitle ? (
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {group.courseTitle}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {!group.isActive ? (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                      غیرفعال
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-xs font-semibold text-muted-foreground">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="flex items-center gap-1.5">
                      <ListOrdered className="size-3.5 text-primary" aria-hidden="true" />
                      {faNumber(group.sessionCount)} جلسه
                    </span>
                    {typeof group.materialCount === "number" ? (
                      <span className="flex items-center gap-1.5">
                        <FileText className="size-3.5 text-blue-500" aria-hidden="true" />
                        {faNumber(group.materialCount)} جزوه
                      </span>
                    ) : null}
                  </span>
                  <span className="flex items-center gap-1 text-primary">
                    {pending ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        در حال بارگذاری
                      </>
                    ) : (
                      <>
                        {selected ? "گروه انتخاب‌شده" : "مدیریت جلسات"}
                        <ChevronLeft
                          className="size-4 transition-transform group-hover:-translate-x-0.5"
                          aria-hidden="true"
                        />
                      </>
                    )}
                  </span>
                </div>
              </>
            )}
          </Link>
        );
      })}
    </div>
  );
}
