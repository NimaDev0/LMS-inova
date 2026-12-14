/**
 * Seed دموی اینوا — ساخت دیتاست نمایشی با ۵۰ کاربر فیک
 * =====================================================
 *  ⚠️  هشدار: این اسکریپت ابتدای اجرا «تمام داده‌های فعلی دیتابیس را پاک می‌کند»
 *      و سپس حساب مدیر (از ‎.env) + داده‌های دمو را می‌سازد.
 *      برای رفتار قبلی (فقط ساخت مدیر) فایل prisma/seed.minimal.ts را به seed.ts تغییر نام دهید.
 *
 * محتوا:
 *   • ۶ مدرس + ۴۴ دانشجو = ۵۰ کاربر فیک (رمز همه: Demo#1404)
 *   • ۸ دوره (۷ فعال + ۱ غیرفعال) با کاور، جلسات و محتوای آموزشی
 *   • ثبت‌نام‌ها، ۱۴ تیکت پشتیبانی با مکالمه و پیوست
 *   • فایل‌های واقعی (PNG/PDF) داخل پوشه storage ساخته می‌شوند
 *
 * اجرا:  npm run seed      (پس از migrate deploy)
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { deflateSync } from "node:zlib";

const prisma = new PrismaClient();

const ARGON2_OPTS = {
  algorithm: 2, // Argon2id
  memoryCost: 19456, // 19 MiB (توصیه OWASP)
  timeCost: 2,
  parallelism: 1,
} as const;

const STORAGE_ROOT =
  process.env.STORAGE_DIR?.trim() || join(process.cwd(), "storage");

const DEMO_PASSWORD = "Demo#1404";

/* ---------- ابزارهای کمکی (قطعی‌شده — هر بار همان داده‌ها) ---------- */

// مولد اعداد شبه‌تصادفی با seed ثابت تا اجرای مجدد seed داده یکسان بسازد
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(14040104);

const hex = (n: number) =>
  Array.from({ length: n }, () => "0123456789abcdef"[Math.floor(rand() * 16)]).join("");

const daysAgo = (d: number, hour = 10, minute = 15) => {
  const dt = new Date(Date.now() - d * 86400000);
  dt.setHours(hour, minute, 0, 0);
  return dt;
};

/** PNG گرادیانی معتبر (بدون وابستگی خارجی) برای کاور و پیوست تصویری */
function gradientPng(
  w: number,
  h: number,
  from: [number, number, number],
  to: [number, number, number]
): Buffer {
  const crc = (buf: Buffer) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.from(type, "ascii");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // عمق بیت
  ihdr[9] = 2; // Truecolor
  const rows: Buffer[] = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    for (let x = 0; x < w; x++) {
      const t = (x + y) / (w + h); // گرادیان مورب
      const o = 1 + x * 3;
      row[o] = Math.round(from[0] + (to[0] - from[0]) * t);
      row[o + 1] = Math.round(from[1] + (to[1] - from[1]) * t);
      row[o + 2] = Math.round(from[2] + (to[2] - from[2]) * t);
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** PDF معتبر تک‌صفحه‌ای با چند سطر متن (لاتین) — جزوه‌های دمو */
function textPdf(lines: string[]): Buffer {
  const esc = (s: string) =>
    s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const stream = [
    "BT",
    "/F1 16 Tf",
    "64 780 Td",
    ...lines.map((l, i) => `${i === 0 ? "" : "0 -30 Td "}(${esc(l)}) Tj`),
    "ET",
  ].join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) pdf += `${String(o).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

function putFile(key: string, data: Buffer) {
  const abs = join(STORAGE_ROOT, key);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, data);
}

/* ---------- داده‌های دمو ---------- */

const TEACHERS: { fullName: string; username: string; active: boolean }[] = [
  { fullName: "دکتر سارا رضایی", username: "sara.rezaei", active: true },
  { fullName: "دکتر امیر کاظمی", username: "amir.kazemi", active: true },
  { fullName: "مهندس نگار موسوی", username: "negar.mousavi", active: true },
  { fullName: "دکتر بهنام شریفی", username: "behnam.sharifi", active: true },
  { fullName: "مهندس الهه قاسمی", username: "elham.ghasemi", active: true },
  { fullName: "دکتر رضا توکلی", username: "reza.tavakoli", active: false },
];

const STUDENTS: { fullName: string; username: string; active: boolean }[] = [
  { fullName: "مینا احمدی", username: "mina.ahmadi", active: true },
  { fullName: "علی حسینی", username: "ali.hosseini", active: true },
  { fullName: "زهرا محمدی", username: "zahra.mohammadi", active: true },
  { fullName: "رضا کریمی", username: "reza.karimi", active: true },
  { fullName: "سارا مرادی", username: "sara.moradi", active: true },
  { fullName: "محمد رستمی", username: "mohammad.rostami", active: true },
  { fullName: "نگار سلطانی", username: "negar.soltani", active: true },
  { fullName: "حسین یوسفی", username: "hossein.yousefi", active: true },
  { fullName: "فاطمه نوری", username: "fateme.nouri", active: true },
  { fullName: "امیرحسین رفیعی", username: "amirhossein.rafei", active: true },
  { fullName: "مهدیه شجاعی", username: "mahdiye.shojaei", active: true },
  { fullName: "سینا محمدبیگی", username: "sina.mohammadbeigi", active: false },
  { fullName: "پریسا فرهادی", username: "parisa.farhadi", active: true },
  { fullName: "کیان طاهری", username: "kian.taheri", active: true },
  { fullName: "الهام سبحانی", username: "elham.sobhani", active: true },
  { fullName: "پویا مقدم", username: "pouya.moghadam", active: true },
  { fullName: "شیرین عباسی", username: "shirin.abbasi", active: true },
  { fullName: "بهاره دلیری", username: "bahareh.deliri", active: true },
  { fullName: "مانی رحیمی", username: "mani.rahimi", active: true },
  { fullName: "لیلا حقیقی", username: "leila.haghighi", active: true },
  { fullName: "سبحان اسدی", username: "sobhan.asadi", active: true },
  { fullName: "آیدا ملکی", username: "aida.maleki", active: true },
  { fullName: "فرزاد نیک‌نفس", username: "farzad.niknafas", active: true },
  { fullName: "حدیثه کاشانی", username: "hadishe.kashani", active: true },
  { fullName: "ترانه وکیلی", username: "taraneh.vakili", active: true },
  { fullName: "آرش زنده‌دل", username: "arash.zandedel", active: true },
  { fullName: "درسا بیات", username: "dorsa.bayat", active: false },
  { fullName: "ایمان صفری", username: "iman.safari", active: true },
  { fullName: "نیلوفر احمدی", username: "niloofar.ahmadi", active: true },
  { fullName: "سمندر کاظمی", username: "samandar.kazemi", active: true },
  { fullName: "یاسمن لاهوتی", username: "yasaman.lahuti", active: true },
  { fullName: "بردیا همتی", username: "bardia.hemmati", active: true },
  { fullName: "مهسا جلالی", username: "mahsa.jalali", active: true },
  { fullName: "کوثر اسماعیلی", username: "kowsar.esmaili", active: true },
  { fullName: "رامتین شمس", username: "ramtin.shams", active: true },
  { fullName: "غزل اکبری", username: "ghazal.akbari", active: true },
  { fullName: "سپهر مقصودی", username: "sepehr.maghsoudi", active: true },
  { fullName: "آوا صادقی", username: "ava.sadeghi", active: true },
  { fullName: "مبین قربانی", username: "mobin.ghorbani", active: true },
  { fullName: "رها مصطفوی", username: "raha.mostofavi", active: false },
  { fullName: "پارسا اعتمادی", username: "parsa.etemadi", active: true },
  { fullName: "مریم وهابی", username: "maryam.vahabi", active: true },
  { fullName: "شایان زمانی", username: "shayan.zamani", active: true },
  { fullName: "درنا مهربان", username: "dorna.mehraban", active: true },
];

// دوره‌ها: عنوان، توضیح، فعال/غیرفعال، رنگ‌های گرادیان کاور (null = بدون کاور)، جلسات
const COURSES: {
  title: string;
  description: string;
  isActive: boolean;
  cover: [number, number, number][] | null;
  sessions: { title: string; description: string }[];
  pdfTopics: string[]; // موضوع جزوه‌های PDF جلسات (به لاتین)
}[] = [
  {
    title: "مبانی هوش مصنوعی با پایتون",
    description: "شروع مسیر هوش مصنوعی از صفر — از نصب پایتون تا ساخت اولین مدل یادگیری ماشین.",
    isActive: true,
    cover: [[118, 87, 246], [77, 141, 255]],
    sessions: [
      { title: "جلسه ۱ — آشنایی با پایتون و محیط توسعه", description: "نصب ابزارها، متغیرها و انواع داده" },
      { title: "جلسه ۲ — ساختارهای داده و کنترل جریان", description: "لیست، دیکشنری، شرط و حلقه" },
      { title: "جلسه ۳ — توابع و ماژول‌ها", description: "نوشتن کد تمیز و قابل استفاده مجدد" },
      { title: "جلسه ۴ — آشنایی با NumPy و pandas", description: "کار با آرایه‌ها و جدول داده" },
    ],
    pdfTopics: ["Python Basics", "Data Structures", "Functions and Modules", "NumPy and pandas"],
  },
  {
    title: "یادگیری ماشین کاربردی",
    description: "الگوریتم‌های یادگیری نظارت‌شده و ارزیابی مدل با تمرین‌های واقعی روی دیتاست‌های ایرانی.",
    isActive: true,
    cover: [[77, 141, 255], [169, 154, 255]],
    sessions: [
      { title: "جلسه ۱ — مفاهیم پایه یادگیری ماشین", description: "نظارت‌شده، بدون‌نظارت و ارزیابی" },
      { title: "جلسه ۲ — رگرسیون خطی و لجستیک", description: "مدل‌های آماری و تفسیر ضرایب" },
      { title: "جلسه ۳ — درخت تصمیم و جنگل تصادفی", description: "مدل‌های مبتنی بر درخت و اهمیت ویژگی" },
    ],
    pdfTopics: ["ML Fundamentals", "Linear and Logistic Regression", "Decision Trees"],
  },
  {
    title: "بینایی کامپیوتر با OpenCV",
    description: "پردازش تصویر از پایه تا تشخیص اشیا — همراه با پروژه عملی تشخیص پلاک.",
    isActive: true,
    cover: [[25, 27, 41], [118, 87, 246]],
    sessions: [
      { title: "جلسه ۱ — خواندن و نمایش تصویر", description: "فضای رنگی و عملیات پایه روی پیکسل‌ها" },
      { title: "جلسه ۲ — فیلترها و لبه‌یابی", description: "تار کردن، شارپ کردن و تشخیص لبه" },
      { title: "جلسه ۳ — تشخیص اشیا با Haar Cascade", description: "تشخیص چهره و کاربردهای عملی" },
      { title: "جلسه ۴ — پروژه: تشخیص پلاک خودرو", description: "پایپ‌لاین کامل از پیش‌پردازش تا استخراج متن" },
    ],
    pdfTopics: ["Image Fundamentals", "Filters and Edges", "Haar Cascades", "Plate Detection Project"],
  },
  {
    title: "پردازش زبان طبیعی (NLP)",
    description: "کار با متن فارسی — از پاک‌سازی و توکن‌سازی تا ساخت مدل دسته‌بندی احساسات.",
    isActive: true,
    cover: [[118, 87, 246], [34, 211, 238]],
    sessions: [
      { title: "جلسه ۱ — پیش‌پردازش متن فارسی", description: "نرمال‌سازی، hazm و برداشت ایست‌واژه‌ها" },
      { title: "جلسه ۲ — بازنمایی متن (Bag of Words و TF-IDF)", description: "تبدیل متن به بردار عددی" },
      { title: "جلسه ۳ — دسته‌بندی احساسات نظرات", description: "آموزش و ارزیابی مدل روی نظرهای واقعی" },
    ],
    pdfTopics: ["Persian Text Preprocessing", "Text Representation", "Sentiment Classification"],
  },
  {
    title: "یادگیری عمیق و شبکه‌های عصبی",
    description: "از پرسپترون تا شبکه‌های کانولوشنی — با PyTorch و تمرین روی GPU رایگان Colab.",
    isActive: true,
    cover: [[169, 154, 255], [118, 87, 246]],
    sessions: [
      { title: "جلسه ۱ — نورون‌ها و شبکه عصبی چندلایه", description: "توابع فعال‌سازی و پس‌انتشار خطا" },
      { title: "جلسه ۲ — آشنایی عملی با PyTorch", description: "تانسورها، Autograd و حلقه آموزش" },
      { title: "جلسه ۳ — شبکه‌های کانولوشنی (CNN)", description: "معماری، لایه‌ها و آموزش روی CIFAR-10" },
    ],
    pdfTopics: ["Neural Network Basics", "PyTorch in Practice", "Convolutional Networks"],
  },
  {
    title: "تحلیل داده با پایتون و Pandas",
    description: "پاک‌سازی، تجمیع و مصورسازی داده — دوره مناسب برای شغل تحلیل‌گر داده.",
    isActive: true,
    cover: [[77, 141, 255], [16, 17, 27]],
    sessions: [
      { title: "جلسه ۱ — بارگذاری و بازدید داده", description: "DataFrame، Series و انتخاب ستون‌ها" },
      { title: "جلسه ۲ — پاک‌سازی داده‌های ناقص", description: "مقادیر گمشده، تکراری و ناهمساز" },
      { title: "جلسه ۳ — تجمیع و مصورسازی", description: "groupby و رسم نمودار با matplotlib" },
    ],
    pdfTopics: ["Pandas Fundamentals", "Data Cleaning", "Aggregation and Plots"],
  },
  {
    title: "مهندسی پرامپت و کاربردهای LLM",
    description: "کار مؤثر با مدل‌های زبانی بزرگ — از پرامپت‌نویسی تا ساخت دستیار هوشمند با API.",
    isActive: true,
    cover: null,
    sessions: [
      { title: "جلسه ۱ — اصول پرامپت‌نویسی", description: "ساختار مؤثر پرامپت و قالب‌های پرکاربرد" },
      { title: "جلسه ۲ — کار با API مدل‌های زبانی", description: "فراخوانی، پارامترها و مدیریت هزینه" },
      { title: "جلسه ۳ — پروژه: ساخت چت‌بات پشتیبانی", description: "از طراحی گفتگو تا ایمنی خروجی" },
    ],
    pdfTopics: ["Prompt Engineering", "Working with LLM APIs"],
  },
  {
    title: "ریاضیات برای هوش مصنوعی",
    description: "جبر خطی، مشتق و آمار به زبان ساده — پیش‌نیاز ریاضی دوره‌های یادگیری ماشین.",
    isActive: false,
    cover: null,
    sessions: [
      { title: "جلسه ۱ — بردارها و ماتریس‌ها", description: "عملیات پایه و تفسیر هندسی" },
      { title: "جلسه ۲ — مشتق و گرادیان", description: "چرا گرادیان قلب یادگیری است" },
    ],
    pdfTopics: [],
  },
];

// پرسش‌ها و پاسخ‌های نمونه تیکت‌ها (به ترتیب چرخیده می‌شوند)
const QA = {
  questions: [
    "سلام و احترام. در تمرین این جلسه به خطایی برخوردم و چند بار هم کد را بازبینی کردم اما هنوز برطرف نشده است. خروجی برنامه را برایتان پیوست کرده‌ام؛ لطفاً راهنمایی بفرمایید که مشکل از کجاست.",
    "برای پروژه پایانی دوره، استفاده از دیتاست دلخواه خودم مجاز است؟ اگر بله، چه محدودیتی برای حجم یا منبع داده وجود دارد؟",
    "فایل جزوه جلسه برای من باز نمی‌شود و مرورگر خطای دانلود می‌دهد. امکان ارسال مجدد یا بررسی فایل هست؟",
    "تفاوت اصلی دو معیار ارزیابی که در کلاس توضیح دادید را فراموش کرده‌ام؛ یک خلاصه کوتاه برای مرور می‌خواهم.",
    "فایل پروژه‌ام کمی بزرگ‌تر از حد مجاز تعیین‌شده است. برای کم‌کردن حجم آن چه راهکاری پیشنهاد می‌کنید؟",
  ],
  answers: [
    "سلام. ممنون از پیوست خروجی. مشکل از نسخه کتابخانه نصب‌شده روی سیستم شماست؛ ابتدا با دستور به‌روزرسانی آن را ارتقا دهید و سپس کد را یک بار دیگر اجرا کنید. اگر خطا باقی ماند، متن کامل خطا را برایم بفرستید.",
    "بله، استفاده از دیتاست دلخواه مجاز است؛ به‌شرط آن‌که حجم آن از حد تعیین‌شده در جزوه پروژه بیشتر نباشد و منبع داده را در بخش منابع گزارش ذکر کنید.",
    "فایل سالم است و برای بقیه هم‌کلاسی‌ها درست دانلود می‌شود؛ احتمالاً افزونه PDF خوان مرورگر شما به‌روز نیست. لطفاً از مرورگر دیگری امتحان کنید و نتیجه را خبر دهید.",
    "یکی از این دو معیار صحت کل را می‌سنجد و دیگری دقت پاسخ‌های مثبت را؛ برای مرور، به جدول مقایسه صفحه دوازدهم جزوه همان جلسه نگاه کنید و مثال عددی پایین جدول را دوباره حل کنید.",
    "بهترین راه این است که خروجی‌های سنگین و فایل‌های موقت را از پوشه پروژه حذف کنید و فقط سورس، گزارش و تصاویر ضروری را در قالب یک فایل زیپ بارگذاری کنید.",
  ],
  followUp: "خیلی ممنون از راهنمایی‌تان؛ انجام دادم و مشکل حل شد. فقط یک نکته کوچک دیگر هم داشتم که در ادامه می‌پرسم.",
  adminClose:
    "با سلام. مورد بررسی و با راهنمایی مدرس دوره حل شد. در صورت نیاز مجدد، پیام تازه‌ای ارسال کنید. موفق باشید.",
};

const TICKET_SUBJECTS = [
  "سؤال درباره تمرین جلسه سوم",
  "خطا در اجرای کد نمونه جلسه دوم",
  "درخواست راهنمایی برای انتخاب موضوع پروژه",
  "مشکل در دانلود جزوه جلسه اول",
  "سؤال درباره معیارهای ارزیابی مدل",
  "حجم فایل پروژه بیش از حد مجاز است",
  "ابهام در مهلت تحویل تمرین‌ها",
  "پیشنهاد منبع تکمیلی برای مرور",
  "مشکل در اجرای کلاس تمرینی",
  "سؤال درباره پیش‌نیازهای جلسه پیشرفته",
  "خطای نصب کتابخانه روی لپ‌تاپ",
  "درخواست بررسی نمره تمرین",
  "سؤال درباره قالب گزارش پروژه",
  "راهنمایی برای رفع خطای گرافیکی",
];

// ترتیب وضعیت‌ها (به ترتیب زمانی تیکت‌ها)
const TICKET_STATUSES = [
  "ANSWERED", "OPEN", "CLOSED", "ANSWERED",
  "OPEN", "ANSWERED", "CLOSED", "OPEN",
  "ANSWERED", "ANSWERED", "CLOSED", "OPEN",
  "ANSWERED", "CLOSED",
] as const;

/* ---------- اجرای اصلی ---------- */

async function main() {
  console.log("╔══════════════════════════════════════════════════════════╗");
  console.log("║   Seed دموی اینوا — ۵۰ کاربر فیک + محتوای نمایشی          ║");
  console.log("║   ⚠️  تمام داده‌های فعلی دیتابیس پاک می‌شود!               ║");
  console.log("╚══════════════════════════════════════════════════════════╝\n");

  // ---- ۱) پاک‌سازی کامل (با ترتیب رعایت کلیدهای خارجی) ----
  await prisma.ticketAttachment.deleteMany();
  await prisma.ticketMessage.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.message.deleteMany();
  await prisma.material.deleteMany();
  await prisma.session.deleteMany();
  await prisma.courseEnrollment.deleteMany();
  await prisma.teacherCourse.deleteMany();
  await prisma.courseGroup.deleteMany();
  await prisma.course.deleteMany();
  await prisma.authSession.deleteMany();
  await prisma.user.deleteMany();
  console.log("• داده‌های قبلی پاک شد.");

  // ---- ۲) حساب مدیر (از متغیرهای محیطی، همان رفتار seed اصلی) ----
  const adminUsername = process.env.ADMIN_USERNAME?.trim() ?? "";
  const adminPassword = process.env.ADMIN_PASSWORD ?? "";
  const adminFullName = process.env.ADMIN_FULL_NAME?.trim() || "مدیر سامانه اینوا";
  if (!adminUsername || adminUsername.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(adminUsername)) {
    throw new Error("ADMIN_USERNAME در فایل ‎.env تنظیم نشده یا نامعتبر است.");
  }
  if (adminPassword.length < 8) {
    throw new Error("ADMIN_PASSWORD در فایل ‎.env کوتاه‌تر از ۸ کاراکتر است.");
  }

  const demoHash = await hash(DEMO_PASSWORD, ARGON2_OPTS);
  const adminHash = await hash(adminPassword, ARGON2_OPTS);

  const admin = await prisma.user.create({
    data: { fullName: adminFullName, username: adminUsername, passwordHash: adminHash, role: "ADMIN", isActive: true },
    select: { id: true },
  });

  // ---- ۳) ۵۰ کاربر فیک: ۶ مدرس + ۴۴ دانشجو ----
  const teachers = [];
  for (let i = 0; i < TEACHERS.length; i++) {
    const t = TEACHERS[i];
    teachers.push(
      await prisma.user.create({
        data: {
          fullName: t.fullName,
          username: t.username,
          passwordHash: demoHash,
          role: "TEACHER",
          isActive: t.active,
          createdAt: daysAgo(60 - i * 3, 9 + i),
        },
        select: { id: true, fullName: true },
      })
    );
  }

  const students = [];
  const phonePrefixes = ["0912", "0935", "0919", "0913"];
  for (let i = 0; i < STUDENTS.length; i++) {
    const s = STUDENTS[i];
    const phone =
      i % 5 === 4 ? null : `${phonePrefixes[i % 4]}${String(1000000 + i * 37).slice(0, 7)}`;
    students.push(
      await prisma.user.create({
        data: {
          fullName: s.fullName,
          username: s.username,
          passwordHash: demoHash,
          role: "STUDENT",
          isActive: s.active,
          phone,
          createdAt: daysAgo(45 - i, 11 + (i % 9), (i * 7) % 60),
        },
        select: { id: true, fullName: true },
      })
    );
  }
  console.log(`• ۵۰ کاربر فیک ساخته شد (${teachers.length} مدرس + ${students.length} دانشجو) + مدیر «${adminUsername}».`);

  // ---- ۴) دوره‌ها + کاورها + جلسات + محتواها ----
  const courses: { id: number }[] = [];
  const courseGroups: { id: number; code: string }[][] = [];
  for (let ci = 0; ci < COURSES.length; ci++) {
    const c = COURSES[ci];
    const teacher = teachers[ci % teachers.length];

    let coverKey: string | null = null;
    if (c.cover) {
      coverKey = `uploads/courses/cover-demo-${ci + 1}-${hex(8)}.png`;
      putFile(coverKey, gradientPng(480, 270, c.cover[0], c.cover[1]));
    }

    const course = await prisma.course.create({
      data: {
        title: c.title,
        description: c.description,
        isActive: c.isActive,
        coverImage: coverKey,
        createdAt: daysAgo(50 - ci * 5, 8 + ci),
      },
      select: { id: true },
    });
    courses.push(course);

    // گروه‌های دوره (ترم‌ها) — هر دوره ۲ یا ۳ گروه
    const groupDefs =
      ci < 3
        ? [
            { letter: "A", term: null as number | null },
            { letter: "A", term: 1 },
            { letter: "B", term: 1 },
          ]
        : [
            { letter: "A", term: null as number | null },
            { letter: "B", term: 1 },
          ];
    const groups: { id: number; code: string }[] = [];
    for (const gd of groupDefs) {
      const code =
        gd.term && gd.term > 0 ? `${gd.letter}${gd.term}` : gd.letter;
      const group = await prisma.courseGroup.create({
        data: {
          courseId: course.id,
          letter: gd.letter,
          term: gd.term,
          code,
        },
      });
      groups.push({ id: group.id, code: group.code });
      // تخصیص مدرس به همین گروه (دسترسی گروهی دقیق)
      await prisma.teacherCourse.create({
        data: { teacherId: teacher.id, courseId: course.id, groupId: group.id },
      });
    }
    courseGroups.push(groups);

    // جلسات
    for (let si = 0; si < c.sessions.length; si++) {
      const s = c.sessions[si];
      const group = groups[si % groups.length];
      const session = await prisma.session.create({
        data: {
          courseId: course.id,
          groupId: group.id,
          title: s.title,
          description: s.description,
          sortOrder: si,
          createdById: teacher.id,
          createdAt: daysAgo(40 - ci * 4 - si, 10 + si),
        },
        select: { id: true },
      });

      // جزوه PDF برای جلسات دارای موضوع (فقط دوره‌های فعال)
      const topic = c.pdfTopics[si];
      if (c.isActive && topic) {
        const pdf = textPdf([
          "INOVA AI CENTER - Educational Handout",
          `Course: ${c.title}`,
          "",
          `Session: ${s.title}`,
          `Topic: ${topic}`,
          "",
          "This demo handout was generated by the INOVA demo seed",
          "to showcase the platform file download and preview flow.",
          "",
          "LESS CLUTTER. MORE INTELLIGENCE.",
        ]);
        const key = `uploads/courses/${course.id}/sessions/${session.id}/${hex(20)}.pdf`;
        putFile(key, pdf);
        await prisma.material.create({
          data: {
            sessionId: session.id,
            title: `جزوه ${s.title}`,
            description: "خلاصه جلسه همراه با مثال‌های تشریح‌شده در کلاس",
            type: "FILE",
            filePath: key,
            originalFileName: `jozve-jalese-${si + 1}.pdf`,
            fileSize: pdf.length,
            mimeType: "application/pdf",
            createdById: teacher.id,
            createdAt: daysAgo(39 - ci * 4 - si, 12 + si),
          },
        });
      }

      // لینک ویدیو برای جلسه دوم هر دوره فعال
      if (c.isActive && si === 1) {
        await prisma.material.create({
          data: {
            sessionId: session.id,
            title: `ویدیوی آموزشی — ${topic ?? "جلسه دوم"}`,
            description: "بازپخش جلسه به‌همراه حل تمرین‌ها",
            type: "VIDEO_LINK",
            externalUrl: `https://www.aparat.com/v/inova${course.id}${session.id}`,
            createdById: teacher.id,
            createdAt: daysAgo(38 - ci * 4, 14),
          },
        });
      }
    }
  }
  const sessionCount = COURSES.reduce((a, c) => a + c.sessions.length, 0);
  console.log(`• ${courses.length} دوره با ${sessionCount} جلسه و محتوای آموزشی ساخته شد (کاور: ${COURSES.filter((c) => c.cover).length} دوره).`);

  // ---- ۵) ثبت‌نام دانشجوها ----
  const enrolled = new Set<string>();
  const groupsOfCourse = (courseId: number) =>
    courseGroups[courses.findIndex((c) => c.id === courseId)] ?? [];
  const enroll = async (studentId: number, courseId: number, groupId?: number) => {
    const k = `${studentId}:${courseId}`;
    if (enrolled.has(k)) return;
    enrolled.add(k);
    const groups = groupsOfCourse(courseId);
    const chosenGroup =
      groupId ?? (groups.length ? groups[Math.floor(rand() * groups.length)].id : null);
    await prisma.courseEnrollment.create({
      data: { studentId, courseId, groupId: chosenGroup },
    });
  };
  for (let i = 0; i < students.length; i++) {
    for (let ci = 0; ci < courses.length; ci++) {
      if ((i + ci) % 7 === 0 || (i * 5 + ci) % 13 === 0) {
        const groups = courseGroups[ci];
        const chosenGroup = groups[Math.floor(rand() * groups.length)].id;
        await enroll(students[i].id, courses[ci].id, chosenGroup);
      }
    }
  }
  console.log(`• ${enrolled.size} ثبت‌نام دوره انجام شد.`);

  // ---- ۶) تیکت‌های پشتیبانی ----
  const courseTeachers = await prisma.teacherCourse.findMany();
  const teacherOf = (courseId: number) =>
    courseTeachers.find((tc) => tc.courseId === courseId)?.teacherId ?? null;

  let attachmentsCreated = 0;
  for (let i = 0; i < TICKET_SUBJECTS.length; i++) {
    const status = TICKET_STATUSES[i];
    const student = students[i % 12];
    const course = courses[i % 6];
    const teacherId = teacherOf(course.id);
    const createdAt = daysAgo(28 - i * 2, 9 + (i % 9), (i * 11) % 60);

    const ticket = await prisma.ticket.create({
      data: {
        studentId: student.id,
        courseId: course.id,
        teacherId,
        subject: TICKET_SUBJECTS[i],
        status,
        createdAt,
        updatedAt: createdAt,
        closedAt: status === "CLOSED" ? new Date(createdAt.getTime() + 86400000) : null,
      },
      select: { id: true },
    });
    const ticketGroups = groupsOfCourse(course.id);
    await enroll(
      student.id,
      course.id,
      ticketGroups.length ? ticketGroups[0].id : undefined
    );

    const t = teacherId ? teachers.find((x) => x.id === teacherId) : null;

    // پیام اول: دانشجو (پیوست برای تیکت‌های ۰، ۳ و ۹)
    const firstMsg = await prisma.ticketMessage.create({
      data: {
        ticketId: ticket.id,
        senderId: student.id,
        senderName: student.fullName,
        senderRole: "STUDENT",
        messageBody: QA.questions[i % QA.questions.length],
        createdAt,
      },
      select: { id: true },
    });
    if (i === 0 || i === 3 || i === 9) {
      const isPdf = i === 3;
      const file = isPdf
        ? textPdf(["INOVA AI CENTER - Demo Attachment", `Ticket: ${TICKET_SUBJECTS[i]}`, "Generated by demo seed."])
        : gradientPng(320, 200, [118, 87, 246], [77, 141, 255]);
      const storedName = `${hex(20)}.${isPdf ? "pdf" : "png"}`;
      const key = `uploads/tickets/${storedName}`;
      putFile(key, file);
      await prisma.ticketAttachment.create({
        data: {
          ticketMessageId: firstMsg.id,
          originalName: isPdf ? "khoriji-tamrin.pdf" : "aks-khoriji.png",
          storedName,
          filePath: key,
          mimeType: isPdf ? "application/pdf" : "image/png",
          fileSize: file.length,
        },
      });
      attachmentsCreated++;
    }

    // پیام‌های بعدی بر اساس وضعیت
    const replyAt = new Date(createdAt.getTime() + (i % 3 === 0 ? 2 : 1) * 86400000);
    if (status !== "OPEN" && t) {
      await prisma.ticketMessage.create({
        data: {
          ticketId: ticket.id,
          senderId: t.id,
          senderName: t.fullName,
          senderRole: "TEACHER",
          messageBody: QA.answers[i % QA.answers.length],
          createdAt: replyAt,
        },
      });
      if (i % 4 === 2) {
        await prisma.ticketMessage.create({
          data: {
            ticketId: ticket.id,
            senderId: student.id,
            senderName: student.fullName,
            senderRole: "STUDENT",
            messageBody: QA.followUp,
            createdAt: new Date(replyAt.getTime() + 3600000 * 5),
          },
        });
      }
    }
    if (status === "CLOSED") {
      const byAdmin = i % 2 === 0;
      await prisma.ticketMessage.create({
        data: {
          ticketId: ticket.id,
          senderId: byAdmin ? admin.id : t?.id ?? admin.id,
          senderName: byAdmin ? adminFullName : t?.fullName ?? adminFullName,
          senderRole: byAdmin ? "ADMIN" : "TEACHER",
          messageBody: byAdmin
            ? QA.adminClose
            : "مشکل حل شد و این مکالمه بسته می‌شود. برای پرسش تازه، پیام جدیدی ارسال کنید.",
          createdAt: new Date(createdAt.getTime() + 86400000 * 2),
        },
      });
    }
  }
  console.log(`• ${TICKET_SUBJECTS.length} تیکت با مکالمات و ${attachmentsCreated} پیوست ساخته شد.`);

  // ---- ۷) خلاصه نهایی ----
  const [u, c, g, s, m, e, t, tm, ta] = await Promise.all([
    prisma.user.count(),
    prisma.course.count(),
    prisma.courseGroup.count(),
    prisma.session.count(),
    prisma.material.count(),
    prisma.courseEnrollment.count(),
    prisma.ticket.count(),
    prisma.ticketMessage.count(),
    prisma.ticketAttachment.count(),
  ]);

  console.log("\n─────────────── خلاصه دیتاست دمو ───────────────");
  console.log(`  کاربرها:        ${u}  (۱ مدیر + ۶ مدرس + ۴۴ دانشجو)`);
  console.log(`  دوره‌ها:         ${c}`);
  console.log(`  گروه‌ها:         ${g}`);
  console.log(`  جلسات:          ${s}`);
  console.log(`  محتوای آموزشی:  ${m}`);
  console.log(`  ثبت‌نام‌ها:      ${e}`);
  console.log(`  تیکت‌ها:         ${t}  (${tm} پیام، ${ta} پیوست)`);
  console.log("────────────────────────────────────────────────");
  console.log("\n🔑 ورود نمایشی:");
  console.log(`   مدیر:   ${adminUsername}  (رمز از ‎.env)`);
  console.log("   مدرس:   sara.rezaei  |  amir.kazemi");
  console.log("   دانشجو: mina.ahmadi  |  ali.hosseini  |  zahra.mohammadi");
  console.log(`   رمز همه کاربران دمو: ${DEMO_PASSWORD}`);
  console.log("\n✔ دیتاست دمو آماده است.");
}

main()
  .catch((e) => {
    console.error("خطا در اجرای Seed:");
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
