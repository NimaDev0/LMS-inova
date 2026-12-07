/**
 * ابزارهای امنیتی Route Handlerها
 */

/**
 * بررسی هم‌مبدا بودن درخواست (محافظت CSRF برای مسیرهای تغییردهنده)
 * مرورگرها هدر Origin را روی درخواست‌های cross-site می‌فرستند؛
 * درخواست بدون Origin (مثل curl بدون کوکی) تهدید CSRF ندارد و مجاز است.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const host = request.headers.get("host");
    return host !== null && parsed.host === host;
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
