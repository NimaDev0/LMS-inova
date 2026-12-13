/**
 * Seed حداقلی — فقط یک حساب مدیر می‌سازد و هیچ داده نمونه‌ای وارد نمی‌کند.
 * روی دیتابیس کاملاً تازه (migrate deploy سپس این اسکریپت) بدون خطا اجرا می‌شود.
 * اجرا: npx tsx prisma/seed.minimal.ts
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";

const prisma = new PrismaClient();

const ARGON2_OPTS = {
  algorithm: 2,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

async function main() {
  const username = process.env.ADMIN_USERNAME?.trim() || "admin";
  const password = process.env.ADMIN_PASSWORD || "admin12345";
  const fullName = process.env.ADMIN_FULL_NAME?.trim() || "مدیر سامانه اینوا";

  const existingAdmin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  if (existingAdmin) {
    console.log(`مدیر «${existingAdmin.username}» از قبل وجود دارد؛ داده‌ای ساخته نشد.`);
    return;
  }

  await prisma.user.create({
    data: {
      fullName,
      username,
      passwordHash: await hash(password, ARGON2_OPTS),
      role: "ADMIN",
      isActive: true,
    },
  });

  const [users, courses, groups] = await Promise.all([
    prisma.user.count(),
    prisma.course.count(),
    prisma.courseGroup.count(),
  ]);

  console.log("✔ Seed حداقلی انجام شد.");
  console.log(`  نام کاربری مدیر: ${username}`);
  console.log(`  کاربران: ${users} | دوره‌ها: ${courses} | گروه‌ها: ${groups}`);
}

main()
  .catch((error) => {
    console.error("خطا در اجرای Seed حداقلی:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
