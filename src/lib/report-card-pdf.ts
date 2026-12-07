/**
 * آپدیت ۱۶ — ساخت HTML چاپی کارنامه (A4، RTL، فونت وزیرمتن Embed‌شده)
 *
 * صفحه‌بندی به‌صورت سرورمحور و دستی انجام می‌شود تا سربرگ، پانویس و شماره صفحه در
 * همه صفحات یکسان باشد و جدول‌ها در جای نامناسب شکسته نشوند. ارتفاع هر بلوک با یک
 * تخمین محافظه‌کارانه (بر اساس عرض واقعی ستون و اندازه فونت) محاسبه می‌شود و برای
 * جبران خطای تخمین، از ارتفاع کامل صفحه استفاده نمی‌شود.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { faDigits, formatTehranJalaliDateTime } from "@/lib/jalali";
import type { ReportCard, ReportCardCourse, ReportCardGrade } from "@/lib/report-card";

// ---------- هندسه صفحه ----------

const PAGE_W = 210;
const PAGE_H = 297;
const PAD_X = 12;
const CONTENT_W = PAGE_W - PAD_X * 2; // 186mm
// ارتفاع محتوای هر صفحه — کمتر از فضای واقعی تا خطای تخمین ارتفاع هیچ‌گاه
// باعث هم‌پوشانی با سربرگ/پانویس نشود (با اندازه‌گیری واقعی در مرورگر کالیبره شده)
const BUDGET = 212;

const BASE_PT = 9.5;

// ---------- تخمین ارتفاع ----------

const esc = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const lineHeightMm = (pt: number): number => pt * 0.3528 * 1.75;

const charsPerLine = (widthMm: number, pt: number): number =>
  Math.max(6, Math.floor(widthMm / (pt * 0.185)));

/** تخمین تعداد خطوط متن فارسی در یک ستون با عرض مشخص */
function linesOf(text: string, widthMm: number, pt: number): number {
  const raw = String(text ?? "").trim();
  if (!raw) return 1;
  const width = charsPerLine(widthMm, pt);
  let lines = 1;
  let current = 0;
  for (const word of raw.split(/\s+/)) {
    const len = word.length + 1;
    if (current > 0 && current + len > width) {
      lines += 1;
      current = len;
    } else {
      current += len;
    }
  }
  return lines;
}

const source = (text: string, widthMm: number, pt: number): number =>
  linesOf(text, widthMm, pt) * lineHeightMm(pt);

// ---------- اعداد و تاریخ ----------

const num = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;
  return faDigits(Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1));
};

const percentLabel = (percent: number | null): string =>
  percent === null ? "بدون ارزیابی" : `${num(percent)}٪`;

const dateLabel = (value: Date | null): string =>
  value ? formatTehranJalaliDateTime(value) : "—";

// ---------- ساختار صفحه‌بندی ----------

interface TableColumn {
  label: string;
  width: number;
}

interface TableRow {
  html: string;
  height: number;
}

class PdfDocument {
  private pages: string[][] = [[]];
  private used = 0;
  private tableOpen = false;

  private last(): string[] {
    return this.pages[this.pages.length - 1]!;
  }

  closeTable(): void {
    if (this.tableOpen) {
      this.last().push("</table>");
      this.tableOpen = false;
    }
  }

  newPage(): void {
    this.closeTable();
    if (this.last().length === 0) return;
    this.pages.push([]);
    this.used = 0;
  }

  add(html: string, height: number): void {
    this.closeTable();
    if (this.used + height > BUDGET && this.used > 0) this.newPage();
    this.last().push(html);
    this.used += height;
  }

  addTable(columns: TableColumn[], rows: TableRow[]): void {
    const headerHeight = 8;
    if (rows.length === 0) return;
    for (const row of rows) {
      const needed = row.height + (this.tableOpen ? 0 : headerHeight);
      if (this.used + needed > BUDGET) {
        this.newPage();
      }
      if (!this.tableOpen) {
        const header = columns
          .map((column) => `<th style="width:${column.width}mm">${esc(column.label)}</th>`)
          .join("");
        this.last().push(
          `<table class="grid"><colgroup>${columns
            .map((column) => `<col style="width:${column.width}mm" />`)
            .join("")}</colgroup><thead><tr>${header}</tr></thead><tbody>`
        );
        this.used += headerHeight;
        this.tableOpen = true;
      }
      this.last().push(row.html);
      this.used += row.height;
    }
    this.closeTable();
  }

  get pageCount(): number {
    const filled = this.pages.filter((page) => page.length > 0);
    return Math.max(filled.length, 1);
  }

  render(options: { header: (page: number) => string; footer: (page: number) => string }): string {
    this.closeTable();
    const pages = this.pages.filter((page) => page.length > 0);
    if (pages.length === 0) pages.push([]);
    const total = pages.length;
    return pages
      .map(
        (blocks, index) => `<section class="page">
  <div class="page-head">${options.header(index + 1)}</div>
  <div class="page-body">${blocks.join("\n")}</div>
  <div class="page-foot">${options.footer(index + 1)}<span class="page-no">صفحه ${faDigits(
          index + 1
        )} از ${faDigits(total)}</span></div>
</section>`
      )
      .join("\n");
  }
}

// ---------- قطعه‌های محتوا ----------

function tableRow(cells: { text: string; width: number; className?: string }[], pt = 8): TableRow {
  const height =
    Math.max(...cells.map((cell) => source(cell.text, cell.width - 3, pt))) + 3.4;
  const html = `<tr>${cells
    .map(
      (cell) =>
        `<td class="${cell.className ?? ""}" style="width:${cell.width}mm">${esc(cell.text)}</td>`
    )
    .join("")}</tr>`;
  return { html, height: Math.max(height, 8.5) };
}

const GRADE_STATUS_LABEL = (grade: ReportCardGrade): string => {
  if (grade.score !== null) return "ارزیابی‌شده";
  if (grade.excluded) return "خارج از محاسبات";
  if (grade.submissionStatus === "NEEDS_REVISION") return "نیازمند اصلاح";
  if (grade.submissionStatus) return "در انتظار ارزیابی";
  return "ارسال نشده";
};

const STATUS_LABEL: Record<ReportCard["summary"]["status"], string> = {
  INCOMPLETE: "در حال تکمیل",
  EVALUATED: "دارای ارزیابی",
  COMPLETE: "اطلاعات کامل موجود",
};

function attendanceLine(course: ReportCardCourse): string {
  const a = course.attendance;
  return `حاضر ${num(a.PRESENT)} · غایب ${num(a.ABSENT)} · تأخیر ${num(a.LATE)} · موجه ${num(
    a.EXCUSED
  )} · ثبت‌نشده ${num(a.UNRECORDED)} · جلسه برگزارشده ${num(a.heldSessions)}`;
}

// ---------- فونت ----------

let fontUriCache: string | null = null;

async function loadFont(): Promise<string> {
  if (fontUriCache !== null) return fontUriCache;
  try {
    const fontPath = path.join(process.cwd(), "src", "app", "fonts", "Vazirmatn-Variable.woff2");
    const buffer = await fs.readFile(fontPath);
    fontUriCache = `data:font/woff2;base64,${buffer.toString("base64")}`;
  } catch {
    fontUriCache = "";
  }
  return fontUriCache;
}

// ---------- ساخت سند ----------

export interface BuildReportCardHtmlOptions {
  /** برای عنوان PDF دوره‌ای */
  courseTitle?: string | null;
  generatedAt?: Date;
}

export async function buildReportCardHtml(
  report: ReportCard,
  options: BuildReportCardHtmlOptions = {}
): Promise<string> {
  const font = await loadFont();
  const generatedAt = options.generatedAt ?? new Date();
  const isCourseOnly = Boolean(options.courseTitle);
  const doc = new PdfDocument();

  // ---------- صفحه اول: هویت و خلاصه ----------
  doc.add(
    `<div class="brand">
      <div class="brand-mark">INOVA</div>
      <div class="brand-text">
        <span class="brand-title">مرکز هوش مصنوعی اینوا</span>
        <span class="brand-sub">سامانه آموزشی — کارنامه هنرجو</span>
      </div>
    </div>`,
    15
  );

  doc.add(
    `<h1 class="doc-title">${isCourseOnly ? "کارنامه دوره" : "کارنامه آموزشی هنرجو"}</h1>
     <p class="doc-sub">${
       isCourseOnly
         ? `دوره ${esc(options.courseTitle ?? "")}`
         : "خلاصه وضعیت آموزشی در تمام دوره‌های مرتبط"
     }</p>`,
    16
  );

  const kvRows: TableRow[] = [
    ["نام هنرجو", report.student.fullName, "شناسه کاربری", report.student.username],
    [
      "تعداد دوره",
      num(report.summary.courseCount),
      "وضعیت کارنامه",
      STATUS_LABEL[report.summary.status],
    ],
    [
      "تاریخ صدور",
      formatTehranJalaliDateTime(generatedAt),
      "درصد کلی",
      report.summary.percent === null
        ? "بدون ارزیابی"
        : `${percentLabel(report.summary.percent)} (${num(
            report.summary.scoreTotal
          )} از ${num(report.summary.scoreMaxTotal)})`,
    ],
  ].map(([l1, v1, l2, v2]) =>
    tableRow(
      [
        { text: l1!, width: 36, className: "label" },
        { text: v1!, width: 57, className: "strong" },
        { text: l2!, width: 36, className: "label" },
        { text: v2!, width: 57, className: "strong" },
      ],
      8.5
    )
  );
  doc.add(
    `<table class="grid"><colgroup><col style="width:36mm" /><col style="width:57mm" /><col style="width:36mm" /><col style="width:57mm" /></colgroup><tbody>${kvRows
      .map((row) => row.html)
      .join("")}</tbody></table>`,
    kvRows.reduce((sum, row) => sum + row.height, 0) + 2
  );

  doc.add(`<h2 class="section-title">خلاصه عملکرد آموزشی</h2>`, 9);
  doc.addTable(
    [
      { label: "شاخص", width: 93 },
      { label: "مقدار", width: 93 },
    ],
    [
      ["دوره‌های مرتبط", num(report.summary.courseCount)],
      ["تکالیف منتشرشده برای این هنرجو", num(report.summary.assignmentCount)],
      ["ارزیابی معتبر ثبت‌شده", num(report.summary.evaluatedCount)],
      ["تکلیف در انتظار ارزیابی", num(report.summary.pendingCount)],
      ["تکلیف ارسال‌نشده", num(report.summary.notSubmittedCount)],
      ["بازخورد ثبت‌شده", num(report.summary.feedbackCount)],
      [
        "مجموع نمره معتبر",
        report.summary.percent === null
          ? "بدون ارزیابی"
          : `${num(report.summary.scoreTotal)} از ${num(report.summary.scoreMaxTotal)} (${percentLabel(
              report.summary.percent
            )})`,
      ],
    ].map(([label, value]) =>
      tableRow(
        [
          { text: label!, width: 93 },
          { text: value!, width: 93 },
        ],
        8.5
      )
    )
  );

  doc.add(`<h2 class="section-title">حضور و غیاب</h2>`, 9);
  doc.add(
    `<p class="line">${esc(
      `حاضر ${num(report.summary.attendance.PRESENT)} · غایب ${num(
        report.summary.attendance.ABSENT
      )} · تأخیر ${num(report.summary.attendance.LATE)} · غیبت موجه ${num(
        report.summary.attendance.EXCUSED
      )} · ثبت‌نشده ${num(report.summary.attendance.UNRECORDED)}`
    )}</p>
     <p class="line muted">جلسه‌های برگزارشده: ${num(
       report.summary.attendance.heldSessions
     )} — وضعیت «ثبت‌نشده» غیبت محسوب نمی‌شود و هیچ درصد یا امتیازی از حضور محاسبه نمی‌گردد.</p>`,
    17
  );

  if (report.achievements.badges.length > 0 || report.achievements.rankTitle) {
    const badgeText = report.achievements.badges.map((badge) => badge.title).join("، ");
    doc.add(`<h2 class="section-title">دستاوردها (جدا از نمرات درسی)</h2>`, 9);
    doc.add(
      `<p class="line">${
        report.achievements.rankTitle
          ? `مقام گیمیفیکیشن: ${esc(report.achievements.rankTitle)} · `
          : ""
      }امتیاز گیمیفیکیشن: ${num(report.achievements.gamificationScore)}</p>
       ${
         badgeText
           ? `<p class="line muted">نشان‌ها: ${esc(badgeText)}</p>`
           : ""
       }
       <p class="line tiny">این ارقام تنها برای نمایش دستاوردها هستند و در محاسبه نمرات و درصد کارنامه هیچ اثری ندارند.</p>`,
      9 + source(badgeText, CONTENT_W, 8.5) + 9
    );
  }

  doc.add(
    `<p class="line tiny">روش محاسبه: مجموع نمرات ارزیابی‌های معتبر تقسیم بر مجموع سقف نمره همان تکالیف. هر تکلیف با سقف نمره واقعی خودش سنجیده می‌شود؛ تکالیف ارسال‌نشده یا ارزیابی‌نشده صفر محسوب نمی‌شوند و در مخرج قرار نمی‌گیرند.</p>`,
    12
  );

  // ---------- بخش هر دوره ----------
  for (const course of report.courses) {
    doc.add(
      `<h2 class="course-title">${esc(course.title)}
        <span class="status-chip">${esc(STATUS_LABEL[course.status])}</span>
        ${course.isActive ? "" : '<span class="status-chip muted">دوره غیرفعال</span>'}
      </h2>
      <p class="line muted">${
        course.teacherNames.length > 0
          ? `مدرس: ${esc(course.teacherNames.join("، "))} · `
          : ""
      }تکالیف: ${num(course.assignmentCount)} · ارزیابی معتبر: ${num(
        course.evaluatedCount
      )} · بازخورد: ${num(course.feedbackCount)}</p>
      <p class="line">درصد کارنامه دوره: <b>${percentLabel(course.percent)}</b>${
        course.percent === null
          ? ""
          : ` — ${num(course.scoreTotal)} از ${num(course.scoreMaxTotal)} نمره`
      }</p>`,
    26
  );

  const grades = course.grades ?? [];
  if (grades.length > 0) {
    doc.addTable(
      [
        { label: "تکلیف", width: 54 },
        { label: "تاریخ ارزیابی", width: 33 },
        { label: "نمره", width: 14 },
        { label: "سقف", width: 14 },
        { label: "درصد", width: 15 },
        { label: "وضعیت", width: 26 },
        { label: "بازخورد", width: 30 },
      ],
      grades.map((grade) =>
        tableRow([
          { text: grade.title, width: 54, className: "strong" },
          { text: grade.evaluatedAt ? dateLabel(grade.evaluatedAt) : "—", width: 33 },
          { text: grade.score === null ? "—" : num(grade.score), width: 14, className: "num" },
          { text: num(grade.maxScore), width: 14, className: "num" },
          {
            text:
              grade.score === null || grade.maxScore <= 0
                ? "—"
                : `${num(Math.round((grade.score / grade.maxScore) * 1000) / 10)}٪`,
            width: 15,
            className: "num",
          },
          { text: GRADE_STATUS_LABEL(grade), width: 26 },
          {
            text: grade.feedback.trim()
              ? grade.feedback.length > 55
                ? `${grade.feedback.slice(0, 55)}…`
                : grade.feedback
              : "—",
            width: 30,
          },
        ])
      )
    );
  } else {
    doc.add(`<p class="line muted">تکلیفی برای این دوره ثبت نشده است.</p>`, 8);
  }

  const feedbackRows = grades.filter((grade) => grade.feedback.trim().length > 0);
  if (feedbackRows.length > 0) {
    doc.add(`<h3 class="sub-title">بازخوردهای مدرس</h3>`, 8);
    for (const grade of feedbackRows) {
      const text = grade.feedback.trim();
      const textHeight = Math.min(source(text, CONTENT_W - 8, 8.5), 60);
      const height = 12 + textHeight;
      doc.add(
        `<div class="feedback">
          <div class="feedback-head"><b>${esc(grade.title)}</b>
            <span>${grade.score === null ? "" : `${num(grade.score)} از ${num(grade.maxScore)} · `}${esc(
              grade.evaluatedAt ? dateLabel(grade.evaluatedAt) : ""
            )}</span>
          </div>
          <p class="feedback-text">${esc(text.length > 900 ? `${text.slice(0, 900)}…` : text)}</p>
        </div>`,
        height
      );
    }
  }

  doc.add(
    `<p class="line muted">حضور و غیاب دوره: ${esc(attendanceLine(course))}</p>`,
    8
  );
}

  doc.add(
    `<p class="line tiny">این کارنامه از داده‌های ثبت‌شده در سامانه آموزشی اینوا تولید شده است. اطلاعات هر هنرجو فقط برای همان هنرجو و مدیر سامانه قابل مشاهده است.</p>`,
    8
  );

  const headTitle = isCourseOnly ? "کارنامه دوره" : "کارنامه آموزشی";
  const body = doc.render({
    header: () =>
      `<span class="head-brand">INOVA</span><span class="head-title">${esc(
        headTitle
      )}</span><span class="head-name">${esc(report.student.fullName)}</span>`,
    footer: () =>
      `<span class="foot-text">کارنامه آموزشی · مرکز هوش مصنوعی اینوا · ${esc(
        formatTehranJalaliDateTime(generatedAt)
      )}</span>`,
  });

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${esc(headTitle)} — ${esc(report.student.fullName)}</title>
<style>
  ${font ? `@font-face { font-family: "Vazirmatn"; src: url("${font}") format("woff2"); font-weight: 100 900; font-display: block; }` : ""}
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Vazirmatn", Tahoma, "Segoe UI", sans-serif;
    font-size: ${BASE_PT}pt;
    line-height: 1.75;
    color: #1f2430;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    position: relative;
    width: ${PAGE_W}mm;
    height: ${PAGE_H}mm;
    padding: ${PAD_X}mm ${PAD_X}mm 20mm;
    overflow: hidden;
    page-break-after: always;
    break-after: page;
    background: #ffffff;
  }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .page-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4mm;
    height: 9mm;
    margin-bottom: 3mm;
    border-bottom: 0.4mm solid #e6e3f6;
    color: #5b5675;
    font-size: 8pt;
  }
  .head-brand {
    font-weight: 800;
    letter-spacing: 1pt;
    color: #7657f6;
  }
  .head-title { font-weight: 700; }
  .head-name { font-weight: 600; color: #3b3358; }
  .page-body { width: ${CONTENT_W}mm; }
  .page-foot {
    position: absolute;
    inset-inline: ${PAD_X}mm;
    bottom: 8mm;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4mm;
    border-top: 0.3mm solid #ece9f8;
    padding-top: 2mm;
    font-size: 7.5pt;
    color: #77718f;
  }
  .page-no { font-weight: 700; color: #5b4bd0; white-space: nowrap; }
  .brand {
    display: flex;
    align-items: center;
    gap: 4mm;
    padding: 3mm 0;
    border-bottom: 0.6mm solid #7657f6;
  }
  .brand-mark {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24mm;
    height: 12mm;
    border-radius: 3mm;
    background: linear-gradient(140deg, #8f74ff, #4d8dff);
    color: #ffffff;
    font-size: 12pt;
    font-weight: 800;
    letter-spacing: 1.5pt;
  }
  .brand-text { display: flex; flex-direction: column; }
  .brand-title { font-size: 10pt; font-weight: 800; color: #2c2559; }
  .brand-sub { font-size: 8pt; color: #77718f; }
  .doc-title {
    margin: 6mm 0 1mm;
    font-size: 18pt;
    font-weight: 800;
    color: #241d47;
  }
  .doc-sub { margin: 0 0 4mm; font-size: 9pt; color: #5b5675; }
  .section-title {
    margin: 6mm 0 2mm;
    font-size: 11pt;
    font-weight: 800;
    color: #3a2f74;
    border-bottom: 0.3mm solid #ece9f8;
    padding-bottom: 1mm;
  }
  .course-title {
    margin: 7mm 0 2mm;
    padding: 2.5mm 3mm;
    border-radius: 3mm;
    background: #f5f2ff;
    border-inline-start: 1.2mm solid #7657f6;
    font-size: 11.5pt;
    font-weight: 800;
    color: #2c2559;
  }
  .sub-title {
    margin: 4mm 0 1.5mm;
    font-size: 9.5pt;
    font-weight: 800;
    color: #3a2f74;
  }
  .status-chip {
    display: inline-block;
    margin-inline-start: 3mm;
    padding: 0.5mm 2.5mm;
    border-radius: 5mm;
    background: #ede9ff;
    color: #5b4bd0;
    font-size: 7.5pt;
    font-weight: 700;
  }
  .status-chip.muted { background: #f1f1f5; color: #77718f; }
  table.grid {
    width: ${CONTENT_W}mm;
    border-collapse: collapse;
    margin: 2mm 0 3mm;
    table-layout: fixed;
    font-size: 8pt;
  }
  table.grid th,
  table.grid td {
    border: 0.25mm solid #ded9f0;
    padding: 1.6mm 1.8mm;
    text-align: right;
    vertical-align: top;
    word-wrap: break-word;
    overflow-wrap: anywhere;
  }
  table.grid th {
    background: #f2effc;
    color: #3a2f74;
    font-weight: 800;
    font-size: 8pt;
  }
  table.grid tr:nth-child(even) td { background: #fbfaff; }
  table.grid td.strong { font-weight: 700; color: #241d47; }
  table.grid td.label { background: #f7f5ff; color: #3a2f74; font-weight: 700; }
  table.grid td.num { font-variant-numeric: tabular-nums; }
  .line { margin: 1.5mm 0; font-size: 8.5pt; }
  .line.muted { color: #5b5675; }
  .line.tiny { font-size: 7.5pt; color: #77718f; }
  .feedback {
    margin: 0 0 2.5mm;
    padding: 2mm 3mm;
    border-radius: 2.5mm;
    background: #f7f5ff;
    border: 0.25mm solid #e6e0fb;
  }
  .feedback-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 3mm;
    font-size: 8pt;
    color: #3a2f74;
  }
  .feedback-text {
    margin: 1mm 0 0;
    font-size: 8.5pt;
    line-height: 1.7;
    color: #2b2740;
    white-space: pre-wrap;
  }
</style>
</head>
<body>
${body}
</body>
</html>`;
}
