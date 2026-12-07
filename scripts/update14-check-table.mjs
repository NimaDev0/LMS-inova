import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
console.log("TicketInboxDeletion rows:", await db.ticketInboxDeletion.count());
await db.$disconnect();
