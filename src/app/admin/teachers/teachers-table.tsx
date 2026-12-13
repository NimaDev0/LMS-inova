"use client";

import * as React from "react";
import {
  Search,
  UserRoundSearch,
  Eye,
  Pencil,
  KeyRound,
  BookOpenCheck,
  Trash2,
  GraduationCap,
  IdCard,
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
import { Input, Checkbox } from "@/components/ui/inputs";
import { EmptyState } from "@/components/shared/empty-state";
import { ActiveBadge } from "@/components/shared/status-badges";
import { ActiveToggle } from "@/components/shared/active-toggle";
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import { AssignedCoursesDialog } from "@/components/admin/assigned-courses-dialog";
import { BulkUserActions } from "@/components/admin/bulk-user-actions";
import { LoadMoreButton } from "@/components/shared/load-more-button";
import { loadMoreAdminTeachersAction } from "@/actions/admin-people";
import { deleteTeacherAction, toggleTeacherActiveAction } from "@/actions/teachers";
import { avatarSrc } from "@/lib/avatar-url";
import { formatJalaliDate, cn, faNumber } from "@/lib/utils";
import {
  CreateTeacherDialog,
  EditTeacherDialog,
  ResetTeacherPasswordDialog,
  TeacherDetailsDialog,
  TeacherCoursesDialog,
  type TeacherRow,
} from "./teacher-dialogs";

export function TeachersTable({
  initialTeachers,
  initialTotal,
  initialNextOffset,
  courses,
}: {
  initialTeachers: TeacherRow[];
  initialTotal: number;
  initialNextOffset: number | null;
  courses: {
    id: number;
    title: string;
    isActive: boolean;
    groups: { id: number; code: string; isActive: boolean }[];
  }[];
}) {
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  // آپدیت ۱۹ — فهرست به‌صورت تدریجی کامل می‌شود؛ حذف/فیلتر/انتخاب ردیف‌های قبلی حفظ می‌شود
  const [teachers, setTeachers] = React.useState<TeacherRow[]>(initialTeachers);
  const [total, setTotal] = React.useState(initialTotal);
  const [nextOffset, setNextOffset] = React.useState<number | null>(initialNextOffset);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [loadingMore, startLoadMore] = React.useTransition();

  // پس از هر تغییر سمت سرور (ایجاد/ویرایش/حذف + router.refresh) فهرست با داده تازه هم‌گام می‌شود
  React.useEffect(() => {
    setTeachers(initialTeachers);
    setTotal(initialTotal);
    setNextOffset(initialNextOffset);
    setLoadError(null);
  }, [initialTeachers, initialTotal, initialNextOffset]);

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery
    ? teachers.filter(
        (t) =>
          t.fullName.toLowerCase().includes(normalizedQuery) ||
          t.username.toLowerCase().includes(normalizedQuery) ||
          (t.nationalId ?? "").includes(normalizedQuery)
      )
    : teachers;

  const allSelected =
    filtered.length > 0 && filtered.every((teacher) => selected.has(teacher.id));
  const selectedRows = teachers.filter((teacher) => selected.has(teacher.id));

  function toggleOne(id: number, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const teacher of filtered) {
        if (checked) next.add(teacher.id);
        else next.delete(teacher.id);
      }
      return next;
    });
  }

  /** فقط ۱۰ رکورد بعدی خوانده و به فهرست اضافه می‌شود (رکوردهای قبلی دوباره دریافت نمی‌شوند) */
  function loadMore() {
    if (nextOffset === null || loadingMore) return;
    setLoadError(null);
    startLoadMore(async () => {
      const chunk = await loadMoreAdminTeachersAction(nextOffset);
      if (chunk.error) {
        setLoadError(chunk.error);
        return;
      }
      setTeachers((prev) => {
        const seen = new Set(prev.map((row) => row.id));
        const additions = chunk.rows.filter((row) => !seen.has(row.id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      setTotal(chunk.total);
      setNextOffset(chunk.nextOffset);
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جست‌وجو بر اساس نام، نام کاربری یا کد ملی…"
            className="ps-9"
            aria-label="جست‌وجوی مدرس"
          />
        </div>
        <CreateTeacherDialog />
      </div>

      <BulkUserActions
        selected={selectedRows.map((teacher) => ({ id: teacher.id, fullName: teacher.fullName }))}
        role="TEACHER"
        onClear={() => setSelected(new Set())}
      />

      {total === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="هنوز مدرسی ثبت نشده است"
          description="اولین مدرس مرکز را بسازید تا بتوانید دوره‌ها را به او اختصاص دهید."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UserRoundSearch}
          title="نتیجه‌ای پیدا نشد"
          description={`برای «${query}» مدرسی یافت نشد.`}
        />
      ) : (
        <>
          <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-9 px-2">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(value) => toggleAll(value === true)}
                  aria-label="انتخاب همه مدرس‌های این صفحه"
                />
              </TableHead>
              <TableHead className="sticky start-0 z-20 bg-surface-inset">مدرس</TableHead>
              <TableHead>نام کاربری</TableHead>
              <TableHead className="hidden md:table-cell">کد ملی</TableHead>
              <TableHead className="w-20 px-2 text-center">دوره‌ها</TableHead>
              <TableHead className="hidden md:table-cell">تاریخ عضویت</TableHead>
              <TableHead>وضعیت</TableHead>
              <TableHead className="w-56">عملیات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((teacher) => {
              const avatar = avatarSrc(teacher.id, teacher.avatarKey);
              return (
                <TableRow
                  key={teacher.id}
                  data-state={selected.has(teacher.id) ? "selected" : undefined}
                  className={cn(selected.has(teacher.id) && "bg-accent/60")}
                >
                  <TableCell className="px-2">
                    <Checkbox
                      checked={selected.has(teacher.id)}
                      onCheckedChange={(value) => toggleOne(teacher.id, value === true)}
                      aria-label={`انتخاب ${teacher.fullName}`}
                    />
                  </TableCell>
                  <TableCell className="sticky start-0 z-10 bg-card">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-sm font-bold text-blue-700">
                        {avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={avatar}
                            alt=""
                            className="size-full object-cover"
                            width={36}
                            height={36}
                          />
                        ) : (
                          teacher.fullName.trim().charAt(0) || "؟"
                        )}
                      </span>
                      <span className="font-bold text-slate-800">{teacher.fullName}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <code
                      dir="ltr"
                      className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-600"
                    >
                      {teacher.username}
                    </code>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {teacher.nationalId ? (
                      <code
                        dir="ltr"
                        className="whitespace-nowrap rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700"
                      >
                        {teacher.nationalId}
                      </code>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </TableCell>
                  <TableCell className="px-2 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <span
                        className={cn(
                          "min-w-6 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
                          teacher.courses.length > 0
                            ? "bg-accent text-accent-foreground"
                            : "bg-surface-inset text-muted-foreground"
                        )}
                        title={`${faNumber(teacher.courses.length)} دوره تخصیص‌یافته`}
                      >
                        {faNumber(teacher.courses.length)}
                      </span>
                      <AssignedCoursesDialog
                        userId={teacher.id}
                        fullName={teacher.fullName}
                        role="TEACHER"
                        trigger={
                          <Button
                            variant="ghost"
                            size="iconSm"
                            title="مشاهده دوره‌های تخصیص‌یافته"
                            aria-label={`مشاهده دوره‌های تخصیص‌یافته ${teacher.fullName}`}
                          >
                            <Eye />
                          </Button>
                        }
                      />
                    </div>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-slate-500 md:table-cell">
                    {formatJalaliDate(teacher.createdAt)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <ActiveToggle
                        checked={teacher.isActive}
                        action={toggleTeacherActiveAction.bind(null, teacher.id)}
                      />
                      <ActiveBadge isActive={teacher.isActive} />
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <TeacherDetailsDialog
                        teacher={teacher}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="جزئیات هویتی">
                            <IdCard />
                          </Button>
                        }
                      />
                      <EditTeacherDialog
                        teacher={teacher}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="ویرایش اطلاعات">
                            <Pencil />
                          </Button>
                        }
                      />
                      <TeacherCoursesDialog
                        teacher={teacher}
                        courses={courses}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="تخصیص دوره">
                            <BookOpenCheck />
                          </Button>
                        }
                      />
                      <ResetTeacherPasswordDialog
                        teacher={teacher}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="تغییر رمز عبور">
                            <KeyRound />
                          </Button>
                        }
                      />
                      <ConfirmActionButton
                        action={deleteTeacherAction.bind(null, teacher.id)}
                        title="حذف مدرس"
                        description={
                          <>
                            آیا از حذف «<b>{teacher.fullName}</b>» مطمئن هستید؟ تخصیص دوره‌های او
                            برداشته می‌شود؛ سوابق مکاتبات و پیام‌های او حفظ می‌گردد. برای حفظ
                            سوابق از عملیات گروهی «حذف با حفظ سوابق» استفاده کنید.
                          </>
                        }
                      >
                        <Button
                          variant="ghost"
                          size="iconSm"
                          title="حذف مدرس"
                          className="text-red-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 />
                        </Button>
                      </ConfirmActionButton>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
          </div>

          {/* نمای کارتی موبایل — همه ستون‌های مهم بدون اسکرول افقی */}
          <div className="space-y-3 md:hidden">
            {filtered.map((teacher) => {
              const avatar = avatarSrc(teacher.id, teacher.avatarKey);
              return (
                <article key={teacher.id} className="neu-raised rounded-2xl p-3.5">
                  <div className="flex items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-sm font-bold text-blue-700">
                      {avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatar} alt="" className="size-full object-cover" width={40} height={40} />
                      ) : (
                        teacher.fullName.trim().charAt(0) || "؟"
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-foreground">{teacher.fullName}</p>
                      <p dir="ltr" className="mt-0.5 truncate text-start font-mono text-[11px] text-muted-foreground">
                        {teacher.username}
                      </p>
                      {teacher.nationalId ? (
                        <p dir="ltr" className="mt-0.5 truncate text-start font-mono text-[11px] text-slate-500">
                          {teacher.nationalId}
                        </p>
                      ) : null}
                    </div>
                    <ActiveBadge isActive={teacher.isActive} />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                    <AssignedCoursesDialog
                      userId={teacher.id}
                      fullName={teacher.fullName}
                      role="TEACHER"
                      trigger={
                        <Button variant="outline" size="sm" className="gap-1.5">
                          <Eye />
                          {faNumber(teacher.courses.length)} دوره
                        </Button>
                      }
                    />
                    <div className="ms-auto flex items-center gap-1">
                      <ActiveToggle
                        checked={teacher.isActive}
                        action={toggleTeacherActiveAction.bind(null, teacher.id)}
                      />
                      <TeacherDetailsDialog
                        teacher={teacher}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="جزئیات هویتی" aria-label={`جزئیات هویتی ${teacher.fullName}`}>
                            <IdCard />
                          </Button>
                        }
                      />
                      <EditTeacherDialog
                        teacher={teacher}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="ویرایش اطلاعات" aria-label={`ویرایش ${teacher.fullName}`}>
                            <Pencil />
                          </Button>
                        }
                      />
                      <TeacherCoursesDialog
                        teacher={teacher}
                        courses={courses}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="تخصیص دوره" aria-label={`تخصیص دوره به ${teacher.fullName}`}>
                            <BookOpenCheck />
                          </Button>
                        }
                      />
                      <ResetTeacherPasswordDialog
                        teacher={teacher}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="تغییر رمز عبور" aria-label={`تغییر رمز عبور ${teacher.fullName}`}>
                            <KeyRound />
                          </Button>
                        }
                      />
                      <ConfirmActionButton
                        action={deleteTeacherAction.bind(null, teacher.id)}
                        title="حذف مدرس"
                        description={
                          <>
                            آیا از حذف «<b>{teacher.fullName}</b>» مطمئن هستید؟ تخصیص دوره‌های او
                            برداشته می‌شود؛ سوابق مکاتبات و پیام‌های او حفظ می‌گردد.
                          </>
                        }
                      >
                        <Button
                          variant="ghost"
                          size="iconSm"
                          title="حذف مدرس"
                          aria-label={`حذف ${teacher.fullName}`}
                          className="text-red-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 />
                        </Button>
                      </ConfirmActionButton>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {total > 0 && nextOffset !== null ? (
        <LoadMoreButton
          loaded={teachers.length}
          total={total}
          loading={loadingMore}
          onClick={loadMore}
          error={loadError}
          label="بارگذاری مدرس‌های بیشتر"
        />
      ) : null}
    </div>
  );
}
