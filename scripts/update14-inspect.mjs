import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const rows = await db.ticketInboxDeletion.findMany({ include: { user: { select: { username: true } }, ticket: { select: { subject: true } } } });
console.log("deletions:", rows.map(r => ({ user: r.user.username, ticketId: r.ticketId, subject: r.ticket.subject.slice(0, 40) })));
for (const username of ["qa.admin", "qa.student", "qa.teacher"]) {
  const u = await db.user.findUnique({ where: { username }, select: { id: true, role: true } });
  if (!u) continue;
  const where = u.role === "ADMIN" ? {} : u.role === "TEACHER" ? { teacherId: u.id } : { studentId: u.id };
  const visible = await db.ticket.count({ where: { ...where, inboxDeletions: { none: { userId: u.id } } } });
  const all = await db.ticket.count({ where });
  console.log(username, "inbox:", visible, "existing access:", all);
}
console.log("tickets total:", await db.ticket.count(), "messages total:", await db.ticketMessage.count());
await db.$disconnect();
