import { db } from "@/lib/db";
import { requireUserApi } from "@/lib/guards";
import { isSameOrigin, jsonError } from "@/lib/http";

export const runtime = "nodejs";

/** فهرست اعلان‌های کاربر جاری + شمار خوانده‌نشده‌ها */
export async function GET() {
  const user = await requireUserApi();
  if (!user) return jsonError("دسترسی غیرمجاز است.", 401);

  const [items, unread] = await Promise.all([
    db.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        href: true,
        isRead: true,
        createdAt: true,
      },
    }),
    db.notification.count({ where: { userId: user.id, isRead: false } }),
  ]);

  return Response.json(
    {
      unread,
      items: items.map((item) => ({
        ...item,
        createdAt: item.createdAt.toISOString(),
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

/** علامت‌گذاری اعلان(ها) به‌عنوان خوانده‌شده — فقط اعلان‌های خود کاربر */
export async function POST(request: Request) {
  const user = await requireUserApi();
  if (!user) return jsonError("دسترسی غیرمجاز است.", 401);
  if (!isSameOrigin(request)) return jsonError("درخواست غیرمجاز است.", 403);

  let body: { id?: number; all?: boolean };
  try {
    body = (await request.json()) as { id?: number; all?: boolean };
  } catch {
    return jsonError("محتوای درخواست معتبر نیست.", 400);
  }

  if (body.all === true) {
    await db.notification.updateMany({
      where: { userId: user.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return Response.json({ ok: true });
  }

  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return jsonError("شناسه اعلان نامعتبر است.", 400);

  const updated = await db.notification.updateMany({
    where: { id, userId: user.id, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });

  if (updated.count === 0) {
    const exists = await db.notification.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!exists) return jsonError("اعلان موردنظر پیدا نشد.", 404);
  }

  return Response.json({ ok: true });
}
