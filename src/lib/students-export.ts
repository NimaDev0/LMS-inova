/**
 * خروجی Excel فهرست هنرجویان — فقط برای ادمین
 *
 * - همه هنرجویان سیستم (role = STUDENT) بدون فیلتر، جست‌وجو و صفحه‌بندی
 * - یک کوئری Prisma با select صریح؛ دوره‌ها و گروه‌ها با relation select می‌آیند
 *   و هیچ کوئری جدا در حلقه زده نمی‌شود (بدون N+1).
 */
import { db } from "@/lib/db";
import { buildXlsx, type ExcelSheet, type SheetRow } from "@/lib/excel";
import { formatJalaliDate } from "@/lib/utils";

/** سرصفحه‌های فارسی فایل خروجی */
export const STUDENTS_EXPORT_HEADERS = [
  "نام",
  "نام کاربری",
  "شماره تماس",
  "وضعیت حساب",
  "تاریخ ثبت‌نام",
  "دوره‌ها",
  "گروه‌ها",
] as const;

const NO_VALUE = "—";

function uniqueJoin(values: string[]): string {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    list.push(value);
  }
  return list.length > 0 ? list.join("، ") : NO_VALUE;
}

/** ردیف‌های کامل خروجی: یک ردیف سرصفحه + همه هنرجویان */
export async function loadStudentsExportRows(): Promise<SheetRow[]> {
  const students = await db.user.findMany({
    where: { role: "STUDENT" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      fullName: true,
      username: true,
      phone: true,
      isActive: true,
      createdAt: true,
      enrollments: {
        orderBy: { id: "asc" },
        select: {
          course: { select: { title: true } },
          group: { select: { code: true } },
        },
      },
    },
  });

  const rows: SheetRow[] = [
    [...STUDENTS_EXPORT_HEADERS],
    ...students.map((student) => [
      student.fullName,
      student.username,
      student.phone ?? NO_VALUE,
      student.isActive ? "فعال" : "غیرفعال",
      formatJalaliDate(student.createdAt),
      uniqueJoin(student.enrollments.map((enrollment) => enrollment.course.title)),
      uniqueJoin(
        student.enrollments
          .filter((enrollment) => Boolean(enrollment.group?.code))
          .map((enrollment) => `${enrollment.course.title} - ${enrollment.group?.code ?? ""}`)
      ),
    ]),
  ];

  return rows;
}

/** فایل واقعی XLSX با یک شیت فارسی */
export async function buildStudentsExportXlsx(): Promise<Buffer> {
  const rows = await loadStudentsExportRows();
  const sheets: ExcelSheet[] = [{ name: "هنرجویان", rows }];
  return buildXlsx(sheets);
}
