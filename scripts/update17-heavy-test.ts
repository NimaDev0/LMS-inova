/**
 * آپدیت ۱۷ — تست حجم بالای «تاریخچه تکالیف» روی کپی ایزوله دیتابیس
 *
 * ۵٬۰۰۰ رکورد سابقه تکلیف در یک کپی موقت ساخته می‌شود و زمان کوئری‌های
 * واقعی صفحه‌بندی (count + یک صفحه ۱۰ رکوردی) با «دریافت همه رکوردها»
 * مقایسه می‌شود. هیچ نوشتنی روی dev.db اصلی انجام نمی‌شود.
 *
 * اجرا:  npx tsx scripts/update17-heavy-test.ts
 */
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const TMP_DB = path.resolve("storage/bench/update17-heavy.db");
const ROWS = 5000;
const ITERATIONS = 15;

function pct(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)].toFixed(2));
}

async function timeIt(name: string, fn: () => Promise<unknown>) {
  await fn();
  const times: number[] = [];
  for (let i = 0; i < ITERATIONS; i++) {
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
  }
  return { name, p50: pct(times, 50), p95: pct(times, 95) };
}

async function main() {
  await fs.mkdir(path.dirname(TMP_DB), { recursive: true });
  await fs.copyFile(path.resolve("prisma/dev.db"), TMP_DB);
  const url = `file:${TMP_DB}`;
  process.env.DATABASE_URL = url;

  const prisma = new PrismaClient({ datasources: { db: { url } } });
  const { listAssignmentHistory, deleteAssignmentHistoryRows } = await import(
    "../src/lib/assignment-history"
  );

  const stamp = Date.now().toString(36);
  const assignment = await prisma.assignment.findFirst({ select: { id: true, courseId: true } });
  const actor =
    (await prisma.user.findFirst({ where: { role: "ADMIN" }, select: { id: true, fullName: true } })) ??
    (await prisma.user.findFirst({ select: { id: true, fullName: true } }));
  if (!assignment) throw new Error("no assignment for fixtures");
  if (!actor) throw new Error("no user for fixtures");

  const before = await prisma.auditLog.count({ where: { entityType: "Assignment" } });
  const startInsert = performance.now();
  const chunk = 500;
  for (let offset = 0; offset < ROWS; offset += chunk) {
    await prisma.auditLog.createMany({
      data: Array.from({ length: chunk }, (_, i) => ({
        actorName: `بارگذاری ${stamp}`,
        action: i % 2 === 0 ? "ASSIGNMENT_UPDATED" : "ASSIGNMENT_CREATED",
        entityType: "Assignment",
        entityId: assignment.id,
        details: JSON.stringify({ title: `رکورد ${offset + i}` }),
        createdAt: new Date(Date.now() - (offset + i) * 60_000),
      })),
    });
  }
  const insertMs = Math.round(performance.now() - startInsert);
  const total = await prisma.auditLog.count({ where: { entityType: "Assignment" } });

  const totalPages = Math.ceil(total / 10);
  const metrics = [];
  metrics.push(
    await timeIt("history page 1 (skip 0, take 10)", () =>
      listAssignmentHistory({ role: "ADMIN", actorId: 1, page: 1 })
    )
  );
  metrics.push(
    await timeIt("history middle page (skip ~2500)", () =>
      listAssignmentHistory({ role: "ADMIN", actorId: 1, page: Math.floor(totalPages / 2) })
    )
  );
  metrics.push(
    await timeIt("history last page", () =>
      listAssignmentHistory({ role: "ADMIN", actorId: 1, page: totalPages })
    )
  );
  metrics.push(
    await timeIt("history filtered by course + search", () =>
      listAssignmentHistory({
        role: "ADMIN",
        actorId: 1,
        courseId: assignment.courseId,
        q: "رکورد 4",
        page: 1,
      })
    )
  );
  metrics.push(
    await timeIt("naive full load (all rows, no pagination)", () =>
      prisma.auditLog.findMany({
        where: { entityType: "Assignment" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      })
    )
  );

  const pageSample = await listAssignmentHistory({ role: "ADMIN", actorId: 1, page: 1 });
  const ids = (await prisma.auditLog.findMany({ where: { entityType: "Assignment" }, take: 10, select: { id: true } })).map((r) => r.id);
  const delStart = performance.now();
  await deleteAssignmentHistoryRows({
    actor: { ...actor, role: "ADMIN", isActive: true },
    ids,
    operation: "bulk",
  });
  const deleteMs = Math.round(performance.now() - delStart);
  const afterDelete = await prisma.auditLog.count({ where: { entityType: "Assignment" } });

  const memory = process.memoryUsage();
  console.log(
    JSON.stringify(
      {
        rowsInserted: ROWS,
        insertMs,
        historyRowsBefore: before,
        historyRowsNow: total,
        totalPages,
        page1ItemCount: pageSample.items.length,
        delete10Ms: deleteMs,
        rowsAfterDelete: afterDelete,
        metrics,
        rssMb: Number((memory.rss / 1024 / 1024).toFixed(1)),
        heapUsedMb: Number((memory.heapUsed / 1024 / 1024).toFixed(1)),
      },
      null,
      2
    )
  );

  await prisma.$disconnect();
  try {
    const { db } = await import("@/lib/db");
    await db.$disconnect();
  } catch {}
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fs.rm(TMP_DB, { force: true });
      await fs.rm(`${TMP_DB}-journal`, { force: true });
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
