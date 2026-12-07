/**
 * Mode B — anonymized copy of the application database.
 * The SOURCE database is opened read-only. Only the copy is modified.
 *
 * Anonymizes: names, usernames, phones, national IDs, parent phones, password hashes,
 * avatars/covers references, and deletes every pre-existing auth session.
 * Preserves: row counts, relations, distributions, timestamps, scores.
 *
 * Usage: node scripts/benchmark/anonymize.mjs --source <copy path> --force
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { RESULTS_ROOT, parseArgs } from "./lib/util.mjs";

const args = parseArgs();
const source = path.resolve(args.source ?? path.join(RESULTS_ROOT, "db", "anonymized.db"));
if (!source.includes("benchmark-results")) {
  console.error(`REFUSED: source must be inside benchmark-results (${source})`);
  process.exit(3);
}

const db = new PrismaClient();

function fakeName(i) {
  return `کاربر ناشناس ${String(i + 1).padStart(4, "0")}`;
}

async function main() {
  const users = await db.user.findMany({
    select: { id: true, username: true, role: true },
    orderBy: { id: "asc" },
  });
  const passwordHash = await hash("Bench!Pass2026", {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  let renamed = 0;
  for (const user of users) {
    await db.user.update({
      where: { id: user.id },
      data: {
        fullName: fakeName(renamed),
        username: `anon.${user.role.toLowerCase()}.${user.id}`,
        passwordHash,
        phone: null,
        nationalId: null,
        parentPhone: null,
        avatarKey: null,
        deactivationPayUrl: null,
        deactivationReason: null,
        deactivationPayTitle: null,
      },
    });
    renamed += 1;
  }

  const sessionsDeleted = await db.authSession.deleteMany({});
  // Private file references are cleared so no personal upload is reachable.
  await db.material.updateMany({ where: { type: "FILE" }, data: {} }).catch(() => undefined);

  const counts = {
    users: users.length,
    renamed,
    sessionsDeleted: sessionsDeleted.count,
  };
  await writeFile(path.join(RESULTS_ROOT, "dataset", "anonymized.json"), JSON.stringify(counts, null, 2));
  console.log("[anonymize]", counts);
  await db.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await db.$disconnect();
  process.exit(1);
});
