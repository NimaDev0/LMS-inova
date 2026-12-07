/**
 * Update 13 — تبدیل گزارش Markdown به HTML و PDF (فقط برای خروجی گزارش)
 *
 *   node scripts/report-to-pdf.mjs --md <REPORT.md> --html <REPORT.html> [--pdf <REPORT.pdf>]
 *
 * اگر مسیر PDF داده شود، Chrome نصب‌شده با --headless استفاده می‌شود؛ در غیر این صورت
 * فقط HTML ساخته می‌شود.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "./benchmark/lib/util.mjs";

const args = parseArgs();
const mdPath = path.resolve(String(args.md));
const htmlPath = path.resolve(String(args.html));
const pdfPath = args.pdf ? path.resolve(String(args.pdf)) : null;

const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function inline(text) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code dir="ltr">$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // جداسازی توکن‌های لاتین تا در متن راست‌به‌چپ جابه‌جا نشوند
  out = out
    .split(/(<[^>]+>)/g)
    .map((segment) =>
      segment.startsWith("<")
        ? segment
        : segment.replace(/([A-Za-z][A-Za-z0-9_./@+-]*)/g, '<bdi dir="ltr">$1</bdi>')
    )
    .join("");
  return out;
}

function convert(markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let list = null; // "ul" | "ol"
  let table = null;

  const closeList = () => {
    if (list) {
      html.push(`</${list}>`);
      list = null;
    }
  };
  const closeTable = () => {
    if (table) {
      html.push("</tbody></table>");
      table = null;
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      closeList();
      closeTable();
      continue;
    }

    if (/^\|/.test(trimmed)) {
      const cells = trimmed
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.trim());
      if (!table) {
        if (i + 1 < lines.length && /^\|[\s:|-]+\|?$/.test(lines[i + 1].trim())) {
          html.push("<table><thead><tr>");
          for (const cell of cells) html.push(`<th>${inline(cell)}</th>`);
          html.push("</tr></thead><tbody>");
          table = true;
          i += 1; // skip separator row
          continue;
        }
      }
      html.push("<tr>");
      for (const cell of cells) html.push(`<td>${inline(cell)}</td>`);
      html.push("</tr>");
      continue;
    }
    closeTable();

    if (/^\[\[PDF\]\]/.test(trimmed)) continue;

    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      closeList();
      html.push("<hr />");
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      closeList();
      html.push(`<blockquote>${inline(trimmed.replace(/^>\s?/, ""))}</blockquote>`);
      continue;
    }

    const ordered = /^\d+\.\s+/.test(trimmed);
    const bullet = /^[-*]\s+/.test(trimmed);
    if (ordered || bullet) {
      const kind = ordered ? "ol" : "ul";
      if (list !== kind) {
        closeList();
        html.push(`<${kind}>`);
        list = kind;
      }
      html.push(`<li>${inline(trimmed.replace(/^(\d+\.|[-*])\s+/, ""))}</li>`);
      continue;
    }

    closeList();
    html.push(`<p>${inline(trimmed)}</p>`);
  }
  closeList();
  closeTable();
  return html.join("\n");
}

const markdown = readFileSync(mdPath, "utf8");
const body = convert(markdown);
const html = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(path.basename(mdPath, ".md"))}</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  body { font-family: Tahoma, "Segoe UI", sans-serif; font-size: 11pt; line-height: 1.9; color: #1f2430; }
  h1 { font-size: 20pt; margin: 0 0 12pt; color: #1b2a4a; }
  h2 { font-size: 14pt; margin: 18pt 0 8pt; color: #1b2a4a; border-bottom: 1px solid #d6dbe6; padding-bottom: 4pt; }
  h3 { font-size: 12pt; margin: 12pt 0 6pt; color: #24324f; }
  p { margin: 6pt 0; }
  table { width: 100%; border-collapse: collapse; margin: 8pt 0 12pt; font-size: 9.5pt; }
  th, td { border: 1px solid #cbd3e1; padding: 4pt 6pt; text-align: right; vertical-align: top; }
  th { background: #eef2f9; }
  code { font-family: Consolas, monospace; font-size: 9pt; background: #f1f4fa; padding: 1pt 3pt; border-radius: 3pt; direction: ltr; display: inline-block; }
  blockquote { margin: 6pt 0; padding: 6pt 10pt; border-right: 3px solid #9fb4d8; background: #f6f8fc; }
  ul, ol { margin: 6pt 0; padding-right: 18pt; }
  li { margin: 3pt 0; }
  hr { border: none; border-top: 1px solid #d6dbe6; margin: 14pt 0; }
  strong { color: #16233f; }
</style>
</head>
<body>
${body}
</body>
</html>
`;

writeFileSync(htmlPath, html, "utf8");
console.log(`[report] html → ${htmlPath}`);

if (pdfPath) {
  const candidates = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  ];
  const chrome = candidates.find((file) => existsSync(file));
  if (!chrome) {
    console.error("[report] no Chrome/Edge found — HTML only");
    process.exit(3);
  }
  const url = `file:///${htmlPath.replace(/\\/g, "/")}`;
  execFileSync(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-pdf-header-footer",
      `--print-to-pdf=${pdfPath}`,
      url,
    ],
    { stdio: "ignore", timeout: 120_000 }
  );
  console.log(`[report] pdf → ${pdfPath}`);
}
