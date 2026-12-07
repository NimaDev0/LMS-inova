/**
 * ارائه فایل ذخیره‌شده از فضای امن (خارج از public) با کنترل دسترسی انجام‌شده در Route
 */
import { getStorage } from "@/lib/storage";
import { jsonError } from "@/lib/http";

export async function serveStoredFile(
  request: Request,
  file: { filePath: string; originalName: string; mimeType: string | null },
  fallbackBase: string
): Promise<Response> {
  const data = await getStorage().get(file.filePath);
  if (!data) return jsonError("فایل در حافظه ذخیره‌سازی یافت نشد.", 404);

  const url = new URL(request.url);
  const inline = url.searchParams.get("mode") === "inline";
  const isViewable =
    inline &&
    (file.mimeType?.startsWith("image/") || file.mimeType === "application/pdf");

  const fileName = file.originalName || fallbackBase;
  const asciiFallback =
    fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") ||
    `${fallbackBase}.${file.filePath.split(".").pop() ?? "bin"}`;

  const disposition = `${isViewable ? "inline" : "attachment"}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(
    fileName
  )}`;

  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": file.mimeType ?? "application/octet-stream",
      "Content-Length": String(data.length),
      "Content-Disposition": disposition,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
