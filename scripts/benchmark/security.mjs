/**
 * Section 8 — security behavior under load (authorized, read-only probing).
 *
 * Verifies: authentication gates, role separation, IDOR protection, CSRF origin checks,
 * server-side validation, error information leakage, inactive accounts, and that
 * authorization remains correct when many identical requests arrive simultaneously.
 *
 * Session rows are created ONLY for benchmark test accounts in the isolated copy and
 * are removed at the end.
 */
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "./lib/client.mjs";
import { RESULTS_ROOT, ensureDir, num, parseArgs } from "./lib/util.mjs";

const args = parseArgs();
const BASE = String(args.base ?? "http://127.0.0.1:3311");
const OUT = ensureDir(path.resolve(args.out ?? path.join(RESULTS_ROOT, "security")));
const client = createClient({ baseUrl: BASE, maxSockets: 64, timeoutMs: 20000 });
const db = new PrismaClient();
const created = [];

const results = [];
function record(group, name, expected, actual, detail) {
  const expectedList = Array.isArray(expected) ? expected : [expected];
  const ok = expectedList.includes(actual);
  results.push({ group, name, expected: expectedList.join("|"), actual, ok, detail: detail ?? "" });
  console.log(`${ok ? "PASS" : "FAIL"} [${group}] ${name.padEnd(46)} ${actual} (want ${expectedList.join("|")})`);
}

async function req(spec, expected, group, name) {
  const res = await client.request(spec);
  record(group, name, expected, res.status, res.location ?? "");
  return res;
}

async function makeSession(userId) {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await db.authSession.create({
    data: { userId, tokenHash, expiresAt: new Date(Date.now() + 3600_000) },
  });
  created.push(tokenHash);
  return `inova_session=${token}`;
}

function multipart(fields) {
  const boundary = `----inovaBench${randomBytes(6).toString("hex")}`;
  let body = "";
  for (const [key, value] of Object.entries(fields)) {
    body += `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`;
  }
  body += `--${boundary}--\r\n`;
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

async function burst(count, makeSpec, expected) {
  const responses = await Promise.all(Array.from({ length: count }, (_, i) => client.request(makeSpec(i))));
  const statuses = responses.reduce((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});
  const ok = Object.keys(statuses).every((s) => expected.includes(Number(s)));
  results.push({
    group: "concurrency",
    name: `${count} concurrent requests -> ${expected.join("|")}`,
    expected: expected.join("|"),
    actual: JSON.stringify(statuses),
    ok,
    detail: "",
  });
  console.log(`${ok ? "PASS" : "FAIL"} [concurrency] ${count} requests expected ${expected.join("|")} got ${JSON.stringify(statuses)}`);
  return { statuses, ok };
}

async function main() {
  const student1 = await db.user.findUniqueOrThrow({ where: { username: "bench.student0001" } });
  const student2 = await db.user.findUniqueOrThrow({ where: { username: "bench.student0002" } });
  const admin = await db.user.findUniqueOrThrow({ where: { username: "bench.admin" } });
  const teacher1 = await db.user.findUniqueOrThrow({ where: { username: "bench.teacher01" } });
  const inactive = await db.user.findUniqueOrThrow({ where: { username: "bench.inactive" } });

  const s1Courses = (await db.courseEnrollment.findMany({ where: { studentId: student1.id }, select: { courseId: true } })).map((e) => e.courseId);
  const s2Courses = (await db.courseEnrollment.findMany({ where: { studentId: student2.id }, select: { courseId: true } })).map((e) => e.courseId);
  const foreignCourse = s1Courses.find((id) => !s2Courses.includes(id));
  const foreignSession = (await db.session.findFirst({ where: { courseId: foreignCourse }, select: { id: true } }))?.id;
  const foreignAssignment = (await db.assignment.findFirst({ where: { courseId: foreignCourse }, select: { id: true } }))?.id;
  const foreignMaterial = (
    await db.material.findFirst({ where: { type: "FILE", session: { courseId: foreignCourse } }, select: { id: true } })
  )?.id;
  const s1Ticket = (await db.ticket.findFirst({ where: { studentId: student1.id }, select: { id: true } }))?.id;
  const t1Courses = (await db.teacherCourse.findMany({ where: { teacherId: teacher1.id }, select: { courseId: true } })).map((t) => t.courseId);
  const foreignTeacherCourse = (await db.course.findFirst({ where: { id: { notIn: t1Courses } }, select: { id: true } }))?.id;

  const cookie1 = await makeSession(student1.id);
  const cookie2 = await makeSession(student2.id);
  const cookieAdmin = await makeSession(admin.id);
  const cookieTeacher = await makeSession(teacher1.id);
  const cookieInactive = await makeSession(inactive.id);

  // ---------------- A. authentication gates ----------------
  await req({ path: "/dashboard" }, [307, 302], "auth", "anonymous /dashboard redirects to login");
  const loginRedirect = await client.request({ path: "/dashboard" });
  record("auth", "anonymous redirect target is /login", "yes", loginRedirect.location?.includes("/login") ? "yes" : "no");
  await req({ path: "/admin" }, [307, 302], "auth", "anonymous /admin redirects");
  await req({ path: "/api/notifications" }, 401, "auth", "anonymous notifications API -> 401");
  if (foreignMaterial) await req({ path: `/api/files/${foreignMaterial}` }, 401, "auth", "anonymous file download -> 401");
  await req({ path: "/api/assignments", method: "POST", body: "{}" }, 401, "auth", "anonymous assignment create -> 401");
  await req({ path: "/api/competitions", method: "POST", body: "{}" }, 401, "auth", "anonymous competition create -> 401");

  // ---------------- B. role separation ----------------
  const studentToAdmin = await req({ path: "/admin", cookie: cookie1 }, [307, 302], "role", "student -> /admin redirected");
  record("role", "student redirected to /dashboard", "/dashboard", studentToAdmin.location?.includes("/dashboard") ? "/dashboard" : String(studentToAdmin.location));
  await req({ path: "/teacher", cookie: cookie1 }, [307, 302], "role", "student -> /teacher redirected");
  await req({ path: "/admin", cookie: cookieTeacher }, [307, 302], "role", "teacher -> /admin redirected");
  await req({ path: "/dashboard", cookie: cookieAdmin }, [307, 302], "role", "admin -> student dashboard redirected");
  await req(
    { path: "/api/assignments", method: "POST", cookie: cookie1, body: "{}", headers: { origin: BASE } },
    403,
    "role",
    "student cannot create assignment -> 403"
  );
  await req(
    { path: "/api/competitions", method: "POST", cookie: cookie1, body: "{}", headers: { origin: BASE } },
    403,
    "role",
    "student cannot create competition -> 403"
  );
  if (foreignTeacherCourse) {
    const form = multipart({ courseId: foreignTeacherCourse, title: "x", maxScore: "20" });
    await req(
      {
        path: "/api/assignments",
        method: "POST",
        cookie: cookieTeacher,
        body: form.body,
        headers: { "content-type": form.contentType, origin: BASE },
      },
      403,
      "role",
      "teacher cannot manage a course not assigned -> 403"
    );
  }

  // ---------------- C. IDOR / horizontal access ----------------
  if (foreignCourse) {
    await req({ path: `/dashboard/courses/${foreignCourse}`, cookie: cookie2 }, 404, "idor", "foreign course page -> 404");
  }
  if (foreignSession) {
    await req({ path: `/dashboard/sessions/${foreignSession}`, cookie: cookie2 }, 404, "idor", "foreign session page -> 404");
  }
  if (foreignAssignment) {
    await req({ path: `/dashboard/assignments/${foreignAssignment}`, cookie: cookie2 }, 404, "idor", "foreign assignment -> 404");
  }
  if (foreignMaterial) {
    await req({ path: `/api/files/${foreignMaterial}`, cookie: cookie2 }, 403, "idor", "foreign material file -> 403");
  }
  if (s1Ticket) {
    await req({ path: `/dashboard/tickets/${s1Ticket}`, cookie: cookie2 }, 404, "idor", "other student's ticket -> 404");
    // POST is the only method on this endpoint; a foreign student must be refused.
    const reply = multipart({ messageBody: "benchmark probe" });
    await req(
      {
        path: `/api/tickets/${s1Ticket}/messages`,
        method: "POST",
        cookie: cookie2,
        body: reply.body,
        headers: { "content-type": reply.contentType, origin: BASE },
      },
      403,
      "idor",
      "other student's ticket reply -> 403"
    );
  }

  // ---------------- D. CSRF + validation ----------------
  await req(
    {
      path: "/api/notifications",
      method: "POST",
      cookie: cookie1,
      body: JSON.stringify({ all: true }),
      headers: { "content-type": "application/json", origin: "https://evil.example" },
    },
    403,
    "csrf",
    "foreign Origin write rejected -> 403"
  );
  await req(
    {
      path: "/api/notifications",
      method: "POST",
      cookie: cookie1,
      body: "not-json",
      headers: { "content-type": "application/json", origin: BASE },
    },
    400,
    "validation",
    "malformed JSON -> 400"
  );
  await req(
    {
      path: "/api/notifications",
      method: "POST",
      cookie: cookie1,
      body: JSON.stringify({ id: -1 }),
      headers: { "content-type": "application/json", origin: BASE },
    },
    400,
    "validation",
    "invalid notification id -> 400"
  );
  const emptyTicket = multipart({ courseId: "", subject: "" });
  await req(
    {
      path: "/api/tickets",
      method: "POST",
      cookie: cookie1,
      body: emptyTicket.body,
      headers: { "content-type": emptyTicket.contentType, origin: BASE },
    },
    400,
    "validation",
    "ticket with missing fields -> 400"
  );
  await req({ path: "/api/files/abc", cookie: cookie1 }, 400, "validation", "non-numeric file id -> 400");

  // ---------------- E. error information leakage ----------------
  const notFound = await client.request({ path: "/api/files/999999", cookie: cookie1 });
  record("leakage", "missing file -> 404", 404, notFound.status);
  const bodyText = await client.request({ path: "/api/files/999999", cookie: cookie1 });
  record(
    "leakage",
    "404 body has no stack/prisma/path leakage",
    "clean",
    /at |\.ts:|prisma|node_modules|SELECT |stack/i.test(JSON.stringify(bodyText))
      ? "leaky"
      : "clean"
  );
  const page404 = await client.request({ path: "/dashboard/courses/999999", cookie: cookie1 });
  record("leakage", "unknown course page -> 404", 404, page404.status);

  // ---------------- F. inactive account ----------------
  await req({ path: "/dashboard", cookie: cookieInactive }, [307, 302], "inactive", "inactive account session -> login");
  await req({ path: "/api/notifications", cookie: cookieInactive }, 401, "inactive", "inactive account API -> 401");

  // ---------------- G. authorization under concurrency ----------------
  await burst(num(args.burst, 120), () => ({ path: "/dashboard" }), [307, 302]);
  await burst(num(args.burst, 120), () => ({ path: "/api/notifications" }), [401]);
  if (foreignCourse) {
    await burst(num(args.burst, 80), () => ({ path: `/dashboard/courses/${foreignCourse}`, cookie: cookie2 }), [404]);
  }
  await burst(num(args.burst, 120), () => ({ path: "/api/notifications", cookie: cookie1 }), [200]);
  await burst(
    num(args.burst, 80),
    () => ({
      path: "/api/notifications",
      method: "POST",
      cookie: cookie1,
      body: JSON.stringify({ all: true }),
      headers: { "content-type": "application/json", origin: "https://evil.example" },
    }),
    [403]
  );

  const failures = results.filter((r) => !r.ok);
  writeFileSync(
    path.join(OUT, "security.json"),
    JSON.stringify(
      {
        baseUrl: BASE,
        checkedAt: new Date().toISOString(),
        checks: results.length,
        failures: failures.length,
        results,
      },
      null,
      2
    )
  );
  console.log(`\n[security] ${results.length - failures.length}/${results.length} checks passed`);

  await db.authSession.deleteMany({ where: { tokenHash: { in: created } } });
  await db.$disconnect();
  client.destroy();
  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error("[security] FAILED", error);
  try {
    await db.authSession.deleteMany({ where: { tokenHash: { in: created } } });
  } catch {}
  await db.$disconnect();
  process.exit(1);
});
