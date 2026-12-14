import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, QrCode } from "lucide-react";
import { requireStudent } from "@/lib/guards";
import { db } from "@/lib/db";
import { AttendanceScanClient } from "@/components/attendance/scan-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ثبت حضور با QR" };

export default async function StudentAttendanceScanPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const student = await requireStudent();
  const params = await searchParams;
  const initialCode =
    typeof params.code === "string" && params.code.trim() ? params.code.trim() : null;

  const activeSessions = await db.attendanceSession.findMany({
    where: {
      status: "ACTIVE",
      expiresAt: { gt: new Date() },
      // فقط جلسه گروه خود هنرجو
      AND: [
        {
          OR: [
            { groupId: null },
            { group: { enrollments: { some: { studentId: student.id } } } },
          ],
        },
        { course: { enrollments: { some: { studentId: student.id } } } },
      ],
    },
    orderBy: { startedAt: "desc" },
    take: 5,
    select: {
      startedAt: true,
      session: { select: { title: true, sortOrder: true } },
      course: { select: { title: true } },
    },
  });

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <Link
          href="/dashboard/attendance"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-violet-700"
        >
          <ArrowRight className="size-3.5" />
          بازگشت به حضور و غیاب
        </Link>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <QrCode className="size-6 text-violet-500" />
          ثبت حضور با QR
        </h1>
        <p className="text-sm text-slate-500">
          دوربین گوشی را فعال کنید و QR جلسه را اسکن نمایید. ثبت نهایی با حساب خودتان و در سرور
          اعتبارسنجی می‌شود.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">اسکنر QR</CardTitle>
        </CardHeader>
        <CardContent>
          <AttendanceScanClient initialCode={initialCode} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">جلسات فعال دوره‌های شما</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {activeSessions.length === 0 ? (
            <p className="text-xs text-slate-400">
              در این لحظه جلسه فعالی در دوره‌های شما وجود ندارد.
            </p>
          ) : (
            activeSessions.map((row) => (
              <div
                key={`${row.course.title}-${row.session.sortOrder}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50/60 px-3 py-2 text-xs"
              >
                <span className="font-bold text-emerald-800">
                  جلسه {row.session.sortOrder + 1} — {row.session.title}
                </span>
                <span className="text-emerald-700">{row.course.title}</span>
                {row.startedAt ? (
                  <span className="text-[11px] text-emerald-700">
                    شروع: {formatJalaliDateTime(row.startedAt)}
                  </span>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <p className="rounded-xl border border-border bg-card px-4 py-3 text-[11px] leading-relaxed text-slate-500">
        نکته امنیتی: اسکن QR فقط اعتبار کد جلسه و عضویت شما در دوره را بررسی می‌کند و تأیید
        حضور فیزیکی در کلاس محسوب نمی‌شود. برای استفاده از دوربین، مرورگر باید به صفحه امن
        (https یا localhost) دسترسی داشته باشد.
      </p>
    </div>
  );
}
