/**
 * ابزارهای امنیتی Route Handlerها
 */

/**
 * بررسی هم‌مبدا بودن درخواست (محافظت CSRF برای مسیرهای تغییردهنده)
 * مرورگرها هدر Origin را روی درخواست‌های cross-site می‌فرستند؛
 * درخواست بدون Origin (مثل curl بدون کوکی) تهدید CSRF ندارد و مجاز است.
 */
export function isSameOrigin(request: Request): boolean {
  return isSameOriginHeaders(
    request.headers.get("origin"),
    request.headers.get("host")
  );
}

/**
 * نسخه خالص بررسی هم‌مبدا بودن — قابل استفاده در Server Actionها (از طریق headers())
 * و قابل تست بدون ساخت Request.
 */
export function isSameOriginHeaders(
  origin: string | null,
  host: string | null
): boolean {
  if (!origin) return true;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
