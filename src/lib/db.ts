import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    // آپدیت ۱۶: امکان شمارش کوئری‌ها برای سنجش Performance (فقط با متغیر محیطی روشن می‌شود)
    log:
      process.env.PRISMA_QUERY_LOG === "1"
        ? ["query", "warn", "error"]
        : process.env.NODE_ENV === "development"
          ? ["warn", "error"]
          : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
