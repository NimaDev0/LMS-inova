/**
 * تست قابلیت «مدیریت ادمین‌ها»
 *
 *   npx tsx scripts/test-admin-management.ts
 *
 * همه تست‌ها روی یک کپی موقت از `prisma/dev.db` اجرا می‌شوند و دیتابیس اصلی
 * دست نمی‌خورد. پوشش:
 *   ۱) مجوز فقط ADMIN (نقش/فعال‌بودن/عامل جعلی)
 *   ۲) اعتبارسنجی ورودی و نام کاربری تکراری
 *   ۳) ایجاد ادمین: نقش ثابت ADMIN، هش Argon2id، Audit بدون رمز، Mass Assignment
 *   ۴) ویرایش اطلاعات و جلوگیری از IDOR و درخواست تکراری
 *   ۵) فعال/غیرفعال‌سازی و باطل‌شدن نشست‌ها
 *   ۶) منع حذف/غیرفعال‌سازی خود
 *   ۷) حذف ادمین و پاک‌شدن نشست‌ها + درخواست تکراری
 *   ۸) منع حذف/غیرفعال‌سازی آخرین ادمین فعال در درخواست‌های هم‌زمان
 *   ۹) جست‌وجو و صفحه‌بندی سمت سرور + select بدون passwordHash
 *  ۱۰) CSRF (بررسی Origin) و مسدودبودن اکشن بدون نشست
 *  ۱۱) Audit Log: نبود رمز/هش در همه رکوردها
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import { PrismaClient } from "@prisma/client";

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`PASS  ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`FAIL  ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}

async function main() {
  const stamp = Date.now().toString(36);
  const tmpDb = path.join("storage", "bench", `admin-management-test-${stamp}.db`);
  await fs.mkdir(path.dirname(tmpDb), { recursive: true });
  await fs.copyFile(path.join("prisma", "dev.db"), tmpDb);
  process.env.DATABASE_URL = `file:${path.resolve(tmpDb).replace(/\\/g, "/")}`;

  const { db } = await import("../src/lib/db");
  const managers = await import("../src/lib/admin-managers");
  const { verifyPassword } = await import("../src/lib/password");
  const { isSameOriginHeaders } = await import("../src/lib/http");
  const { adminCreateSchema } = await import("../src/lib/validation");
  const actions = await import("../src/actions/admins");

  const createdUserIds: number[] = [];
  const testPasswords: string[] = [];

  async function makeUser(
    label: string,
    role: "ADMIN" | "TEACHER" | "STUDENT",
    isActive = true
  ) {
    const user = await db.user.create({
      data: {
        fullName: `تست ادمین ${label} ${stamp}`,
        username: `am-${label}-${stamp}`,
        passwordHash: "test-only-not-a-real-hash",
        role,
        isActive,
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  async function makeSession(userId: number) {
    return db.authSession.create({
      data: {
        userId,
        tokenHash: `test-token-${stamp}-${Math.random().toString(36).slice(2)}`,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
  }

  async function auditCount(action: string, entityId?: number) {
    return db.auditLog.count({
      where: { action, ...(entityId ? { entityId } : {}) },
    });
  }

  try {
    // برای کنترل دقیق تعداد ادمین‌های فعال، ادمین‌های قبلی این کپی موقت غیرفعال می‌شوند
    await db.user.updateMany({ where: { role: "ADMIN" }, data: { isActive: false } });

    const actorAdmin = await makeUser("actor", "ADMIN");
    const targetAdmin = await makeUser("target", "ADMIN");
    const otherAdmin = await makeUser("other", "ADMIN");
    const inactiveAdmin = await makeUser("inactive-admin", "ADMIN", false);
    const teacher = await makeUser("teacher", "TEACHER");
    const student = await makeUser("student", "STUDENT");

    const actor = { id: actorAdmin.id, role: "ADMIN", isActive: true };
    const forbiddenActor = { id: student.id, role: "STUDENT", isActive: true };
    const weakPassword = "short";
    testPasswords.push(weakPassword);

    // ---------------- ۱) مجوز ----------------
    const byStudent = await managers.createAdminManager({
      actor: forbiddenActor,
      fullName: "ادمین غیرمجاز",
      username: `am-denied-s-${stamp}`,
      password: "ValidPass!12345",
      isActive: true,
    });
    check("هنرجو نمی‌تواند ادمین بسازد", !byStudent.ok && byStudent.code === "FORBIDDEN");

    const byTeacher = await managers.createAdminManager({
      actor: { id: teacher.id, role: "TEACHER", isActive: true },
      fullName: "ادمین غیرمجاز",
      username: `am-denied-t-${stamp}`,
      password: "ValidPass!12345",
      isActive: true,
    });
    check("مدرس نمی‌تواند ادمین بسازد", !byTeacher.ok && byTeacher.code === "FORBIDDEN");

    const byInactive = await managers.createAdminManager({
      actor: { id: inactiveAdmin.id, role: "ADMIN", isActive: true },
      fullName: "ادمین غیرفعال",
      username: `am-denied-i-${stamp}`,
      password: "ValidPass!12345",
      isActive: true,
    });
    check(
      "ادمین غیرفعال (حتی با ادعای فعال‌بودن) نمی‌تواند عملیات انجام دهد",
      !byInactive.ok && byInactive.code === "FORBIDDEN"
    );

    const bySpoofed = await managers.createAdminManager({
      actor: { id: 99999999, role: "ADMIN", isActive: true },
      fullName: "ادمین جعلی",
      username: `am-denied-x-${stamp}`,
      password: "ValidPass!12345",
      isActive: true,
    });
    check("عامل ناموجود رد می‌شود", !bySpoofed.ok && bySpoofed.code === "FORBIDDEN");
    check(
      "هیچ حسابی از درخواست‌های غیرمجاز ساخته نشد",
      (await db.user.count({
        where: { username: { startsWith: `am-denied-` } },
      })) === 0
    );

    // ---------------- ۲) اعتبارسنجی ----------------
    const weak = await managers.createAdminManager({
      actor,
      fullName: "ادمین ضعیف",
      username: `am-weak-${stamp}`,
      password: weakPassword,
      isActive: true,
    });
    check("رمز کوتاه رد می‌شود", !weak.ok && weak.code === "INVALID");

    const badUsername = await managers.createAdminManager({
      actor,
      fullName: "ادمین نامعتبر",
      username: "نام فارسی",
      password: "ValidPass!12345",
      isActive: true,
    });
    check("نام کاربری نامعتبر رد می‌شود", !badUsername.ok && badUsername.code === "INVALID");

    const duplicate = await managers.createAdminManager({
      actor,
      fullName: "ادمین تکراری",
      username: actorAdmin.username,
      password: "ValidPass!12345",
      isActive: true,
    });
    check(
      "نام کاربری تکراری رد می‌شود",
      !duplicate.ok && duplicate.code === "DUPLICATE_USERNAME"
    );

    // ---------------- ۳) ایجاد ادمین ----------------
    const newPassword = `Str0ng!Pass-${stamp}`;
    testPasswords.push(newPassword);
    const newUsername = `am-created-${stamp}`;
    const created = await managers.createAdminManager({
      actor,
      fullName: `ادمین ساخته‌شده ${stamp}`,
      username: newUsername,
      password: newPassword,
      isActive: true,
      // تلاش برای تزریق نقش — باید نادیده گرفته شود
      role: "STUDENT",
    } as Parameters<typeof managers.createAdminManager>[0]);
    check("ایجاد ادمین با عامل مجاز موفق است", created.ok && Boolean(created.admin));
    const createdId = created.admin?.id ?? 0;
    check(
      "خروجی ایجاد ادمین فیلد حساس ندارد",
      created.admin !== undefined &&
        Object.keys(created.admin).sort().join(",") ===
          "createdAt,fullName,id,isActive,username",
      created.admin ? Object.keys(created.admin) : null
    );

    const createdRow = createdId
      ? await db.user.findUnique({
          where: { id: createdId },
          select: { role: true, passwordHash: true, isActive: true, username: true },
        })
      : null;
    check("نقش حساب جدید در Backend ثابت ADMIN است (ضد Mass Assignment)", createdRow?.role === "ADMIN");
    check(
      "رمز عبور با Argon2id هش شده و متن خام ذخیره نشده است",
      Boolean(createdRow) &&
        createdRow!.passwordHash !== newPassword &&
        createdRow!.passwordHash.startsWith("$argon2") &&
        (await verifyPassword(createdRow!.passwordHash, newPassword)) === true &&
        (await verifyPassword(createdRow!.passwordHash, "WrongPass!123")) === false
    );

    const createdAudit = createdId
      ? await db.auditLog.findFirst({
          where: { action: "ADMIN_CREATED", entityId: createdId },
          orderBy: { id: "desc" },
        })
      : null;
    check(
      "ایجاد ادمین در Audit Log ثبت شد",
      Boolean(createdAudit) &&
        createdAudit!.actorId === actorAdmin.id &&
        createdAudit!.actorName === actorAdmin.fullName &&
        createdAudit!.entityType === "User"
    );
    check(
      "Audit ایجاد ادمین رمز یا هش رمز ندارد",
      Boolean(createdAudit) &&
        Boolean(createdRow) &&
        !createdAudit!.details.includes(newPassword) &&
        !createdAudit!.details.includes(createdRow!.passwordHash) &&
        !createdAudit!.details.toLowerCase().includes("password")
    );

    const schemaParsed = adminCreateSchema.parse({
      fullName: "ادمین تست",
      username: `am-schema-${stamp}`,
      password: "ValidPass!12345",
      isActive: true,
      role: "STUDENT",
      passwordHash: "injected",
    });
    check(
      "اسکیمای اعتبارسنجی فیلد role/passwordHash را نمی‌پذیرد",
      !("role" in schemaParsed) && !("passwordHash" in schemaParsed)
    );
    testPasswords.push("ValidPass!12345");

    // ---------------- ۴) ویرایش، IDOR و درخواست تکراری ----------------
    const updatedName = `ادمین ویرایش‌شده ${stamp}`;
    const updatedUsername = `am-updated-${stamp}`;
    const updated = await managers.updateAdminManager({
      actor,
      id: createdId,
      fullName: updatedName,
      username: updatedUsername,
      isActive: true,
    });
    check("ویرایش اطلاعات ادمین موفق است", updated.ok);
    const updatedRow = await db.user.findUnique({
      where: { id: createdId },
      select: { fullName: true, username: true, role: true },
    });
    check(
      "نام و نام کاربری در دیتابیس به‌روز شد و نقش تغییر نکرد",
      updatedRow?.fullName === updatedName &&
        updatedRow?.username === updatedUsername &&
        updatedRow?.role === "ADMIN"
    );
    check(
      "ویرایش در Audit Log ثبت شد",
      Boolean(
        await db.auditLog.findFirst({
          where: { action: "ADMIN_UPDATED", entityId: createdId },
        })
      )
    );

    const updatedAuditBefore = await auditCount("ADMIN_UPDATED", createdId);
    const unchanged = await managers.updateAdminManager({
      actor,
      id: createdId,
      fullName: updatedName,
      username: updatedUsername,
      isActive: true,
    });
    check(
      "درخواست تکراری ویرایش، تغییر یا لاگ اضافه نمی‌سازد",
      unchanged.ok &&
        unchanged.code === "NO_CHANGE" &&
        (await auditCount("ADMIN_UPDATED", createdId)) === updatedAuditBefore
    );

    const idorUpdate = await managers.updateAdminManager({
      actor,
      id: teacher.id,
      fullName: "تغییر غیرمجاز",
      username: `am-hacked-${stamp}`,
      isActive: true,
    });
    const teacherAfter = await db.user.findUnique({
      where: { id: teacher.id },
      select: { fullName: true, username: true, role: true },
    });
    check(
      "ویرایش شناسه کاربر غیرادمین (IDOR) رد می‌شود",
      !idorUpdate.ok && idorUpdate.code === "NOT_FOUND" && teacherAfter?.role === "TEACHER" &&
        teacherAfter.username !== `am-hacked-${stamp}`
    );

    const duplicateUsernameEdit = await managers.updateAdminManager({
      actor,
      id: createdId,
      fullName: updatedName,
      username: actorAdmin.username,
      isActive: true,
    });
    check(
      "ویرایش به نام کاربری تکراری رد می‌شود",
      !duplicateUsernameEdit.ok && duplicateUsernameEdit.code === "DUPLICATE_USERNAME"
    );

    // ---------------- ۵) فعال/غیرفعال‌سازی و نشست‌ها ----------------
    const createdSession1 = await makeSession(createdId);
    const createdSession2 = await makeSession(createdId);
    const actorSession = await makeSession(actorAdmin.id);

    const deactivated = await managers.setAdminManagerActive({
      actor,
      id: createdId,
      isActive: false,
      expectedIsActive: true,
    });
    check("غیرفعال‌سازی ادمین موفق است", deactivated.ok);
    check(
      "حساب غیرفعال شد",
      (await db.user.findUnique({ where: { id: createdId }, select: { isActive: true } }))
        ?.isActive === false
    );
    check(
      "همه نشست‌های ادمین غیرفعال‌شده باطل شد",
      (await db.authSession.count({ where: { userId: createdId } })) === 0
    );
    check(
      "نشست ادمین دیگر دست‌نخورده ماند",
      (await db.authSession.count({ where: { id: actorSession.id } })) === 1
    );
    check(
      "غیرفعال‌سازی در Audit Log ثبت شد",
      Boolean(
        await db.auditLog.findFirst({
          where: { action: "ADMIN_DEACTIVATED", entityId: createdId },
        })
      )
    );
    check(
      "نشست‌های ساخته‌شده حذف شدند",
      (await db.authSession.count({
        where: { id: { in: [createdSession1.id, createdSession2.id] } },
      })) === 0
    );

    const deactivateAgain = await managers.setAdminManagerActive({
      actor,
      id: createdId,
      isActive: false,
      expectedIsActive: false,
    });
    const deactivatedAuditCount = await auditCount("ADMIN_DEACTIVATED", createdId);
    check(
      "درخواست تکراری غیرفعال‌سازی لاگ اضافه نمی‌سازد",
      deactivateAgain.ok && deactivateAgain.code === "NO_CHANGE" && deactivatedAuditCount === 1
    );

    const reactivated = await managers.setAdminManagerActive({
      actor,
      id: createdId,
      isActive: true,
      expectedIsActive: false,
    });
    check(
      "فعال‌سازی مجدد ادمین موفق است و لاگ دارد",
      reactivated.ok &&
        (await db.auditLog.count({ where: { action: "ADMIN_ACTIVATED", entityId: createdId } })) === 1
    );

    const stale = await managers.setAdminManagerActive({
      actor,
      id: createdId,
      isActive: true,
      expectedIsActive: false,
    });
    check(
      "درخواست با وضعیت کهنه (تکراری) پذیرفته نمی‌شود اما لاگ اضافه نمی‌سازد",
      stale.ok &&
        stale.code === "NO_CHANGE" &&
        (await db.auditLog.count({ where: { action: "ADMIN_ACTIVATED", entityId: createdId } })) === 1
    );

    // ---------------- ۶) منع عملیات روی خود ----------------
    const selfSession = await makeSession(actorAdmin.id);
    const selfDeactivate = await managers.setAdminManagerActive({
      actor,
      id: actorAdmin.id,
      isActive: false,
      expectedIsActive: true,
    });
    check(
      "ادمین نمی‌تواند خودش را غیرفعال کند",
      !selfDeactivate.ok && selfDeactivate.code === "SELF_DEACTIVATE"
    );
    const selfUpdateDeactivate = await managers.updateAdminManager({
      actor,
      id: actorAdmin.id,
      fullName: actorAdmin.fullName,
      username: actorAdmin.username,
      isActive: false,
    });
    check(
      "ویرایش خود با غیرفعال‌سازی نیز رد می‌شود",
      !selfUpdateDeactivate.ok && selfUpdateDeactivate.code === "SELF_DEACTIVATE"
    );
    const selfDelete = await managers.deleteAdminManager({ actor, id: actorAdmin.id });
    check("ادمین نمی‌تواند خودش را حذف کند", !selfDelete.ok && selfDelete.code === "SELF_DELETE");
    check(
      "حساب و نشست خود ادمین سالم ماند",
      (await db.user.count({ where: { id: actorAdmin.id } })) === 1 &&
        (await db.authSession.count({ where: { id: selfSession.id } })) === 1
    );

    // ---------------- ۷) حذف ادمین ----------------
    const sessionBeforeDelete = await makeSession(createdId);
    const deleteAuditBefore = await auditCount("ADMIN_DELETED");
    const deleted = await managers.deleteAdminManager({ actor, id: createdId });
    check("حذف ادمین موفق است", deleted.ok);
    check(
      "حساب حذف شد و نشست‌هایش پاک شد",
      (await db.user.count({ where: { id: createdId } })) === 0 &&
        (await db.authSession.count({ where: { id: sessionBeforeDelete.id } })) === 0
    );
    const deletedAudit = await db.auditLog.findFirst({
      where: { action: "ADMIN_DELETED", entityId: createdId },
      orderBy: { id: "desc" },
    });
    check(
      "حذف در Audit Log ثبت شد و رمز/هش ندارد",
      Boolean(deletedAudit) &&
        deletedAudit!.actorId === actorAdmin.id &&
        !deletedAudit!.details.includes(newPassword) &&
        !deletedAudit!.details.toLowerCase().includes("password")
    );
    const deleteAgain = await managers.deleteAdminManager({ actor, id: createdId });
    check(
      "حذف تکراری رد می‌شود و لاگ اضافه نمی‌سازد",
      !deleteAgain.ok &&
        deleteAgain.code === "NOT_FOUND" &&
        (await auditCount("ADMIN_DELETED")) === deleteAuditBefore + 1
    );
    const idorDelete = await managers.deleteAdminManager({ actor, id: teacher.id });
    check(
      "حذف شناسه کاربر غیرادمین (IDOR) رد می‌شود",
      !idorDelete.ok && idorDelete.code === "NOT_FOUND" &&
        (await db.user.count({ where: { id: teacher.id } })) === 1
    );

    // ---------------- ۸) آخرین ادمین فعال و درخواست‌های هم‌زمان ----------------
    // فقط دو ادمین فعال: A و B
    await db.user.updateMany({
      where: { id: { in: [actorAdmin.id, targetAdmin.id, otherAdmin.id] } },
      data: { isActive: false },
    });
    const adminA = await makeUser("conc-a", "ADMIN");
    const adminB = await makeUser("conc-b", "ADMIN");
    const activeBefore = await managers.countActiveAdmins();
    check("سناریوی هم‌زمان با دو ادمین فعال شروع می‌شود", activeBefore === 2, activeBefore);

    // دو درخواست هم‌زمان: A رقیب را غیرفعال کند و B نیز A را غیرفعال کند
    const deactivationAuditBefore = await auditCount("ADMIN_DEACTIVATED");
    const concurrentDeactivate = await Promise.all([
      managers.setAdminManagerActive({
        actor: { id: adminA.id, role: "ADMIN", isActive: true },
        id: adminB.id,
        isActive: false,
        expectedIsActive: true,
      }),
      managers.setAdminManagerActive({
        actor: { id: adminB.id, role: "ADMIN", isActive: true },
        id: adminA.id,
        isActive: false,
        expectedIsActive: true,
      }),
    ]);
    const deactivateSuccesses = concurrentDeactivate.filter((result) => result.ok).length;
    const activeAfterConcurrent = await managers.countActiveAdmins();
    check(
      "غیرفعال‌سازی هم‌زمان دو ادمین: فقط یکی موفق می‌شود",
      deactivateSuccesses === 1,
      concurrentDeactivate
    );
    check(
      "پس از درخواست هم‌زمان حداقل یک ادمین فعال باقی می‌ماند",
      activeAfterConcurrent >= 1,
      activeAfterConcurrent
    );
    check(
      "Audit غیرفعال‌سازی فقط یک رکورد برای درخواست موفق ثبت شد",
      (await auditCount("ADMIN_DEACTIVATED")) === deactivationAuditBefore + 1
    );

    // دو درخواست هم‌زمان حذف: C و D
    await db.user.updateMany({ where: { role: "ADMIN" }, data: { isActive: false } });
    const adminC = await makeUser("conc-c", "ADMIN");
    const adminD = await makeUser("conc-d", "ADMIN");
    const deleteAuditBeforeConcurrent = await auditCount("ADMIN_DELETED");
    const concurrentDelete = await Promise.all([
      managers.deleteAdminManager({
        actor: { id: adminC.id, role: "ADMIN", isActive: true },
        id: adminD.id,
      }),
      managers.deleteAdminManager({
        actor: { id: adminD.id, role: "ADMIN", isActive: true },
        id: adminC.id,
      }),
    ]);
    const deleteSuccesses = concurrentDelete.filter((result) => result.ok).length;
    const surviving = await db.user.findMany({
      where: { id: { in: [adminC.id, adminD.id] } },
      select: { id: true, isActive: true },
    });
    check(
      "حذف هم‌زمان دو ادمین: فقط یکی موفق می‌شود",
      deleteSuccesses === 1,
      concurrentDelete
    );
    check(
      "پس از حذف هم‌زمان حداقل یک ادمین (بازمانده) وجود دارد",
      surviving.length === 1,
      surviving
    );
    check(
      "Audit حذف فقط یک رکورد برای درخواست موفق ثبت شد",
      (await auditCount("ADMIN_DELETED")) === deleteAuditBeforeConcurrent + 1
    );

    // آخرین ادمین فعال: غیرفعال‌سازی/حذف خودش ممنوع
    const lastActive = await db.user.findMany({
      where: { role: "ADMIN", isActive: true },
      select: { id: true },
    });
    check("در پایان فقط یک ادمین فعال باقی مانده است", lastActive.length === 1, lastActive);
    if (lastActive.length === 1) {
      const lastId = lastActive[0]!.id;
      const lastActor = { id: lastId, role: "ADMIN", isActive: true };
      const lastDeactivate = await managers.setAdminManagerActive({
        actor: lastActor,
        id: lastId,
        isActive: false,
        expectedIsActive: true,
      });
      const lastDelete = await managers.deleteAdminManager({ actor: lastActor, id: lastId });
      check(
        "آخرین ادمین فعال نمی‌تواند غیرفعال یا حذف شود",
        !lastDeactivate.ok &&
          (lastDeactivate.code === "SELF_DEACTIVATE" || lastDeactivate.code === "LAST_ACTIVE_ADMIN") &&
          !lastDelete.ok &&
          (lastDelete.code === "SELF_DELETE" || lastDelete.code === "LAST_ACTIVE_ADMIN")
      );
      check(
        "آخرین ادمین فعال سالم باقی ماند",
        (await managers.countActiveAdmins()) >= 1 &&
          (await db.user.count({ where: { id: lastId } })) === 1
      );
    }

    // ---------------- ۹) جست‌وجو و صفحه‌بندی سمت سرور ----------------
    const tag = `SearchTag${stamp}`;
    const searchIds: number[] = [];
    for (let i = 1; i <= 12; i += 1) {
      const row = await makeUser(`search-${String(i).padStart(2, "0")}`, "ADMIN", i % 2 === 0);
      await db.user.update({
        where: { id: row.id },
        data: { fullName: `${tag} مورد ${String(i).padStart(2, "0")}` },
      });
      searchIds.push(row.id);
    }

    const page1 = await managers.listAdminManagers({ q: tag, page: 1 });
    const page2 = await managers.listAdminManagers({ q: tag, page: 2 });
    check(
      "جست‌وجوی سمت سرور تعداد درست می‌دهد و فقط ادمین‌ها را برمی‌گرداند",
      page1.total === 12 && page1.page === 1 && page1.totalPages === 2 && page1.rows.length === 10,
      { total: page1.total, rows: page1.rows.length, page: page1.page }
    );
    check("صفحه دوم دو رکورد باقی‌مانده را می‌دهد", page2.rows.length === 2);
    check(
      "رکوردهای دو صفحه تکراری نیستند و کل نتایج را پوشش می‌دهند",
      new Set([...page1.rows, ...page2.rows].map((row) => row.id)).size === 12
    );
    check(
      "خروجی فهرست فقط فیلدهای لازم را دارد (بدون passwordHash)",
      page1.rows.every(
        (row) =>
          Object.keys(row).sort().join(",") === "createdAt,fullName,id,isActive,username"
      )
    );
    const byUsername = await managers.listAdminManagers({
      q: page1.rows[0]!.username,
    });
    check(
      "جست‌وجو بر اساس نام کاربری کار می‌کند",
      byUsername.rows.some((row) => row.id === page1.rows[0]!.id)
    );
    const clamped = await managers.listAdminManagers({ q: tag, page: 9999 });
    check("شماره صفحه بزرگ به آخرین صفحه معتبر محدود می‌شود", clamped.page === 2, clamped.page);
    const noMatch = await managers.listAdminManagers({ q: `no-such-admin-${stamp}` });
    check(
      "جست‌وجوی بدون نتیجه، صفحه اول با صفر رکورد برمی‌گرداند",
      noMatch.total === 0 && noMatch.page === 1 && noMatch.rows.length === 0
    );
    const teacherSearch = await managers.listAdminManagers({ q: teacher.username });
    check(
      "فهرست ادمین‌ها هرگز مدرس یا هنرجو را برنمی‌گرداند",
      teacherSearch.rows.every((row) => row.id !== teacher.id && row.id !== student.id)
    );

    // ---------------- ۱۰) CSRF و اکشن بدون نشست ----------------
    check(
      "Origin متفاوت (CSRF) رد می‌شود",
      isSameOriginHeaders("https://evil.example", "localhost:3100") === false
    );
    check(
      "Origin هم‌مبدا پذیرفته می‌شود",
      isSameOriginHeaders("http://localhost:3100", "localhost:3100") === true
    );
    check("درخواست بدون Origin مجاز است", isSameOriginHeaders(null, "localhost:3100") === true);
    check("Origin نامعتبر رد می‌شود", isSameOriginHeaders("not-a-url", "localhost:3100") === false);

    const blockedCreate = await actions.createAdminAction(null, new FormData());
    check(
      "اکشن ایجاد بدون نشست/درخواست معتبر مسدود است",
      Boolean(blockedCreate.error) && !blockedCreate.success
    );

    // ---------------- ۱۱) Audit Log بدون اطلاعات محرمانه ----------------
    const adminAudits = await db.auditLog.findMany({
      where: { action: { startsWith: "ADMIN_" } },
      select: { action: true, details: true },
    });
    check(
      "رکوردهای Audit مدیریت ادمین‌ها وجود دارند",
      adminAudits.length > 0 &&
        ["ADMIN_CREATED", "ADMIN_UPDATED", "ADMIN_ACTIVATED", "ADMIN_DEACTIVATED", "ADMIN_DELETED"].every(
          (action) => adminAudits.some((row) => row.action === action)
        ),
      [...new Set(adminAudits.map((row) => row.action))]
    );
    check(
      "هیچ Audit Logی رمز، هش Argon2 یا فیلد password ندارد",
      adminAudits.every(
        (row) =>
          !row.details.includes("$argon2") &&
          !row.details.toLowerCase().includes("password") &&
          testPasswords.every((password) => !row.details.includes(password))
      )
    );
  } finally {
    await db.authSession
      .deleteMany({ where: { userId: { in: createdUserIds } } })
      .catch(() => undefined);
    await db.auditLog
      .deleteMany({
        where: {
          OR: [
            { entityType: "User", entityId: { in: createdUserIds } },
            { action: { startsWith: "ADMIN_" }, actorId: { in: createdUserIds } },
          ],
        },
      })
      .catch(() => undefined);
    await db.user
      .deleteMany({ where: { id: { in: createdUserIds } } })
      .catch(() => undefined);
    await db.$disconnect();
    await fs.rm(tmpDb, { force: true }).catch(() => undefined);
    await fs.rm(`${tmpDb}-journal`, { force: true }).catch(() => undefined);
  }

  console.log(`\nنتیجه: ${pass} قبول، ${fail} رد`);
  if (fail > 0) {
    console.log("موارد ردشده:", failures.join(" | "));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
