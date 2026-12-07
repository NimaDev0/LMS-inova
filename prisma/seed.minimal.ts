/**
 * Seed امن — ساخت حساب مدیر اولیه از متغیرهای محیطی
 * اجرا:  npm run seed
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";

const prisma = new PrismaClient();

const ARGON2_OPTS = {
  algorithm: 2, // Argon2id
  memoryCost: 19456, // 19 MiB (توصیه OWASP)
  timeCost: 2,
  parallelism: 1,
} as const;

async function main() {
  const username = process.env.ADMIN_USERNAME?.trim() ?? "";
  const password = process.env.ADMIN_PASSWORD ?? "";
  const fullName = process.env.ADMIN_FULL_NAME?.trim() || "مدیر سامانه اینوا";

  if (!username || username.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    throw new Error(
      "ADMIN_USERNAME در فایل ‎.env تنظیم نشده یا نامعتبر است (حداقل ۳ کاراکتر؛ فقط حروف لاتین، عدد، نقطه، خط تیره و زیرخط)."
    );
  }
  if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD در فایل ‎.env تنظیم نشده یا کوتاه‌تر از ۸ کاراکتر است.");
  }

  const existingAdmin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  if (existingAdmin) {
    if (existingAdmin.username === username) {
      console.log(`مدیر «${username}» از قبل وجود دارد؛ نیازی به ساخت مجدد نیست.`);
    } else {
      console.log(
        `یک مدیر با نام کاربری «${existingAdmin.username}» از قبل وجود دارد؛ ساخت مدیر جدید رد شد.`
      );
    }
    return;
  }

  const taken = await prisma.user.findUnique({ where: { username } });
  if (taken) {
    throw new Error(`نام کاربری «${username}» قبلاً توسط کاربر دیگری گرفته شده است.`);
  }

  const passwordHash = await hash(password, ARGON2_OPTS);
  await prisma.user.create({
    data: { fullName, username, passwordHash, role: "ADMIN", isActive: true },
  });

  console.log("✔ حساب مدیر با موفقیت ساخته شد:");
  console.log(`  نام کاربری: ${username}`);
  console.log("  رمز عبور: همان مقدار ADMIN_PASSWORD در فایل ‎.env");
}

main()
  .catch((e) => {
    console.error("خطا در اجرای Seed:");
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
