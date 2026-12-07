-- آپدیت ۱۴ — حذف پیام از صندوق شخصی
-- تغییر کاملاً افزایشی: فقط یک جدول تازه ساخته می‌شود.
-- هیچ ستون، جدول یا ردیف موجودی تغییر نمی‌کند و هیچ داده‌ای حذف نمی‌شود.

CREATE TABLE "TicketInboxDeletion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "ticketId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TicketInboxDeletion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TicketInboxDeletion_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "TicketInboxDeletion_userId_ticketId_key" ON "TicketInboxDeletion"("userId", "ticketId");
CREATE INDEX "TicketInboxDeletion_userId_idx" ON "TicketInboxDeletion"("userId");
CREATE INDEX "TicketInboxDeletion_ticketId_idx" ON "TicketInboxDeletion"("ticketId");
