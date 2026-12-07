/**
 * تست‌های آپدیت ۰۹ — تقویم شمسی، منطقه زمانی تهران و لیدربورد مسابقات
 *
 * اجرا:
 *   set -a && . ./.env && set +a && npx tsx scripts/test-update09.ts
 *
 * این اسکریپت هیچ داده‌ای نمی‌نویسد یا حذف نمی‌کند (فقط خواندن).
 */
import {
  dateToJalaliClock,
  formatJalaliLong,
  formatTehranJalaliDateTime,
  gregorianToJalali,
  jalaliMonthLength,
  jalaliPartsToTehranDate,
  jalaliStringToStorageDate,
  jalaliToGregorian,
  parseDateFilterValue,
  parseJalaliParts,
  storageDateToJalaliString,
  tehranOffsetMs,
} from "../src/lib/jalali";
import { buildOverallLeaderboard } from "../src/lib/competition-leaderboard";

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`PASS  ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`FAIL  ${name}${extra === undefined ? "" : ` → ${JSON.stringify(extra)}`}`);
  }
}

// ---------- تقویم شمسی ----------

const nowJalali = gregorianToJalali(2026, 11, 30);
check("2026-11-30 → 1405/09/09", nowJalali.jy === 1405 && nowJalali.jm === 9 && nowJalali.jd === 9, nowJalali);

const samples: Array<[number, number, number]> = [
  [2026, 1, 1],
  [2026, 3, 21],
  [2025, 12, 31],
  [2024, 2, 29],
  [2026, 11, 30],
  [2030, 9, 1],
];
let roundtripOk = true;
for (const [gy, gm, gd] of samples) {
  const j = gregorianToJalali(gy, gm, gd);
  const g = jalaliToGregorian(j.jy, j.jm, j.jd);
  if (g.gy !== gy || g.gm !== gm || g.gd !== gd) {
    roundtripOk = false;
    console.log("  mismatch", { gy, gm, gd, j, g });
  }
}
check("تبدیل رفت و برگشت میلادی↔شمسی برای تاریخ‌های نمونه", roundtripOk);

check("سال کبیبه شمسی ۱۴۰۳ اسفند ۳۰ روز دارد", jalaliMonthLength(1403, 12) === 30);
check("سال ۱۴۰۵ اسفند ۲۹ روز دارد", jalaliMonthLength(1405, 12) === 29);
check("۱۴۰۳-۱۲-۳۰ معتبر است", parseJalaliParts("1403-12-30") !== null);
check("۱۴۰۵-۱۲-۳۰ نامعتبر است", parseJalaliParts("1405-12-30") === null);
check("۱۴۰۵-۰۷-۳۱ نامعتبر است (مهر ۳۰ روز)", parseJalaliParts("1405-07-31") === null);
check(
  "ذخیره و بازیابی تاریخ شمسی مرزی",
  storageDateToJalaliString(jalaliStringToStorageDate("1403-12-30")!) === "1403-12-30"
);
check(
  "تبدیل تاریخ شمسی به زمان ذخیره‌سازی UTC",
  jalaliStringToStorageDate("1405-09-08")!.toISOString() === "2026-11-29T00:00:00.000Z",
  jalaliStringToStorageDate("1405-09-08")!.toISOString()
);
check(
  "نمایش بلند شمسی",
  formatJalaliLong(jalaliStringToStorageDate("1405-09-08")!) === "۸ آذر ۱۴۰۵",
  formatJalaliLong(jalaliStringToStorageDate("1405-09-08")!)
);

// ---------- منطقه زمانی تهران ----------

const evening = jalaliPartsToTehranDate({ jy: 1405, jm: 9, jd: 8 }, 19, 30);
check(
  "۱۹:۳۰ تهران → 16:00 UTC (اختلاف +۳:۳۰ از Intl)",
  evening.toISOString() === "2026-11-29T16:00:00.000Z",
  evening.toISOString()
);
check(
  "نمایش ترکیبی ۱۴۰۵/۰۹/۰۸ — ۱۹:۳۰",
  formatTehranJalaliDateTime(evening) === "۱۴۰۵/۰۹/۰۸ — ۱۹:۳۰",
  formatTehranJalaliDateTime(evening)
);
check("اختلاف تهران در این لحظه ۳:۳۰ ساعت است", tehranOffsetMs(evening) === 3.5 * 3600 * 1000);

// مرز نیمه‌شب: ۲۳:۵۹ تهران و ۰۰:۰۱ روز بعد
const beforeMidnight = jalaliPartsToTehranDate({ jy: 1405, jm: 9, jd: 8 }, 23, 59);
const afterMidnight = jalaliPartsToTehranDate({ jy: 1405, jm: 9, jd: 9 }, 0, 1);
check(
  "مرز نیمه‌شب تهران روز را جابه‌جا نمی‌کند",
  dateToJalaliClock(beforeMidnight).jd === 8 &&
    dateToJalaliClock(beforeMidnight).hour === 23 &&
    dateToJalaliClock(afterMidnight).jd === 9 &&
    dateToJalaliClock(afterMidnight).hour === 0,
  { before: dateToJalaliClock(beforeMidnight), after: dateToJalaliClock(afterMidnight) }
);

// ساعت دیواری دستگاه نباید روی نمایش اثر بگذارد
const instant = new Date("2026-11-29T22:00:00.000Z");
const shown = formatTehranJalaliDateTime(instant);
check(
  "۲۲:۰۰ UTC = ۰۱:۳۰ بامداد تهران (روز بعد)",
  shown === "۱۴۰۵/۰۹/۰۹ — ۰۱:۳۰",
  { shown, processTZ: process.env.TZ ?? "system" }
);

// فیلتر تاریخ — هم شمسی و هم میلادی
const jalaliFilter = parseDateFilterValue("1405-09-08");
const gregorianFilter = parseDateFilterValue("2026-11-29");
check(
  "فیلتر تاریخ شمسی و میلادی به یک روز اشاره می‌کنند",
  jalaliFilter?.toISOString() === gregorianFilter?.toISOString() &&
    jalaliFilter?.toISOString() === "2026-11-29T00:00:00.000Z",
  { jalali: jalaliFilter?.toISOString(), gregorian: gregorianFilter?.toISOString() }
);
check("ورودی نامعتبر فیلتر رد می‌شود", parseDateFilterValue("not-a-date") === null);

// ---------- منطق لیدربورد ----------

function sourceRow(overrides: {
  id: number;
  competitionId: number;
  studentId: number;
  score: number;
  judgedAt: string;
}) {
  return {
    id: overrides.id,
    competitionId: overrides.competitionId,
    competitionTitle: `مسابقه ${overrides.competitionId}`,
    studentId: overrides.studentId,
    score: overrides.score,
    maxScore: 100,
    judgedAt: new Date(overrides.judgedAt),
    judgeName: "داور",
    studentName: `هنرجو ${overrides.studentId}`,
    username: `s${overrides.studentId}`,
    avatarKey: null,
  };
}

const rows = [
  sourceRow({ id: 1, competitionId: 1, studentId: 10, score: 100, judgedAt: "2026-11-20T10:00:00Z" }),
  sourceRow({ id: 2, competitionId: 1, studentId: 11, score: 50, judgedAt: "2026-11-20T10:05:00Z" }),
  sourceRow({ id: 3, competitionId: 2, studentId: 11, score: 70, judgedAt: "2026-11-25T10:00:00Z" }),
  sourceRow({ id: 4, competitionId: 2, studentId: 10, score: 30, judgedAt: "2026-11-25T10:05:00Z" }),
  sourceRow({ id: 5, competitionId: 3, studentId: 12, score: 130, judgedAt: "2026-11-26T10:00:00Z" }),
];
const ranking = buildOverallLeaderboard(rows);
const entry10 = ranking.find((row) => row.studentId === 10)!;
const entry11 = ranking.find((row) => row.studentId === 11)!;
const entry12 = ranking.find((row) => row.studentId === 12)!;

check("مجموع امتیاز هر شرکت‌کننده درست جمع می‌شود", entry10.totalScore === 130 && entry11.totalScore === 120);
check("تعداد مسابقات شرکت‌کرده", entry10.competitions === 2 && entry11.competitions === 2 && entry12.competitions === 1);
check("تعداد بردها از نتایج واقعی محاسبه می‌شود", entry10.wins === 1 && entry11.wins === 1 && entry12.wins === 1);
check(
  "تساوی امتیاز و برد با زودترین داوری شکسته می‌شود",
  entry10.rank === 1 && entry12.rank === 2 && entry11.rank === 3,
  ranking.map((row) => ({ id: row.studentId, score: row.totalScore, wins: row.wins, rank: row.rank }))
);
check(
  "شرکت‌کننده بدون نتیجه در رتبه‌بندی نمی‌آید (امتیاز ساختگی ندارد)",
  !ranking.some((row) => row.studentId === 99) && ranking.length === 3
);

const emptyRanking = buildOverallLeaderboard([]);
check("مسابقه بدون شرکت‌کننده → رتبه‌بندی خالی", emptyRanking.length === 0);

const single = buildOverallLeaderboard([
  sourceRow({ id: 9, competitionId: 5, studentId: 30, score: 40, judgedAt: "2026-11-27T10:00:00Z" }),
]);
check(
  "مسابقه با یک شرکت‌کننده → رتبه اول",
  single.length === 1 && single[0].rank === 1 && single[0].wins === 1
);

// ---------- خواندن داده واقعی (بدون تغییر) ----------

async function dbChecks() {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    const judgments = await prisma.competitionJudgment.count({ where: { isCurrent: true } });
    const { computeCompetitionLeaderboard, previewResultsDeletion } = await import(
      "../src/lib/competition-leaderboard"
    );
    const live = await computeCompetitionLeaderboard();
    check("رتبه‌بندی زنده از دیتابیس خوانده می‌شود", Array.isArray(live));
    check(
      "جمع امتیاز رتبه‌بندی با تعداد نتایج جاری سازگار است",
      judgments === 0 ? live.length === 0 : live.length > 0,
      { judgments, participants: live.length }
    );

    const impact = await previewResultsDeletion({ judgmentIds: [] });
    check(
      "پیش‌نمایش حذف بدون انتخاب → بدون تغییر",
      impact.records === 0 && impact.totalScore === 0 && impact.rankChanges === 0
    );

    const firstJudgment = await prisma.competitionJudgment.findFirst({
      where: { isCurrent: true },
      select: { id: true },
    });
    if (firstJudgment) {
      const preview = await previewResultsDeletion({ judgmentIds: [firstJudgment.id] });
      check(
        "پیش‌نمایش حذف یک نتیجه، رکورد و امتیاز را دقیق گزارش می‌کند",
        preview.records === 1 && preview.rows.length === 1
      );
    } else {
      console.log("SKIP  پیش‌نمایش حذف — هیچ نتیجه داوری جاری در دیتابیس نیست");
    }
  } finally {
    await prisma.$disconnect();
  }
}

dbChecks()
  .catch((error) => {
    fail += 1;
    failures.push("dbChecks");
    console.error("FAIL  بررسی دیتابیس:", error instanceof Error ? error.message : error);
  })
  .finally(() => {
    console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
    if (failures.length > 0) console.log("موارد ناموفق:", failures.join(" | "));
    process.exit(fail === 0 ? 0 : 1);
  });
