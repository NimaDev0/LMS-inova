/**
 * UPDATE 11 — Synthetic (Mode A) or anonymized-copy (Mode B) benchmark dataset.
 *
 * Safety rules enforced in code:
 *  - Refuses to run unless the resolved database path is inside benchmark-results/update-11.
 *  - Never connects to prisma/dev.db of the application.
 *  - Test users are prefixed `bench.` and use one shared throwaway password.
 *  - Sessions are written only to the isolated copy, and only for test accounts.
 *
 * Usage:
 *   node scripts/benchmark/seed.mjs --students 2100 --courses 20 --out <results dir>
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { RESULTS_ROOT, ensureDir, num, parseArgs, rng } from "./lib/util.mjs";

const require = createRequire(import.meta.url);
require("@prisma/client"); // resolve from the app, keeps prisma engines together

const args = parseArgs();
const STUDENTS = num(args.students, 2100);
const COURSES = num(args.courses, 20);
const TEACHERS = 4;
const SESSIONS_PER_COURSE = num(args.sessions, 12);
const ASSIGNMENTS_PER_COURSE = num(args.assignments, 4);
const ATTENDANCE_PER_COURSE = num(args["attendance-sessions"], 8);
const NOTIFICATIONS_PER_STUDENT = num(args.notifications, 15);
const OUT = path.resolve(args.out ?? path.join(RESULTS_ROOT, "dataset"));
const STORAGE = path.resolve(args.storage ?? path.join(RESULTS_ROOT, "storage"));
const TEST_PASSWORD = "Bench!Pass2026";
const BATCH = 2000;

const dbUrl = process.env.DATABASE_URL ?? "";
const resolved = dbUrl.replace(/^file:/, "").replace(/\\/g, "/");
const normalized = path.resolve(resolved.includes(":") ? resolved : path.join(process.cwd(), "prisma", resolved));
if (!normalized.includes("benchmark-results")) {
  console.error(`REFUSED: DATABASE_URL does not point inside benchmark-results (${normalized})`);
  process.exit(3);
}

const db = new PrismaClient();
const random = rng(20261111);
const now = Date.now();
const DAY = 86400000;

function monthKey(date) {
  return date.toISOString().slice(0, 7);
}

async function createManyChunked(model, data, label) {
  let inserted = 0;
  for (let i = 0; i < data.length; i += BATCH) {
    const chunk = data.slice(i, i + BATCH);
    await model.createMany({ data: chunk });
    inserted += chunk.length;
  }
  if (data.length) console.log(`  ${label}: ${inserted}`);
  return inserted;
}

function tokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

function pickRandom(list) {
  return list[Math.floor(random() * list.length)];
}

async function main() {
  const startedAt = Date.now();
  await mkdir(OUT, { recursive: true });
  await mkdir(STORAGE, { recursive: true });
  console.log(`[seed] database: ${normalized}`);
  console.log(`[seed] synthetic students: ${STUDENTS}, courses: ${COURSES}`);

  // Faster bulk load on the throwaway copy. Not persisted in the database file:
  // journal_mode stays the app default (DELETE) so the load test measures reality.
  await db.$executeRawUnsafe("PRAGMA synchronous=OFF");

  // ---- clean only harness rows (safe on a dedicated copy) -------------------
  const benchUsers = await db.user.findMany({
    where: { username: { startsWith: "bench." } },
    select: { id: true },
  });
  const benchIds = benchUsers.map((u) => u.id);
  if (benchIds.length) {
    console.log(`[seed] removing ${benchIds.length} previous harness users (cascade)`);
    await db.user.deleteMany({ where: { id: { in: benchIds } } });
  }

  // ---- users ---------------------------------------------------------------
  const passwordHash = await hash(TEST_PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  await db.user.createMany({
    data: [
      {
        fullName: "مدیر آزمایشی بنچمارک",
        username: "bench.admin",
        passwordHash,
        role: "ADMIN",
        isActive: true,
      },
    ],
  });

  const teacherUsers = Array.from({ length: TEACHERS }, (_, i) => ({
    fullName: `مدرس آزمایشی ${i + 1}`,
    username: `bench.teacher${String(i + 1).padStart(2, "0")}`,
    passwordHash,
    role: "TEACHER",
    isActive: true,
  }));
  await db.user.createMany({ data: teacherUsers });

  const studentUsers = Array.from({ length: STUDENTS }, (_, i) => ({
    fullName: `هنرجوی آزمایشی ${String(i + 1).padStart(4, "0")}`,
    username: `bench.student${String(i + 1).padStart(4, "0")}`,
    passwordHash,
    role: "STUDENT",
    isActive: true,
    phone: null,
    nationalId: null,
  }));
  await createManyChunked(db.user, studentUsers, "students");

  await db.user.createMany({
    data: [
      {
        fullName: "هنرجوی غیرفعال آزمایشی",
        username: "bench.inactive",
        passwordHash,
        role: "STUDENT",
        isActive: false,
      },
    ],
  });

  const teachers = await db.user.findMany({
    where: { username: { startsWith: "bench.teacher" } },
    orderBy: { id: "asc" },
    select: { id: true, fullName: true },
  });
  const students = await db.user.findMany({
    where: { username: { startsWith: "bench.student" } },
    orderBy: { id: "asc" },
    select: { id: true, fullName: true, username: true },
  });
  const admin = await db.user.findFirst({ where: { username: "bench.admin" } });

  // ---- courses -------------------------------------------------------------
  const courseRows = Array.from({ length: COURSES }, (_, i) => ({
    title: `دوره آزمایشی ${i + 1} — ${["پایتون", "داده‌کاوی", "یادگیری ماشین", "طراحی سایت", "شبکه"][i % 5]}`,
    description: `دوره آزمایشی شماره ${i + 1} برای سنجش بار سامانه؛ داده ساختگی است.`,
    isActive: true,
    createdAt: new Date(now - (COURSES - i) * DAY),
    updatedAt: new Date(now - (COURSES - i) * DAY),
  }));
  await createManyChunked(db.course, courseRows, "courses");

  const courses = await db.course.findMany({
    where: { title: { startsWith: "دوره آزمایشی" } },
    orderBy: { id: "asc" },
    select: { id: true, title: true },
  });

  await createManyChunked(
    db.teacherCourse,
    courses.map((course, i) => ({
      teacherId: teachers[i % teachers.length].id,
      courseId: course.id,
    })),
    "teacher courses"
  );

  // ---- enrollments: each student gets 3 courses ----------------------------
  const enrollments = [];
  students.forEach((student, index) => {
    for (let k = 0; k < 3; k += 1) {
      enrollments.push({
        studentId: student.id,
        courseId: courses[(index + k) % courses.length].id,
      });
    }
  });
  await createManyChunked(db.courseEnrollment, enrollments, "enrollments");

  // ---- sessions + materials ----------------------------------------------
  const sessionRows = [];
  for (const course of courses) {
    for (let s = 1; s <= SESSIONS_PER_COURSE; s += 1) {
      sessionRows.push({
        courseId: course.id,
        title: `جلسه ${s} — محتوای آزمایشی`,
        description: "جلسه آزمایشی برای سنجش بار؛ محتوای واقعی ندارد.",
        sortOrder: s,
        createdById: (teachers[courses.indexOf(course) % teachers.length] ?? teachers[0]).id,
      });
    }
  }
  await createManyChunked(db.session, sessionRows, "sessions");

  const sessions = await db.session.findMany({
    where: { course: { title: { startsWith: "دوره آزمایشی" } } },
    orderBy: { id: "asc" },
    select: { id: true, courseId: true, sortOrder: true },
  });

  // A small, valid test file set (kept deliberately small: no large downloads).
  const pdfBody = Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n${"x".repeat(48 * 1024)}`
  );
  const pngBody = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64"
  );

  const materialRows = [];
  for (const session of sessions) {
    const dir = path.join(
      STORAGE,
      "uploads",
      "bench",
      `course-${session.courseId}`,
      `session-${session.id}`
    );
    await mkdir(dir, { recursive: true });
    const pdfKey = path
      .join("uploads", "bench", `course-${session.courseId}`, `session-${session.id}`, "handout.pdf")
      .replace(/\\/g, "/");
    const pngKey = path
      .join("uploads", "bench", `course-${session.courseId}`, `session-${session.id}`, "slide.png")
      .replace(/\\/g, "/");
    await writeFile(path.join(STORAGE, pdfKey), pdfBody);
    await writeFile(path.join(STORAGE, pngKey), pngBody);

    materialRows.push({
      sessionId: session.id,
      title: `جزوه جلسه ${session.sortOrder}`,
      description: "فایل آزمایشی",
      type: "FILE",
      filePath: pdfKey,
      originalFileName: "handout.pdf",
      fileSize: pdfBody.length,
      mimeType: "application/pdf",
      createdById: admin?.id ?? null,
    });
    materialRows.push({
      sessionId: session.id,
      title: `اسلاید جلسه ${session.sortOrder}`,
      description: "تصویر آزمایشی",
      type: "FILE",
      filePath: pngKey,
      originalFileName: "slide.png",
      fileSize: pngBody.length,
      mimeType: "image/png",
      createdById: admin?.id ?? null,
    });
    materialRows.push({
      sessionId: session.id,
      title: `ویدیوی جلسه ${session.sortOrder}`,
      type: "VIDEO_LINK",
      externalUrl: "https://example.invalid/video",
      createdById: admin?.id ?? null,
    });
  }
  await createManyChunked(db.material, materialRows, "materials");

  // ---- assignments + submissions + evaluations + scores -------------------
  const assignmentRows = [];
  for (const course of courses) {
    for (let a = 0; a < ASSIGNMENTS_PER_COURSE; a += 1) {
      const open = a < 2;
      assignmentRows.push({
        courseId: course.id,
        title: `تکلیف آزمایشی ${a + 1} دوره ${course.id}`,
        description: "تکلیف ساختگی برای سنجش عملکرد فهرست و جزئیات تکلیف.",
        maxScore: 20,
        publishedAt: new Date(now - 10 * DAY),
        dueAt: new Date(now + (open ? 5 : -3) * DAY),
        allowLate: false,
        audienceAll: true,
        isActive: true,
        isArchived: false,
        createdById: admin?.id ?? null,
      });
    }
  }
  await createManyChunked(db.assignment, assignmentRows, "assignments");

  const assignments = await db.assignment.findMany({
    where: { title: { startsWith: "تکلیف آزمایشی" } },
    orderBy: { id: "asc" },
    select: { id: true, courseId: true, maxScore: true },
  });
  const assignmentsByCourse = new Map();
  for (const a of assignments) {
    if (!assignmentsByCourse.has(a.courseId)) assignmentsByCourse.set(a.courseId, []);
    assignmentsByCourse.get(a.courseId).push(a);
  }
  const enrollmentsByCourse = new Map();
  for (const e of enrollments) {
    if (!enrollmentsByCourse.has(e.courseId)) enrollmentsByCourse.set(e.courseId, []);
    enrollmentsByCourse.get(e.courseId).push(e.studentId);
  }

  const submissionRows = [];
  for (const student of students) {
    const courseIds = enrollments
      .filter((e) => e.studentId === student.id)
      .map((e) => e.courseId);
    for (const courseId of courseIds.slice(0, 2)) {
      const courseAssignments = (assignmentsByCourse.get(courseId) ?? []).slice(0, 2);
      for (const assignment of courseAssignments) {
        if (random() > 0.65) continue;
        const roll = random();
        submissionRows.push({
          assignmentId: assignment.id,
          studentId: student.id,
          status: roll < 0.6 ? "EVALUATED" : roll < 0.9 ? "SUBMITTED" : "NEEDS_REVISION",
          firstSubmittedAt: new Date(now - 8 * DAY),
          lastSubmittedAt: new Date(now - 8 * DAY),
          firstVersionAt: new Date(now - 8 * DAY),
          createdAt: new Date(now - 8 * DAY),
          updatedAt: new Date(now - 8 * DAY),
          _maxScore: assignment.maxScore,
          _courseId: courseId,
        });
      }
    }
  }
  const submissionCreateData = submissionRows.map(({ _maxScore, _courseId, ...row }) => row);
  await createManyChunked(db.submission, submissionCreateData, "submissions");

  const storedSubmissions = await db.submission.findMany({
    where: { studentId: { in: students.map((s) => s.id) } },
    select: { id: true, assignmentId: true, studentId: true, status: true },
  });

  const versionRows = storedSubmissions.map((s) => ({
    submissionId: s.id,
    versionNo: 1,
    note: "پاسخ آزمایشی",
    submittedAt: new Date(now - 8 * DAY),
    isLate: false,
    submittedById: s.studentId,
  }));
  await createManyChunked(db.submissionVersion, versionRows, "submission versions");

  const versions = await db.submissionVersion.findMany({
    where: { submission: { studentId: { in: students.map((s) => s.id) } } },
    select: { id: true, submissionId: true },
  });
  const versionBySubmission = new Map(versions.map((v) => [v.submissionId, v.id]));

  const evaluated = storedSubmissions.filter((s) => s.status === "EVALUATED");
  const evaluationRows = evaluated.map((s) => {
    const assignment = assignments.find((a) => a.id === s.assignmentId);
    return {
      submissionId: s.id,
      versionId: versionBySubmission.get(s.id),
      score: Math.round(random() * (assignment?.maxScore ?? 20) * 10) / 10,
      maxScore: assignment?.maxScore ?? 20,
      feedback: "بازخورد آزمایشی مدرس.",
      decision: "APPROVED",
      evaluatorId: teachers[0]?.id ?? null,
      evaluatorName: "مدرس آزمایشی ۱",
      evaluatedAt: new Date(now - 6 * DAY),
    };
  });
  await createManyChunked(db.submissionEvaluation, evaluationRows, "evaluations");

  const assignmentById = new Map(assignments.map((a) => [a.id, a]));
  const scoreRows = evaluated.map((s) => {
    const assignment = assignmentById.get(s.assignmentId);
    const evaluatedAt = new Date(now - 6 * DAY);
    return {
      studentId: s.studentId,
      courseId: assignment?.courseId ?? courses[0].id,
      assignmentId: s.assignmentId,
      submissionId: s.id,
      score: Math.round(random() * (assignment?.maxScore ?? 20) * 10) / 10,
      maxScore: assignment?.maxScore ?? 20,
      monthKey: random() < 0.6 ? monthKey(evaluatedAt) : monthKey(new Date(now - 45 * DAY)),
      submittedAt: new Date(now - 8 * DAY),
      evaluatedAt,
      isActive: true,
      createdAt: new Date(now - 8 * DAY),
      updatedAt: evaluatedAt,
    };
  });
  await createManyChunked(db.studentScore, scoreRows, "student scores");

  // ---- attendance ----------------------------------------------------------
  const attendanceRows = [];
  for (const course of courses) {
    const enrolled = enrollmentsByCourse.get(course.id) ?? [];
    for (let i = 0; i < ATTENDANCE_PER_COURSE; i += 1) {
      attendanceRows.push({
        courseId: course.id,
        sessionIndex: i,
        startedAt: new Date(now - (20 - i) * DAY),
        endedAt: new Date(now - (20 - i) * DAY + 90 * 60000),
      });
    }
  }
  // One attendance session per real session, only the first N sessions of each course.
  const attendanceCreate = [];
  for (const row of attendanceRows) {
    const session = sessions.find(
      (s) => s.courseId === row.courseId && s.sortOrder === row.sessionIndex + 1
    );
    if (!session) continue;
    attendanceCreate.push({
      sessionId: session.id,
      courseId: row.courseId,
      status: "COMPLETED",
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      endMode: "MANUAL",
      durationMinutes: 90,
      expiresAt: row.endedAt,
      startedById: teachers[0]?.id ?? null,
      endedById: teachers[0]?.id ?? null,
    });
  }
  await createManyChunked(db.attendanceSession, attendanceCreate, "attendance sessions");

  const storedAttendance = await db.attendanceSession.findMany({
    where: { course: { title: { startsWith: "دوره آزمایشی" } } },
    select: { id: true, courseId: true },
  });
  const statuses = ["PRESENT", "PRESENT", "PRESENT", "LATE", "ABSENT", "EXCUSED", "UNRECORDED"];
  const attendanceRecords = [];
  for (const session of storedAttendance) {
    const enrolled = enrollmentsByCourse.get(session.courseId) ?? [];
    for (const studentId of enrolled) {
      const status = statuses[Math.floor(random() * statuses.length)];
      attendanceRecords.push({
        attendanceSessionId: session.id,
        studentId,
        courseId: session.courseId,
        status,
        source: status === "UNRECORDED" ? null : "MANUAL",
        recordedAt: status === "UNRECORDED" ? null : new Date(now - 5 * DAY),
        recordedById: status === "UNRECORDED" ? null : teachers[0]?.id ?? null,
      });
    }
  }
  await createManyChunked(db.attendanceRecord, attendanceRecords, "attendance records");

  // ---- notifications -------------------------------------------------------
  const notificationRows = [];
  for (const student of students) {
    for (let i = 0; i < NOTIFICATIONS_PER_STUDENT; i += 1) {
      notificationRows.push({
        userId: student.id,
        type: "GENERAL",
        title: `اعلان آزمایشی ${i + 1}`,
        body: "متن اعلان ساختگی برای سنجش بار بخش اعلان‌ها.",
        href: "/dashboard/notifications",
        isRead: i % 3 === 0,
        readAt: i % 3 === 0 ? new Date(now - i * 3600000) : null,
        createdAt: new Date(now - i * 6 * 3600000),
      });
    }
  }
  await createManyChunked(db.notification, notificationRows, "notifications");

  // ---- tickets (support conversations) ------------------------------------
  const ticketStudents = students.filter((_, i) => i % 10 === 0);
  const ticketRows = [];
  for (const student of ticketStudents) {
    const courseId = enrollments.find((e) => e.studentId === student.id)?.courseId;
    if (!courseId) continue;
    const teacher = teachers[courses.findIndex((c) => c.id === courseId) % teachers.length];
    ticketRows.push({
      studentId: student.id,
      courseId,
      teacherId: teacher?.id ?? null,
      subject: `پرسش آزمایشی دوره ${courseId}`,
      status: random() < 0.4 ? "ANSWERED" : "OPEN",
      createdAt: new Date(now - 4 * DAY),
      updatedAt: new Date(now - 2 * DAY),
    });
  }
  await createManyChunked(db.ticket, ticketRows, "tickets");

  const storedTickets = await db.ticket.findMany({
    where: { subject: { startsWith: "پرسش آزمایشی" } },
    select: { id: true, studentId: true, teacherId: true },
  });
  const messageRows = [];
  for (const ticket of storedTickets) {
    const student = students.find((s) => s.id === ticket.studentId);
    const teacher = teachers.find((t) => t.id === ticket.teacherId);
    messageRows.push({
      ticketId: ticket.id,
      senderId: ticket.studentId,
      senderName: student?.fullName ?? "هنرجو",
      senderRole: "STUDENT",
      messageBody: "سلام، درباره این دوره سؤال داشتم.",
      createdAt: new Date(now - 4 * DAY),
    });
    messageRows.push({
      ticketId: ticket.id,
      senderId: ticket.teacherId,
      senderName: teacher?.fullName ?? "مدرس",
      senderRole: "TEACHER",
      messageBody: "سلام، بفرمایید.",
      createdAt: new Date(now - 3 * DAY),
    });
    messageRows.push({
      ticketId: ticket.id,
      senderId: ticket.studentId,
      senderName: student?.fullName ?? "هنرجو",
      senderRole: "STUDENT",
      messageBody: "ممنون از پاسخ شما.",
      createdAt: new Date(now - 2 * DAY),
    });
  }
  await createManyChunked(db.ticketMessage, messageRows, "ticket messages");

  // ---- competitions --------------------------------------------------------
  const competitionRows = [
    {
      title: "مسابقه سراسری فعال ۱",
      audienceType: "GLOBAL",
      courseId: null,
      startsAt: new Date(now - 2 * DAY),
      endsAt: new Date(now + 5 * DAY),
      status: "SCHEDULED",
    },
    {
      title: "مسابقه سراسری فعال ۲",
      audienceType: "GLOBAL",
      courseId: null,
      startsAt: new Date(now - 1 * DAY),
      endsAt: new Date(now + 3 * DAY),
      status: "SCHEDULED",
    },
    {
      title: "مسابقه سراسری پایان‌یافته",
      audienceType: "GLOBAL",
      courseId: null,
      startsAt: new Date(now - 20 * DAY),
      endsAt: new Date(now - 10 * DAY),
      status: "COMPLETED",
    },
    {
      title: "مسابقه دوره ۱ فعال",
      audienceType: "COURSE",
      courseId: courses[0].id,
      startsAt: new Date(now - 1 * DAY),
      endsAt: new Date(now + 4 * DAY),
      status: "SCHEDULED",
    },
    {
      title: "مسابقه دوره ۲ پایان‌یافته",
      audienceType: "COURSE",
      courseId: courses[1].id,
      startsAt: new Date(now - 25 * DAY),
      endsAt: new Date(now - 15 * DAY),
      status: "COMPLETED",
    },
    {
      title: "مسابقه آینده سراسری",
      audienceType: "GLOBAL",
      courseId: null,
      startsAt: new Date(now + 6 * DAY),
      endsAt: new Date(now + 12 * DAY),
      status: "SCHEDULED",
    },
  ].map((c) => ({
    ...c,
    description: "مسابقه ساختگی برای سنجش بار بخش مسابقات.",
    rules: "قوانین آزمایشی.",
    organizerId: admin?.id ?? null,
    organizerName: "مدیر آزمایشی بنچمارک",
    organizerRole: "ADMIN",
    isActive: true,
    isArchived: false,
    publishedAt: new Date(now - 30 * DAY),
    maxFileSizeMb: 5,
    allowedExtensions: "zip,pdf,png",
    maxScore: 100,
    gamificationEnabled: false,
    createdById: admin?.id ?? null,
  }));
  await createManyChunked(db.competition, competitionRows, "competitions");

  const competitions = await db.competition.findMany({
    where: { title: { startsWith: "مسابقه" } },
    orderBy: { id: "asc" },
    select: { id: true, title: true, courseId: true, audienceType: true, endsAt: true },
  });
  const completedCompetitions = competitions.filter((c) => c.title.includes("پایان‌یافته"));

  const participantRows = [];
  for (const competition of completedCompetitions) {
    const audience = competition.courseId
      ? (enrollmentsByCourse.get(competition.courseId) ?? []).slice(0, 200)
      : students.slice(0, 300).map((s) => s.id);
    for (const studentId of audience) {
      participantRows.push({ competitionId: competition.id, studentId });
    }
  }
  await createManyChunked(db.competitionParticipant, participantRows, "competition participants");

  const competitionSubmissionRows = [];
  for (const competition of completedCompetitions) {
    const audience = competition.courseId
      ? (enrollmentsByCourse.get(competition.courseId) ?? []).slice(0, 200)
      : students.slice(0, 300).map((s) => s.id);
    for (const studentId of audience) {
      competitionSubmissionRows.push({
        competitionId: competition.id,
        studentId,
        status: "GRADED",
        firstSubmittedAt: new Date(now - 18 * DAY),
        lastSubmittedAt: new Date(now - 18 * DAY),
        createdAt: new Date(now - 18 * DAY),
        updatedAt: new Date(now - 12 * DAY),
      });
    }
  }
  await createManyChunked(db.competitionSubmission, competitionSubmissionRows, "competition submissions");

  const storedCompSubs = await db.competitionSubmission.findMany({
    where: { competitionId: { in: completedCompetitions.map((c) => c.id) } },
    select: { id: true, competitionId: true, studentId: true },
  });
  const compVersionRows = storedCompSubs.map((s) => ({
    submissionId: s.id,
    versionNo: 1,
    note: "پروژه آزمایشی",
    submittedAt: new Date(now - 18 * DAY),
    isFinal: true,
  }));
  await createManyChunked(db.competitionSubmissionVersion, compVersionRows, "competition versions");

  const compVersions = await db.competitionSubmissionVersion.findMany({
    where: { submission: { competitionId: { in: completedCompetitions.map((c) => c.id) } } },
    select: { id: true, submissionId: true },
  });
  const compVersionBySub = new Map(compVersions.map((v) => [v.submissionId, v.id]));
  const judgmentRows = storedCompSubs.map((s) => ({
    competitionId: s.competitionId,
    submissionId: s.id,
    versionId: compVersionBySub.get(s.id),
    studentId: s.studentId,
    score: Math.round(random() * 1000) / 10,
    maxScore: 100,
    feedback: "داوری آزمایشی.",
    judgeId: teachers[0]?.id ?? null,
    judgeName: "مدرس آزمایشی ۱",
    judgedAt: new Date(now - 12 * DAY),
    isCurrent: true,
  }));
  await createManyChunked(db.competitionJudgment, judgmentRows, "competition judgments");

  // ---- gamification defaults + badges -------------------------------------
  const rankTitles = [
    ["تازه‌وارد", 0],
    ["برنزی", 100],
    ["نقره‌ای", 300],
    ["طلایی", 600],
    ["پلاتینیوم", 1000],
    ["الماسی", 1500],
  ];
  const existingRanks = await db.gamificationRank.count();
  if (existingRanks === 0) {
    await db.gamificationRank.createMany({
      data: rankTitles.map(([title, minScore], i) => ({
        title,
        minScore,
        color: "violet",
        sortOrder: i + 1,
      })),
    });
  }
  const badgeCodes = [
    ["RANK_NEWCOMER", "تازه‌وارد", "SCORE_RANK", 0],
    ["SUCCESS_FIRST", "اولین تکلیف موفق", "SUCCESS_COUNT", 1],
    ["COURSE_TOP", "رتبه اول دوره", "COURSE_TOP", 1],
  ];
  for (const [code, title, kind, threshold] of badgeCodes) {
    await db.gamificationBadge.upsert({
      where: { code },
      create: { code, title, kind, threshold, description: "نشان آزمایشی" },
      update: {},
    });
  }
  for (const [key, value] of [
    ["gamification.seeded.v1", new Date(now - 30 * DAY).toISOString()],
    ["gamification.passPercent", "50"],
    ["gamification.tieBreak", "score_desc_first_score_asc_id_asc"],
  ]) {
    await db.appSetting.upsert({ where: { key }, create: { key, value }, update: {} });
  }

  const badges = await db.gamificationBadge.findMany({ select: { id: true, code: true } });
  const badgeRows = [];
  students.forEach((student, i) => {
    for (const badge of badges.slice(0, 2)) {
      badgeRows.push({
        studentId: student.id,
        badgeId: badge.id,
        awardedAt: new Date(now - (i % 20) * DAY),
        dedupeKey: `bench:${student.id}:${badge.code}`,
      });
    }
  });
  await createManyChunked(db.studentBadge, badgeRows, "student badges");

  // ---- sessions + catalog for the load generator --------------------------
  const sessionExpiry = new Date(now + 30 * DAY);
  const sessionRowsDb = [];
  const catalog = [];
  const materials = await db.material.findMany({
    where: { type: "FILE", session: { course: { title: { startsWith: "دوره آزمایشی" } } } },
    select: { id: true, sessionId: true },
  });
  const materialsBySession = new Map();
  for (const m of materials) {
    if (!materialsBySession.has(m.sessionId)) materialsBySession.set(m.sessionId, []);
    materialsBySession.get(m.sessionId).push(m.id);
  }
  const ticketsByStudent = new Map();
  for (const t of storedTickets) {
    if (!ticketsByStudent.has(t.studentId)) ticketsByStudent.set(t.studentId, []);
    ticketsByStudent.get(t.studentId).push(t.id);
  }
  const activeGlobalCompetitions = competitions.filter(
    (c) => c.audienceType === "GLOBAL" && c.endsAt.getTime() > now
  );

  function addSession(userId) {
    const token = randomBytes(32).toString("base64url");
    sessionRowsDb.push({ userId, tokenHash: tokenHash(token), expiresAt: sessionExpiry });
    return token;
  }

  for (const student of students) {
    const token = addSession(student.id);
    const studentCourses = enrollments
      .filter((e) => e.studentId === student.id)
      .map((e) => e.courseId);
    const studentSessions = sessions.filter((s) => studentCourses.includes(s.courseId));
    const studentMaterials = studentSessions
      .flatMap((s) => materialsBySession.get(s.id) ?? [])
      .slice(0, 12);
    const studentAssignments = assignments
      .filter((a) => studentCourses.includes(a.courseId))
      .map((a) => a.id);
    const studentCompetitions = [
      ...activeGlobalCompetitions.map((c) => c.id),
      ...competitions
        .filter((c) => c.courseId && studentCourses.includes(c.courseId))
        .map((c) => c.id),
    ];
    catalog.push({
      userId: student.id,
      username: student.username,
      token,
      courses: studentCourses,
      sessions: studentSessions.slice(0, 8).map((s) => s.id),
      materials: studentMaterials,
      assignments: studentAssignments.slice(0, 6),
      tickets: ticketsByStudent.get(student.id) ?? [],
      competitions: Array.from(new Set(studentCompetitions)),
    });
  }
  await createManyChunked(db.authSession, sessionRowsDb, "auth sessions");

  await writeFile(path.join(OUT, "catalog.json"), JSON.stringify(catalog));
  await writeFile(
    path.join(OUT, "credentials.json"),
    JSON.stringify(
      {
        note: "Throwaway benchmark accounts on an isolated database copy only.",
        password: TEST_PASSWORD,
        admin: "bench.admin",
        teachers: teachers.map((t) => ({ id: t.id, username: `bench.teacher0${teachers.indexOf(t) + 1}` })),
        studentPrefix: "bench.student",
        inactive: "bench.inactive",
        sessions: catalog.length,
      },
      null,
      2
    )
  );

  const counts = {
    students: students.length,
    teachers: teachers.length,
    courses: courses.length,
    sessions: sessions.length,
    materials: materials.length,
    enrollments: enrollments.length,
    assignments: assignments.length,
    submissions: storedSubmissions.length,
    evaluations: evaluationRows.length,
    scores: scoreRows.length,
    attendanceSessions: storedAttendance.length,
    attendanceRecords: attendanceRecords.length,
    notifications: notificationRows.length,
    tickets: storedTickets.length,
    ticketMessages: messageRows.length,
    competitions: competitions.length,
    competitionSubmissions: storedCompSubs.length,
    authSessions: sessionRowsDb.length,
  };
  await writeFile(
    path.join(OUT, "dataset.json"),
    JSON.stringify(
      {
        mode: "A-synthetic",
        database: normalized,
        generatedAt: new Date().toISOString(),
        seedSeconds: (Date.now() - startedAt) / 1000,
        counts,
      },
      null,
      2
    )
  );

  console.log("[seed] done in", ((Date.now() - startedAt) / 1000).toFixed(1), "s");
  console.log(JSON.stringify(counts, null, 2));
  await db.$disconnect();
}

main().catch(async (error) => {
  console.error("[seed] FAILED", error);
  await db.$disconnect();
  process.exit(1);
});
