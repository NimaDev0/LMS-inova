"use server";

/**
 * آپدیت ۱۹ — Server Action «بارگذاری بیشتر» فهرست هنرجویان و مدرس‌ها
 *
 * دسترسی همان دسترسی صفحه است (فقط ادمین فعال) و سمت سرور بررسی می‌شود؛
 * کلاینت فقط یک شماره شروع می‌فرستد و هیچ‌گاه کل فهرست را دریافت نمی‌کند.
 */
import { requireAdminApi } from "@/lib/guards";
import {
  loadAdminStudentsPage,
  loadAdminTeachersPage,
  normalizePeopleOffset,
} from "@/lib/admin-people";
import type { AdminPeopleChunk, AdminStudentRow, AdminTeacherRow } from "@/lib/admin-people-types";

const DENIED: AdminPeopleChunk<never> = {
  rows: [],
  total: 0,
  nextOffset: null,
  error: "دسترسی غیرمجاز است.",
};

function invalid(): AdminPeopleChunk<never> {
  return { rows: [], total: 0, nextOffset: null, error: "درخواست نامعتبر است." };
}

function isValidOffset(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export async function loadMoreAdminStudentsAction(
  offset: number
): Promise<AdminPeopleChunk<AdminStudentRow>> {
  const admin = await requireAdminApi();
  if (!admin) return DENIED;
  if (!isValidOffset(offset)) return invalid();

  return loadAdminStudentsPage({ offset: normalizePeopleOffset(offset) });
}

export async function loadMoreAdminTeachersAction(
  offset: number
): Promise<AdminPeopleChunk<AdminTeacherRow>> {
  const admin = await requireAdminApi();
  if (!admin) return DENIED;
  if (!isValidOffset(offset)) return invalid();

  return loadAdminTeachersPage({ offset: normalizePeopleOffset(offset) });
}
