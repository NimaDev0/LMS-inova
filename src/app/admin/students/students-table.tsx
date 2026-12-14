"use client";

import * as React from "react";
import {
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
  ListChecks,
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
import { Checkbox } from "@/components/ui/inputs";
import { EmptyState } from "@/components/shared/empty-state";
import { ActiveBadge } from "@/components/shared/status-badges";
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import { AssignedCoursesDialog } from "@/components/admin/assigned-courses-dialog";
import { BulkUserActions } from "@/components/admin/bulk-user-actions";
import { BulkGroupTransfer } from "@/components/admin/bulk-group-transfer";
import { DeactivateStudentDialog } from "@/components/admin/deactivate-student-dialog";
import {
  deleteStudentAction,
  reactivateStudentAction,
} from "@/actions/students";
import { avatarSrc } from "@/lib/avatar-url";
import { formatJalaliDate, cn, faNumber } from "@/lib/utils";
import {
  EditStudentDialog,
  ResetPasswordDialog,
  StudentDetailsDialog,
  StudentCoursesDialog,
  TransferGroupDialog,
  type StudentRow,
  type CourseOption,
} from "./student-dialogs";

/**
 * آپدیت ۲۹ — جدول هنرجویان با فیلتر سمت سرور
 *
 * فقط ۱۰ ردیف همین صفحه از سرور می‌آید؛ جست‌وجو و فیلتر دوره/گروه در دیتابیس
 * انجام می‌شود. انتخاب‌ها مخصوص همین صفحه‌اند و با تغییر فیلتر یا صفحه پاک
 * می‌شوند تا انتقال گروهی ناخواسته رخ ندهد.
 */
export function StudentsTable({
  students,
  courses,
  filterKey,
  hasFilters,
  defaultCourseId,
}: {
  students: StudentRow[];
  courses: CourseOption[];
  filterKey: string;
  hasFilters: boolean;
  defaultCourseId: number | null;
}) {
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  // نگه‌داشتن ردیف انتخاب‌شده تا وقتی کاربر پنجره انتقال را می‌بندد؛ پس از انتقال،
  // هنرجو از نتیجه فیلتر فعلی خارج می‌شود و ردیفش از فهرست تازه حذف می‌گردد.
  const pickedRef = React.useRef(new Map<number, StudentRow>());

  // تغییر فیلتر یا صفحه → انتخاب‌های صفحه قبلی پاک می‌شود
  React.useEffect(() => {
    pickedRef.current.clear();
    setSelected(new Set());
  }, [filterKey]);

  const allSelected =
    students.length > 0 && students.every((student) => selected.has(student.id));
  const selectedRows = React.useMemo(
    () =>
      [...selected]
        .map((id) => students.find((row) => row.id === id) ?? pickedRef.current.get(id))
        .filter((row): row is StudentRow => Boolean(row)),
    [selected, students]
  );

  function toggleOne(id: number, checked: boolean) {
    const row = students.find((student) => student.id === id);
    if (checked && row) pickedRef.current.set(id, row);
    else pickedRef.current.delete(id);
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    for (const student of students) {
      if (checked) pickedRef.current.set(student.id, student);
      else pickedRef.current.delete(student.id);
    }
    setSelected((prev) => {
      const next = new Set(prev);
      for (const student of students) {
        if (checked) next.add(student.id);
        else next.delete(student.id);
      }
      return next;
    });
  }

  function clearSelection() {
    pickedRef.current.clear();
    setSelected(new Set());
  }

  return (
    <div className="space-y-4">
      <BulkUserActions
        selected={selectedRows.map((student) => ({ id: student.id, fullName: student.fullName }))}
        role="STUDENT"
        onClear={clearSelection}
        extraActions={
          <BulkGroupTransfer
            students={selectedRows}
            courses={courses}
            defaultCourseId={defaultCourseId}
            onDone={clearSelection}
          />
        }
      />

      {selected.size > 0 ? (
        <p className="text-[11px] font-semibold leading-relaxed text-muted-foreground">
          انتخاب‌ها فقط شامل هنرجویان همین صفحه و فیلتر فعلی است؛ با تغییر دوره، گروه،
          جست‌وجو یا صفحه، انتخاب‌ها پاک می‌شوند.
        </p>
      ) : null}

      {students.length === 0 ? (
        hasFilters ? (
          <EmptyState
            icon={UserRoundSearch}
            title="هنرجویی با این فیلترها یافت نشد"
            description="دوره یا گروه دیگری را انتخاب کنید یا با دکمه «پاک کردن»، فیلترها را بردارید."
          />
        ) : (
          <EmptyState
            icon={GraduationCap}
            title="هنوز هنرجویی ثبت نشده است"
            description="اولین هنرجوی مرکز را بسازید تا بتوانید دوره‌ها و جزوه‌ها را در اختیارش بگذارید."
          />
        )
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
                  aria-label="انتخاب همه نتایج این صفحه"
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
            {students.map((student) => {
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
            <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-inset px-3 py-2">
              <label className="flex items-center gap-2 text-[11px] font-bold text-foreground">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(value) => toggleAll(value === true)}
                  aria-label="انتخاب همه نتایج این صفحه"
                />
                <ListChecks className="size-3.5 text-primary" aria-hidden="true" />
                انتخاب همه نتایج این صفحه ({faNumber(students.length)})
              </label>
              {selected.size > 0 ? (
                <button
                  type="button"
                  onClick={clearSelection}
                  className="text-[11px] font-bold text-violet-700"
                >
                  پاک کردن
                </button>
              ) : null}
            </div>

            {students.map((student) => {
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
    </div>
  );
}
