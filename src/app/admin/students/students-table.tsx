"use client";

import * as React from "react";
import {
  Search,
  UserRoundSearch,
  Phone,
  Eye,
  Pencil,
  KeyRound,
  BookOpenCheck,
  Trash2,
  GraduationCap,
  IdCard,
  UserX,
  UserCheck,
  ArrowLeftRight,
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
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import { AssignedCoursesDialog } from "@/components/admin/assigned-courses-dialog";
import { BulkUserActions } from "@/components/admin/bulk-user-actions";
import { BulkGroupTransfer } from "@/components/admin/bulk-group-transfer";
import { DeactivateStudentDialog } from "@/components/admin/deactivate-student-dialog";
import { LoadMoreButton } from "@/components/shared/load-more-button";
import { loadMoreAdminStudentsAction } from "@/actions/admin-people";
import {
  deleteStudentAction,
  reactivateStudentAction,
} from "@/actions/students";
import { avatarSrc } from "@/lib/avatar-url";
import { formatJalaliDate, cn, faNumber } from "@/lib/utils";
import {
  CreateStudentDialog,
  EditStudentDialog,
  ResetPasswordDialog,
  StudentDetailsDialog,
  StudentCoursesDialog,
  TransferGroupDialog,
  type StudentRow,
  type CourseOption,
} from "./student-dialogs";

export function StudentsTable({
  initialStudents,
  initialTotal,
  initialNextOffset,
  courses,
}: {
  initialStudents: StudentRow[];
  initialTotal: number;
  initialNextOffset: number | null;
  courses: CourseOption[];
}) {
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  // آپدیت ۱۹ — فهرست به‌صورت تدریجی کامل می‌شود؛ حذف/فیلتر/انتخاب ردیف‌های قبلی حفظ می‌شود
  const [students, setStudents] = React.useState<StudentRow[]>(initialStudents);
  const [total, setTotal] = React.useState(initialTotal);
  const [nextOffset, setNextOffset] = React.useState<number | null>(initialNextOffset);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [loadingMore, startLoadMore] = React.useTransition();

  // پس از هر تغییر سمت سرور (ایجاد/ویرایش/حذف + router.refresh) فهرست با داده تازه هم‌گام می‌شود
  React.useEffect(() => {
    setStudents(initialStudents);
    setTotal(initialTotal);
    setNextOffset(initialNextOffset);
    setLoadError(null);
  }, [initialStudents, initialTotal, initialNextOffset]);

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery
    ? students.filter(
        (s) =>
          s.fullName.toLowerCase().includes(normalizedQuery) ||
          s.username.toLowerCase().includes(normalizedQuery) ||
          (s.nationalId ?? "").includes(normalizedQuery)
      )
    : students;

  const allSelected =
    filtered.length > 0 && filtered.every((student) => selected.has(student.id));
  const selectedRows = students.filter((student) => selected.has(student.id));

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
      for (const student of filtered) {
        if (checked) next.add(student.id);
        else next.delete(student.id);
      }
      return next;
    });
  }

  /** فقط ۱۰ رکورد بعدی خوانده و به فهرست اضافه می‌شود (رکوردهای قبلی دوباره دریافت نمی‌شوند) */
  function loadMore() {
    if (nextOffset === null || loadingMore) return;
    setLoadError(null);
    startLoadMore(async () => {
      const chunk = await loadMoreAdminStudentsAction(nextOffset);
      if (chunk.error) {
        setLoadError(chunk.error);
        return;
      }
      setStudents((prev) => {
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
            aria-label="جست‌وجوی هنرجو"
          />
        </div>
        <CreateStudentDialog />
      </div>

      <BulkUserActions
        selected={selectedRows.map((student) => ({ id: student.id, fullName: student.fullName }))}
        role="STUDENT"
        onClear={() => setSelected(new Set())}
        extraActions={
          <BulkGroupTransfer
            students={selectedRows}
            courses={courses}
            onDone={() => setSelected(new Set())}
          />
        }
      />

      {total === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="هنوز هنرجویی ثبت نشده است"
          description="اولین هنرجوی مرکز را بسازید تا بتوانید دوره‌ها و جزوه‌ها را در اختیارش بگذارید."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UserRoundSearch}
          title="نتیجه‌ای پیدا نشد"
          description={`برای «${query}» هنرجویی یافت نشد.`}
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
                  aria-label="انتخاب همه هنرجویان این صفحه"
                />
              </TableHead>
              <TableHead className="sticky start-0 z-20 bg-surface-inset">هنرجو</TableHead>
              <TableHead>نام کاربری</TableHead>
              <TableHead className="hidden md:table-cell">کد ملی</TableHead>
              <TableHead className="hidden lg:table-cell">شماره تماس</TableHead>
              <TableHead className="w-20 px-2 text-center">دوره‌ها</TableHead>
              <TableHead className="hidden md:table-cell">تاریخ عضویت</TableHead>
              <TableHead>وضعیت</TableHead>
              <TableHead className="w-56">عملیات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((student) => {
              const avatar = avatarSrc(student.id, student.avatarKey);
              return (
                <TableRow
                  key={student.id}
                  data-state={selected.has(student.id) ? "selected" : undefined}
                  className={cn(selected.has(student.id) && "bg-accent/60")}
                >
                  <TableCell className="px-2">
                    <Checkbox
                      checked={selected.has(student.id)}
                      onCheckedChange={(value) => toggleOne(student.id, value === true)}
                      aria-label={`انتخاب ${student.fullName}`}
                    />
                  </TableCell>
                  <TableCell className="sticky start-0 z-10 bg-card">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-gradient text-sm font-bold text-white">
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
                          student.fullName.trim().charAt(0) || "؟"
                        )}
                      </span>
                      <span className="font-bold text-slate-800">{student.fullName}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <code
                      dir="ltr"
                      className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-600"
                    >
                      {student.username}
                    </code>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {student.nationalId ? (
                      <code
                        dir="ltr"
                        className="whitespace-nowrap rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700"
                      >
                        {student.nationalId}
                      </code>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {student.phone ? (
                      <a
                        href={`tel:${student.phone}`}
                        dir="ltr"
                        className="flex items-center gap-1.5 font-mono text-xs font-semibold whitespace-nowrap text-violet-700 transition-colors hover:text-violet-900"
                      >
                        <Phone className="size-3.5" />
                        {student.phone}
                      </a>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </TableCell>
                  <TableCell className="px-2 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <span
                        className={cn(
                          "min-w-6 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
                          student.courses.length > 0
                            ? "bg-accent text-accent-foreground"
                            : "bg-surface-inset text-muted-foreground"
                        )}
                        title={`${faNumber(student.courses.length)} دوره تخصیص‌یافته`}
                      >
                        {faNumber(student.courses.length)}
                      </span>
                      <AssignedCoursesDialog
                        userId={student.id}
                        fullName={student.fullName}
                        role="STUDENT"
                        trigger={
                          <Button
                            variant="ghost"
                            size="iconSm"
                            title="مشاهده دوره‌های تخصیص‌یافته"
                            aria-label={`مشاهده دوره‌های تخصیص‌یافته ${student.fullName}`}
                          >
                            <Eye />
                          </Button>
                        }
                      />
                    </div>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-slate-500 md:table-cell">
                    {formatJalaliDate(student.createdAt)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <ActiveBadge isActive={student.isActive} />
                      {student.isActive ? (
                        <DeactivateStudentDialog
                          student={student}
                          trigger={
                            <Button
                              variant="ghost"
                              size="iconSm"
                              title="غیرفعال‌سازی حساب با اطلاعیه"
                              aria-label={`غیرفعال‌سازی حساب ${student.fullName}`}
                              className="text-amber-600 hover:bg-amber-50 hover:text-amber-700"
                            >
                              <UserX />
                            </Button>
                          }
                        />
                      ) : (
                        <ConfirmActionButton
                          action={reactivateStudentAction.bind(null, student.id)}
                          title="فعال‌سازی مجدد حساب"
                          description={
                            <>
                              آیا حساب «<b>{student.fullName}</b>» فعال شود؟ اطلاعیه، مبلغ بدهی و
                              لینک پرداخت قبلی حذف می‌شوند و هنرجو می‌تواند دوباره وارد شود.
                            </>
                          }
                          confirmText="بله، فعال شود"
                          destructive={false}
                        >
                          <Button
                            variant="ghost"
                            size="iconSm"
                            title="فعال‌سازی مجدد حساب"
                            aria-label={`فعال‌سازی مجدد حساب ${student.fullName}`}
                            className="text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700"
                          >
                            <UserCheck />
                          </Button>
                        </ConfirmActionButton>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <StudentDetailsDialog
                        student={student}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="جزئیات هویتی">
                            <IdCard />
                          </Button>
                        }
                      />
                      <EditStudentDialog
                        student={student}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="ویرایش اطلاعات">
                            <Pencil />
                          </Button>
                        }
                      />
                      <StudentCoursesDialog
                        student={student}
                        courses={courses}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="تخصیص دوره">
                            <BookOpenCheck />
                          </Button>
                        }
                      />
                      <TransferGroupDialog
                        student={student}
                        courses={courses}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="انتقال گروه">
                            <ArrowLeftRight />
                          </Button>
                        }
                      />
                      <ResetPasswordDialog
                        student={student}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="تغییر رمز عبور">
                            <KeyRound />
                          </Button>
                        }
                      />
                      <ConfirmActionButton
                        action={deleteStudentAction.bind(null, student.id)}
                        title="حذف هنرجو"
                        description={
                          <>
                            آیا از حذف «<b>{student.fullName}</b>» مطمئن هستید؟ پیام‌ها و
                            ثبت‌نام‌های او نیز حذف می‌شوند و این عمل بازگشت‌پذیر نیست. برای حفظ
                            سوابق از عملیات گروهی «حذف با حفظ سوابق» استفاده کنید.
                          </>
                        }
                      >
                        <Button
                          variant="ghost"
                          size="iconSm"
                          title="حذف هنرجو"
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
            {filtered.map((student) => {
              const avatar = avatarSrc(student.id, student.avatarKey);
              return (
                <article
                  key={student.id}
                  data-state={selected.has(student.id) ? "selected" : undefined}
                  className={cn("neu-raised rounded-2xl p-3.5", selected.has(student.id) && "bg-accent/60")}
                >
                  <div className="flex items-start gap-3">
                    <Checkbox
                      checked={selected.has(student.id)}
                      onCheckedChange={(value) => toggleOne(student.id, value === true)}
                      aria-label={`انتخاب ${student.fullName}`}
                      className="mt-1"
                    />
                    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-gradient text-sm font-bold text-white">
                      {avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatar} alt="" className="size-full object-cover" width={40} height={40} />
                      ) : (
                        student.fullName.trim().charAt(0) || "؟"
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-foreground">{student.fullName}</p>
                      <p dir="ltr" className="mt-0.5 truncate text-start font-mono text-[11px] text-muted-foreground">
                        {student.username}
                      </p>
                      {student.phone ? (
                        <a
                          href={`tel:${student.phone}`}
                          dir="ltr"
                          className="mt-0.5 flex items-center gap-1 font-mono text-[11px] font-semibold text-violet-700"
                        >
                          <Phone className="size-3" />
                          {student.phone}
                        </a>
                      ) : null}
                    </div>
                    <ActiveBadge isActive={student.isActive} />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                    <AssignedCoursesDialog
                      userId={student.id}
                      fullName={student.fullName}
                      role="STUDENT"
                      trigger={
                        <Button variant="outline" size="sm" className="gap-1.5">
                          <Eye />
                          {faNumber(student.courses.length)} دوره
                        </Button>
                      }
                    />
                    <div className="ms-auto flex items-center gap-1">
                      {student.isActive ? (
                        <DeactivateStudentDialog
                          student={student}
                          trigger={
                            <Button
                              variant="outline"
                              size="sm"
                              title="غیرفعال‌سازی حساب با اطلاعیه"
                              className="gap-1 text-amber-600"
                            >
                              <UserX />
                              غیرفعال
                            </Button>
                          }
                        />
                      ) : (
                        <ConfirmActionButton
                          action={reactivateStudentAction.bind(null, student.id)}
                          title="فعال‌سازی مجدد حساب"
                          description={
                            <>
                              آیا حساب «<b>{student.fullName}</b>» فعال شود؟ اطلاعیه، مبلغ بدهی و
                              لینک پرداخت قبلی حذف می‌شوند.
                            </>
                          }
                          confirmText="بله، فعال شود"
                          destructive={false}
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            title="فعال‌سازی مجدد حساب"
                            className="gap-1 text-emerald-600"
                          >
                            <UserCheck />
                            فعال‌سازی
                          </Button>
                        </ConfirmActionButton>
                      )}
                      <StudentDetailsDialog
                        student={student}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="جزئیات هویتی" aria-label={`جزئیات هویتی ${student.fullName}`}>
                            <IdCard />
                          </Button>
                        }
                      />
                      <EditStudentDialog
                        student={student}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="ویرایش اطلاعات" aria-label={`ویرایش ${student.fullName}`}>
                            <Pencil />
                          </Button>
                        }
                      />
                      <StudentCoursesDialog
                        student={student}
                        courses={courses}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="تخصیص دوره" aria-label={`تخصیص دوره به ${student.fullName}`}>
                            <BookOpenCheck />
                          </Button>
                        }
                      />
                      <TransferGroupDialog
                        student={student}
                        courses={courses}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="انتقال گروه" aria-label={`انتقال گروه ${student.fullName}`}>
                            <ArrowLeftRight />
                          </Button>
                        }
                      />
                      <ResetPasswordDialog
                        student={student}
                        trigger={
                          <Button variant="ghost" size="iconSm" title="تغییر رمز عبور" aria-label={`تغییر رمز عبور ${student.fullName}`}>
                            <KeyRound />
                          </Button>
                        }
                      />
                      <ConfirmActionButton
                        action={deleteStudentAction.bind(null, student.id)}
                        title="حذف هنرجو"
                        description={
                          <>
                            آیا از حذف «<b>{student.fullName}</b>» مطمئن هستید؟ پیام‌ها و
                            ثبت‌نام‌های او نیز حذف می‌شوند و این عمل بازگشت‌پذیر نیست.
                          </>
                        }
                      >
                        <Button
                          variant="ghost"
                          size="iconSm"
                          title="حذف هنرجو"
                          aria-label={`حذف ${student.fullName}`}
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
          loaded={students.length}
          total={total}
          loading={loadingMore}
          onClick={loadMore}
          error={loadError}
          label="بارگذاری هنرجویان بیشتر"
        />
      ) : null}
    </div>
  );
}
