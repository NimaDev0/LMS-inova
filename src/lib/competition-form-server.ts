/**
 * کمکی‌های سمت سرور برای فرم مسابقات (ایجاد/ویرایش) و آپلود ایمن فایل‌ها
 * فقط در Route Handlerها استفاده می‌شود.
 */
import { getStorage, buildCompetitionFileKey } from "@/lib/storage";
import { validateUpload, sniffMatchesExtension } from "@/lib/files";
import { parseCompetitionDateTime } from "@/lib/competition-time";
import {
  ALLOWED_COVER_EXTENSIONS,
  ALLOWED_MATERIAL_EXTENSIONS,
  competitionFormSchema,
  firstZodError,
  EXTENSION_LABELS,
  MAX_COMPETITION_GUIDE_FILES,
  MAX_COMPETITION_PROBLEM_FILES,
} from "@/lib/validation";

export const COMPETITION_COVER_MAX_BYTES = 5 * 1024 * 1024;

function flag(form: FormData, key: string): boolean {
  const value = form.get(key);
  return value === "on" || value === "true" || value === "1";
}

export interface CompetitionFormData {
  title: string;
  description: string;
  rules: string;
  audienceType: "COURSE" | "SELECTED" | "GLOBAL";
  courseId: number | null;
  groupId: number | null;
  startsAt: Date;
  endsAt: Date;
  maxFileSizeMb: number;
  allowedExtensions: string[];
  maxScore: number;
  gamificationEnabled: boolean;
  resultsAt: Date | null;
  isActive: boolean;
  studentIds: number[];
}

export function parseCompetitionForm(
  form: FormData
): { ok: true; data: CompetitionFormData } | { ok: false; error: string } {
  const startsAt = parseCompetitionDateTime(String(form.get("startsAt") ?? ""));
  const endsAt = parseCompetitionDateTime(String(form.get("endsAt") ?? ""));
  const resultsRaw = String(form.get("resultsAt") ?? "").trim();
  const resultsAt = resultsRaw ? parseCompetitionDateTime(resultsRaw) : null;
  const courseRaw = String(form.get("courseId") ?? "").trim();
  const courseId = courseRaw ? Number(courseRaw) : null;
  const groupRaw = String(form.get("groupId") ?? "").trim();
  const groupId = groupRaw ? Number(groupRaw) : null;

  const parsed = competitionFormSchema.safeParse({
    title: String(form.get("title") ?? "").trim(),
    description: String(form.get("description") ?? "").trim(),
    rules: String(form.get("rules") ?? "").trim(),
    audienceType: String(form.get("audienceType") ?? ""),
    courseId: courseId && Number.isInteger(courseId) && courseId > 0 ? courseId : null,
    startsAt: startsAt ?? new Date(Number.NaN),
    endsAt: endsAt ?? new Date(Number.NaN),
    maxFileSizeMb: Number(form.get("maxFileSizeMb")),
    allowedExtensions: form
      .getAll("allowedExtensions")
      .map((v) => String(v).trim().toLowerCase())
      .filter((v) => v.length > 0),
    maxScore: Number(form.get("maxScore")),
    gamificationEnabled: flag(form, "gamificationEnabled"),
    resultsAt,
    isActive: flag(form, "isActive"),
    studentIds: form
      .getAll("studentIds")
      .map((v) => Number(v))
      .filter((n) => Number.isInteger(n) && n > 0),
  });

  if (!parsed.success) return { ok: false, error: firstZodError(parsed.error) };
  const data = parsed.data;

  return {
    ok: true,
    data: {
      title: data.title,
      description: data.description ?? "",
      rules: data.rules ?? "",
      audienceType: data.audienceType,
      courseId: data.audienceType === "COURSE" ? data.courseId ?? null : null,
      // گروه فقط همراه با مخاطب دوره‌ای معنا دارد
      groupId:
        data.audienceType === "COURSE" && groupId && Number.isInteger(groupId) && groupId > 0
          ? groupId
          : null,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
      maxFileSizeMb: data.maxFileSizeMb,
      allowedExtensions: Array.from(new Set(data.allowedExtensions)),
      maxScore: data.maxScore,
      gamificationEnabled: data.gamificationEnabled,
      resultsAt: data.resultsAt ?? null,
      isActive: data.isActive,
      studentIds: Array.from(new Set(data.studentIds)),
    },
  };
}

export interface PreparedCompetitionFile {
  kind: string;
  ext: string;
  mimeType: string;
  originalName: string;
  data: Buffer;
}

/**
 * اعتبارسنجی فایل‌های فرم مسابقه:
 * کاور (تصویر)، صورت‌مسئله و فایل‌های راهنما.
 * بررسی پسوند مجاز + MIME مرجع + امضای باینری؛ نام اصلی هرگز مبنای مسیر نیست.
 */
export async function prepareCompetitionFiles(
  form: FormData
): Promise<{ ok: true; files: PreparedCompetitionFile[] } | { ok: false; error: string }> {
  const prepared: PreparedCompetitionFile[] = [];

  const cover = form.get("cover");
  if (cover instanceof File && cover.size > 0) {
    const check = validateUpload(cover, ALLOWED_COVER_EXTENSIONS);
    if (!check.ok) return { ok: false, error: check.error };
    if (cover.size > COMPETITION_COVER_MAX_BYTES) {
      return { ok: false, error: "حجم تصویر کاور حداکثر ۵ مگابایت است." };
    }
    const buffer = Buffer.from(await cover.arrayBuffer());
    if (!sniffMatchesExtension(buffer, check.file.ext)) {
      return { ok: false, error: "محتوای تصویر کاور با فرمت اعلام‌شده هم‌خوانی ندارد." };
    }
    prepared.push({
      kind: "COVER",
      ext: check.file.ext,
      mimeType: check.file.mimeType,
      originalName: check.file.originalName,
      data: buffer,
    });
  }

  const problemFiles = form
    .getAll("problemFiles")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (problemFiles.length > MAX_COMPETITION_PROBLEM_FILES) {
    return {
      ok: false,
      error: `حداکثر ${MAX_COMPETITION_PROBLEM_FILES} فایل صورت‌مسئله مجاز است.`,
    };
  }

  const guideFiles = form
    .getAll("guideFiles")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (guideFiles.length > MAX_COMPETITION_GUIDE_FILES) {
    return {
      ok: false,
      error: `حداکثر ${MAX_COMPETITION_GUIDE_FILES} فایل راهنما مجاز است.`,
    };
  }

  for (const [files, kind] of [
    [problemFiles, "PROBLEM"],
    [guideFiles, "GUIDE"],
  ] as const) {
    for (const file of files) {
      const check = validateUpload(file, ALLOWED_MATERIAL_EXTENSIONS);
      if (!check.ok) return { ok: false, error: check.error };
      const buffer = Buffer.from(await file.arrayBuffer());
      if (!sniffMatchesExtension(buffer, check.file.ext)) {
        return {
          ok: false,
          error: `محتوای فایل «${check.file.originalName}» با فرمت اعلام‌شده (${
            EXTENSION_LABELS[check.file.ext] ?? check.file.ext
          }) هم‌خوانی ندارد.`,
        };
      }
      prepared.push({
        kind,
        ext: check.file.ext,
        mimeType: check.file.mimeType,
        originalName: check.file.originalName,
        data: buffer,
      });
    }
  }

  return { ok: true, files: prepared };
}

/** ذخیره فایل‌های آماده‌شده و بازگرداندن رکوردهای قابل ثبت در دیتابیس */
export async function storeCompetitionFiles(
  competitionId: number,
  files: PreparedCompetitionFile[],
  uploadedById: number
): Promise<{
  rows: Array<{
    competitionId: number;
    kind: string;
    originalName: string;
    storedName: string;
    filePath: string;
    mimeType: string;
    fileSize: number;
    sortOrder: number;
    uploadedById: number;
  }>;
  keys: string[];
  coverKey: string | null;
}> {
  const storage = getStorage();
  const rows: Array<{
    competitionId: number;
    kind: string;
    originalName: string;
    storedName: string;
    filePath: string;
    mimeType: string;
    fileSize: number;
    sortOrder: number;
    uploadedById: number;
  }> = [];
  const keys: string[] = [];
  let coverKey: string | null = null;

  let counter = 0;
  for (const file of files) {
    const key = buildCompetitionFileKey(competitionId, file.kind, file.ext);
    await storage.put(key, file.data);
    keys.push(key);
    if (file.kind === "COVER") coverKey = key;
    rows.push({
      competitionId,
      kind: file.kind,
      originalName: file.originalName,
      storedName: key.split("/").pop() ?? key,
      filePath: key,
      mimeType: file.mimeType,
      fileSize: file.data.length,
      sortOrder: counter,
      uploadedById,
    });
    counter += 1;
  }

  return { rows, keys, coverKey };
}
