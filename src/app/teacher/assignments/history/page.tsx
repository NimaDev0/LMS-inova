import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, History, Search } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { db } from "@/lib/db";
import {
  listAssignmentHistory,
  parseAssignmentHistoryAction,
  parseAssignmentHistoryPage,
} from "@/lib/assignment-history";
import {
  ASSIGNMENT_HISTORY_ACTIONS,
  ASSIGNMENT_HISTORY_PAGE_SIZE,
} from "@/lib/assignment-history-shared";
import { AssignmentHistoryPanel } from "@/components/assignments/assignment-history-panel";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/inputs";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تاریخچه تکالیف" };

const BASE_PATH = "/teacher/assignments/history";

export default async function TeacherAssignmentHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; action?: string; courseId?: string; page?: string }>;
}) {
  const teacher = await requireTeacher();
  const params = await searchParams;

  const q = (params.q ?? "").trim();
  const action = parseAssignmentHistoryAction(params.action);
  const courseIdRaw = Number(params.courseId);

  // فقط دوره‌های تخصیص‌یافته به همین مدرس؛ حتی اگر شناسه دوره در آدرس دستکاری
  // شود، کوئری تاریخچه با همین محدوده اجرا می‌شود.
  const courses = await db.course.findMany({
    where: { teacherCourses: { some: { teacherId: teacher.id } } },
    orderBy: { title: "asc" },
    select: { id: true, title: true },
  });
  const courseId =
    Number.isInteger(courseIdRaw) && courses.some((course) => course.id === courseIdRaw)
      ? courseIdRaw
      : null;

  const history = await listAssignmentHistory({
    role: "TEACHER",
    actorId: teacher.id,
    q,
    action,
    courseId,
    page: parseAssignmentHistoryPage(params.page),
  });

  return (
    <div className="min-w-0 space-y-6">
      <header className="space-y-2">
        <Link
          href="/teacher/assignments"
          className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
        >
          <ArrowRight className="size-3.5" aria-hidden="true" />
          بازگشت به تکالیف و تمرین‌ها
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="flex min-w-0 items-center gap-2 text-xl font-extrabold text-foreground sm:text-2xl">
            <History className="size-6 shrink-0 text-primary" aria-hidden="true" />
            تاریخچه تکالیف
          </h1>
          <span className="rounded-full bg-surface-inset px-2.5 py-1 text-[10px] font-bold tabular-nums text-muted-foreground">
            {faNumber(history.total)} رکورد
          </span>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          فقط سابقهٔ تکالیف دوره‌های تخصیص‌یافته به شما. حذف رکورد، تکلیف یا پاسخ هنرجو را حذف
          نمی‌کند و روی دوره‌های دیگر اثری ندارد.
        </p>
      </header>

      <Card className="p-4">
        <form
          action={BASE_PATH}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_220px_220px_auto]"
        >
          <div className="relative min-w-0">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              name="q"
              defaultValue={q}
              placeholder="جست‌وجوی کاربر یا جزئیات…"
              className="min-h-10 ps-9"
            />
          </div>
          <NativeSelect name="action" defaultValue={action ?? ""} className="min-h-10">
            <option value="">همه عملیات‌ها</option>
            {Object.entries(ASSIGNMENT_HISTORY_ACTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            name="courseId"
            defaultValue={courseId ? String(courseId) : ""}
            className="min-h-10"
          >
            <option value="">همه دوره‌های من</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </NativeSelect>
          <div className="flex items-center gap-2">
            <Button type="submit" variant="outline" className="min-h-10 flex-1">
              <Search />
              اعمال فیلتر
            </Button>
            <Button asChild variant="ghost" size="sm" className="min-h-10">
              <Link href={BASE_PATH}>حذف فیلتر</Link>
            </Button>
          </div>
        </form>
      </Card>

      <AssignmentHistoryPanel
        items={history.items.map((item) => ({
          id: item.id,
          actionLabel: item.actionLabel,
          actorName: item.actorName,
          details: item.details,
          assignmentId: item.assignmentId,
          createdAtLabel: formatJalaliDateTime(item.createdAt),
        }))}
        page={history.page}
        totalPages={history.totalPages}
        total={history.total}
        pageSize={ASSIGNMENT_HISTORY_PAGE_SIZE}
        basePath={BASE_PATH}
        filters={{ q, action: action ?? "", courseId: courseId ? String(courseId) : "" }}
      />
    </div>
  );
}
