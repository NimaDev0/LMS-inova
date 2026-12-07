/**
 * آپدیت ۱۰ — تولید نام کاربری هوشمند، یکتا و خوانا
 *
 * ساختار: «بخش لاتین نام شخص» + «نقطه» + «واژه نقش» + «عدد تصادفی خوانا»
 * نمونه: ali.student482 — sara.mentor735
 *
 * قاعده‌ها:
 *  - فقط حروف لاتین کوچک، عدد و یک نقطه تولید می‌شود (همان الگوی مجاز فرم‌های فعلی)
 *  - نام فارسی با نقشه نویسه‌به‌نویسه به لاتین تبدیل می‌شود؛ اگر نتیجه معتبر نبود،
 *    از شناسه جایگزین خوانا (inova) استفاده می‌شود
 *  - هیچ داده حساسی (کد ملی، شماره تماس) در نام کاربری قرار نمی‌گیرد؛ ورودی تابع فقط نام است
 *  - یکتایی در سمت سرور و روی دیتابیس بررسی می‌شود (این فایل فقط پیشنهاد می‌سازد)
 */
import { db } from "@/lib/db";

export const USERNAME_ROLE_WORDS = {
  STUDENT: ["student", "learner"],
  TEACHER: ["teacher", "mentor"],
} as const;

export type UsernameRole = keyof typeof USERNAME_ROLE_WORDS;

const PERSIAN_TO_LATIN: Record<string, string> = {
  ا: "a",
  آ: "a",
  أ: "a",
  إ: "e",
  ب: "b",
  پ: "p",
  ت: "t",
  ث: "s",
  ج: "j",
  چ: "ch",
  ح: "h",
  خ: "kh",
  د: "d",
  ذ: "z",
  ر: "r",
  ز: "z",
  ژ: "zh",
  س: "s",
  ش: "sh",
  ص: "s",
  ض: "z",
  ط: "t",
  ظ: "z",
  ع: "a",
  غ: "gh",
  ف: "f",
  ق: "gh",
  ک: "k",
  ك: "k",
  گ: "g",
  ل: "l",
  م: "m",
  ن: "n",
  و: "u",
  ؤ: "o",
  ه: "h",
  ة: "h",
  ی: "y",
  ي: "y",
  ى: "y",
  ئ: "y",
  ء: "",
};

/** تبدیل ارقام فارسی/عربی به لاتین */
function latinDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/**
 * فرهنگ نام‌های رایج فارسی → لاتین.
 * نویسه‌به‌نویسه بدون واکه‌های کوتاه نتیجه ناخوانا می‌دهد (مثلاً «محمدرضا» → mhmdrza)،
 * بنابراین برای نام‌های شناخته‌شده از املای لاتین استاندارد استفاده می‌شود.
 * کلیدها یا فارسی‌اند یا لاتین؛ مقایسه روی شکل نرمال‌شده (بدون فاصله/نیم‌فاصله) است.
 */
const NAME_DICTIONARY: Record<string, string> = {
  ali: "ali",
  علی: "ali",
  alireza: "alireza",
  علیرضا: "alireza",
  mohammad: "mohammad",
  محمد: "mohammad",
  mohammadreza: "mohammadreza",
  محمدرضا: "mohammadreza",
  mohammadhossein: "mohammadhossein",
  محمدحسین: "mohammadhossein",
  amir: "amir",
  امیر: "amir",
  amirhossein: "amirhossein",
  امیرحسین: "amirhossein",
  amiralireza: "amiralireza",
  امیرعلی: "amirali",
  hossein: "hossein",
  حسین: "hossein",
  hasan: "hasan",
  حسن: "hasan",
  reza: "reza",
  رضا: "reza",
  sara: "sara",
  سارا: "sara",
  zahra: "zahra",
  زهرا: "zahra",
  fatemeh: "fatemeh",
  فاطمه: "fatemeh",
  fateme: "fateme",
  maryam: "maryam",
  مریم: "maryam",
  mahdi: "mahdi",
  مهدی: "mahdi",
  mahdiye: "mahdiye",
  مهدیه: "mahdiye",
  mehdi: "mehdi",
  narges: "narges",
  نرگس: "narges",
  negar: "negar",
  نگار: "negar",
  niloofar: "niloofar",
  نیلوفر: "niloofar",
  elham: "elham",
  الهام: "elham",
  behnam: "behnam",
  بهنام: "behnam",
  shirin: "shirin",
  شیرین: "shirin",
  pouya: "pouya",
  پویا: "pouya",
  sina: "sina",
  سینا: "sina",
  arash: "arash",
  آرش: "arash",
  iman: "iman",
  ایمان: "iman",
  leila: "leila",
  لیلا: "leila",
  mahsa: "mahsa",
  مهسا: "mahsa",
  mina: "mina",
  مینا: "mina",
  yasaman: "yasaman",
  یاسمن: "yasaman",
  bardia: "bardia",
  بردیا: "bardia",
  ramtin: "ramtin",
  رامتین: "ramtin",
  sepehr: "sepehr",
  سپهر: "sepehr",
  ava: "ava",
  آوا: "ava",
  raha: "raha",
  رها: "raha",
  parsa: "parsa",
  پارسا: "parsa",
  kian: "kian",
  کیان: "kian",
  mani: "mani",
  مانی: "mani",
  sobhan: "sobhan",
  سبحان: "sobhan",
  aida: "aida",
  آیدا: "aida",
  farzad: "farzad",
  فرزاد: "farzad",
  arsalan: "arsalan",
  ارسلان: "arsalan",
  ghazal: "ghazal",
  غزل: "ghazal",
  kowsar: "kowsar",
  کوثر: "kowsar",
  dorsa: "dorsa",
  درسا: "dorsa",
  samandar: "samandar",
  سماندر: "samandar",
  taraneh: "taraneh",
  ترانه: "taraneh",
  bahareh: "bahareh",
  بهاره: "bahareh",
  hadiseh: "hadiseh",
  حدیثه: "hadiseh",
  nima: "nima",
  نیما: "nima",
  saeed: "saeed",
  سعید: "saeed",
  omid: "omid",
  امید: "omid",
  hamid: "hamid",
  حمید: "hamid",
  majid: "majid",
  مجید: "majid",
  milad: "milad",
  میلاد: "milad",
  yasin: "yasin",
  یاسین: "yasin",
  ramin: "ramin",
  رامین: "ramin",
  shadi: "shadi",
  شادی: "shadi",
  sepideh: "sepideh",
  سپیده: "sepideh",
  parisa: "parisa",
  پریسا: "parisa",
  // نام خانوادگی‌های رایج (برای نام‌های تک‌بخشی یا بخش دوم)
  hosseini: "hosseini",
  حسینی: "hosseini",
  ahmadi: "ahmadi",
  احمدی: "ahmadi",
  mohammadi: "mohammadi",
  محمدی: "mohammadi",
  rezaei: "rezaei",
  رضایی: "rezaei",
  kazemi: "kazemi",
  کاظمی: "kazemi",
  ghasemi: "ghasemi",
  قاسمی: "ghasemi",
  moradi: "moradi",
  مرادی: "moradi",
  rostami: "rostami",
  رستمی: "rostami",
  tavakoli: "tavakoli",
  توکلی: "tavakoli",
  sharifi: "sharifi",
  شریفی: "sharifi",
  mousavi: "mousavi",
  موسوی: "mousavi",
  soltani: "soltani",
  سلطانی: "soltani",
  yousefi: "yousefi",
  یوسفی: "yousefi",
  nouri: "nouri",
  نوری: "nouri",
  karimi: "karimi",
  کریمی: "karimi",
  rahimi: "rahimi",
  رحیمی: "rahimi",
  abbasi: "abbasi",
  عباسی: "abbasi",
  asadi: "asadi",
  اسدی: "asadi",
  maleki: "maleki",
  ملکی: "maleki",
  safari: "safari",
  صفری: "safari",
  sadeghi: "sadeghi",
  صادقی: "sadeghi",
  ghorbani: "ghorbani",
  قربانی: "ghorbani",
  jalali: "jalali",
  جلالی: "jalali",
  akbari: "akbari",
  اکبری: "akbari",
  shams: "shams",
  شمس: "shams",
  hemmati: "hemmati",
  همتی: "hemmati",
  bayat: "bayat",
  بیات: "bayat",
  kashani: "kashani",
  کاشانی: "kashani",
  vahabi: "vahabi",
  وهابی: "vahabi",
  etemadi: "etemadi",
  اعتمادی: "etemadi",
  mostofavi: "mostofavi",
  مصطفوی: "mostofavi",
  deliri: "deliri",
  دلیری: "deliri",
  shojaei: "shojaei",
  شجاعی: "shojaei",
  haghighi: "haghighi",
  حقیقی: "haghighi",
  sobhani: "sobhani",
  سبحانی: "sobhani",
  farhadi: "farhadi",
  فرهادی: "farhadi",
  taheri: "taheri",
  طاهری: "taheri",
  moghadam: "moghadam",
  مقدم: "moghadam",
  niknafas: "niknafas",
  نیک‌نفس: "niknafas",
  vakili: "vakili",
  وکیلی: "vakili",
  safavi: "safavi",
  صفوی: "safavi",
  lahuti: "lahuti",
  لاهوتی: "lahuti",
  maghsoudi: "maghsoudi",
  مقصودی: "maghsoudi",
  rafei: "rafei",
  رفیعی: "rafei",
  esmaili: "esmaili",
  اسماعیلی: "esmaili",
  mohammadbeigi: "mohammadbeigi",
  محمدبیگی: "mohammadbeigi",
  heidari: "heidari",
  حیدری: "heidari",
};

/** یکسان‌سازی نویسه‌های عربی/فارسی و حذف فاصله و نیم‌فاصله */
function normalizePersianKey(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ي]/g, "ی")
    .replace(/[ك]/g, "ک")
    .replace(/[\s\u200c\u200d\u0640]/g, "")
    .replace(/[.!?،,؛;:\[\]()«»"'`_-]/g, "");
}

function vowelRatio(value: string): number {
  if (value.length === 0) return 0;
  const vowels = (value.match(/[aeiou]/g) ?? []).length;
  return vowels / value.length;
}

/** تبدیل متن (فارسی یا لاتین) به بخش لاتین کوچک و امن — بدون فاصله و کاراکتر نامعتبر */
export function transliterateToLatin(value: string): string {
  const normalized = latinDigits(value.normalize("NFKC")).toLowerCase();
  let out = "";
  for (const char of normalized) {
    if (PERSIAN_TO_LATIN[char] !== undefined) {
      out += PERSIAN_TO_LATIN[char];
    } else if (/[a-z0-9]/.test(char)) {
      out += char;
    }
    // فاصله، خط تیره، نقطه و سایر کاراکترها حذف می‌شوند
  }
  return out.replace(/[^a-z0-9]/g, "");
}

/**
 * تبدیل خوانا با واکه‌های پایانی: «ی» پایان واژه → i و «ه» پایانی بعد از صامت → eh.
 * فقط برای ورودی فارسی استفاده می‌شود.
 */
function transliterateReadable(value: string): string {
  const normalized = latinDigits(value.normalize("NFKC")).toLowerCase();
  const chars = Array.from(normalized);
  let out = "";

  for (let i = 0; i < chars.length; i += 1) {
    const char = chars[i]!;
    const isLast = i === chars.length - 1;
    const previous = out.slice(-1);

    if (/[\s\u200c\u200d_\-.()]/.test(char)) continue;

    if ((char === "ی" || char === "ي") && isLast && /[a-z]/.test(previous)) {
      out += "i";
      continue;
    }
    if ((char === "ه" || char === "ة") && isLast && /[a-z]/.test(previous)) {
      out += "eh";
      continue;
    }
    if (PERSIAN_TO_LATIN[char] !== undefined) {
      out += PERSIAN_TO_LATIN[char];
    } else if (/[a-z0-9]/.test(char)) {
      out += char;
    }
  }

  return out.replace(/[^a-z0-9]/g, "");
}

/**
 * بخش نام کاربری از نام کامل؛ اگر نام اول قابل تبدیل مطمئن نبود از بخش‌های بعدی
 * و در نهایت از شناسه جایگزین (در buildUsernameSuggestion) استفاده می‌شود.
 */
export function nameSegment(fullName: string): string {
  const parts = fullName.trim().split(/[\s\u200c]+/).filter(Boolean);
  for (const part of parts) {
    const key = normalizePersianKey(part);
    const fromDictionary = NAME_DICTIONARY[key];
    if (fromDictionary) return fromDictionary.slice(0, 28);

    // نام لاتین از قبل خوانا است
    if (/^[a-z][a-z0-9]*$/.test(key) && vowelRatio(key) >= 0.2) {
      return key.replace(/^[0-9]+/, "").slice(0, 28);
    }

    const latin = transliterateReadable(part).replace(/^[0-9]+/, "");
    // تبدیل مطمئن: حداقل دو کاراکتر و نسبت واکه قابل قبول
    if (latin.length >= 2 && vowelRatio(latin) >= 0.3) return latin.slice(0, 28);
  }
  return "";
}

function pick<T>(list: readonly T[], random: () => number): T {
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))]!;
}

/** پیشنهاد نام کاربری (بدون بررسی یکتایی) — تابع خالص و قابل تست */
export function buildUsernameSuggestion(
  fullName: string,
  role: UsernameRole,
  random: () => number = Math.random
): string {
  const base = nameSegment(fullName) || "inova";
  const roleWord = pick(USERNAME_ROLE_WORDS[role], random);
  const digits = 100 + Math.floor(random() * 900); // 100..999 — سه‌رقمی و خوانا
  const candidate = `${base}.${roleWord}${digits}`;
  // سقف مجاز نام کاربری در فرم‌های فعلی ۵۰ کاراکتر است
  return candidate.slice(0, 50);
}

export async function isUsernameTaken(username: string): Promise<boolean> {
  const found = await db.user.findUnique({ where: { username }, select: { id: true } });
  return Boolean(found);
}

/**
 * تولید نام کاربری یکتا با بررسی واقعی در دیتابیس.
 * در صورت برخورد، نام جدید ساخته و دوباره بررسی می‌شود (ضد Race Condition در زمان ذخیره
 * با Unique Constraint دیتابیس و مدیریت خطای P2002 در اکشن ایجاد حساب پوشش داده می‌شود).
 */
export async function generateUniqueUsername(input: {
  fullName: string;
  role: UsernameRole;
  maxAttempts?: number;
  random?: () => number;
  checkTaken?: (username: string) => Promise<boolean>;
}): Promise<string> {
  const attempts = input.maxAttempts ?? 15;
  const random = input.random ?? Math.random;
  const checkTaken = input.checkTaken ?? isUsernameTaken;

  for (let i = 0; i < attempts; i += 1) {
    const candidate = buildUsernameSuggestion(input.fullName, input.role, random);
    if (!(await checkTaken(candidate))) return candidate;
  }

  // در شرایط نامحتمل (پر بودن همه پیشنهادها): شناسه قطعی با زمان + عدد تصادفی
  for (let i = 0; i < 5; i += 1) {
    const suffix = `${Date.now().toString(36).slice(-4)}${Math.floor(random() * 9000 + 1000)}`;
    const candidate = `${nameSegment(input.fullName) || "inova"}.${input.role.toLowerCase()}${suffix}`.slice(
      0,
      50
    );
    if (!(await checkTaken(candidate))) return candidate;
  }

  throw new Error("تولید نام کاربری یکتا ناموفق بود");
}
