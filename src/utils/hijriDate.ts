export interface HijriFormattedDate {
  day: number;
  month: number;
  monthNameEn: string;
  monthNameAr: string;
  year: number;
  weekdayEn: string;
  weekdayAr: string;
  english: string;
  arabic: string;
}

const HIJRI_MONTHS_EN = [
  'Muharram',
  'Safar',
  "Rabi' al-Awwal",
  "Rabi' al-Thani",
  'Jumada al-Ula',
  'Jumada al-Akhirah',
  'Rajab',
  "Sha'ban",
  'Ramadan',
  'Shawwal',
  "Dhu al-Qi'dah",
  'Dhu al-Hijjah',
];

const HIJRI_MONTHS_AR = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة',
];

const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

// Verified Umm al-Qura month start dates (Gregorian YYYY-MM-DD for Hijri day 1)
const UMM_AL_QURA_MONTH_STARTS: Array<{ y: number; m: number; gDayNum: number }> = [
  { y: 1446, m: 8, g: '2025-01-31' },
  { y: 1446, m: 9, g: '2025-03-01' },
  { y: 1446, m: 10, g: '2025-03-30' },
  { y: 1446, m: 11, g: '2025-04-29' },
  { y: 1446, m: 12, g: '2025-05-28' },
  { y: 1447, m: 1, g: '2025-06-26' },
  { y: 1447, m: 2, g: '2025-07-26' },
  { y: 1447, m: 3, g: '2025-08-24' },
  { y: 1447, m: 4, g: '2025-09-23' },
  { y: 1447, m: 5, g: '2025-10-23' },
  { y: 1447, m: 6, g: '2025-11-22' },
  { y: 1447, m: 7, g: '2025-12-21' },
  { y: 1447, m: 8, g: '2026-01-20' },
  { y: 1447, m: 9, g: '2026-02-18' },
  { y: 1447, m: 10, g: '2026-03-20' },
  { y: 1447, m: 11, g: '2026-04-18' },
  { y: 1447, m: 12, g: '2026-05-18' },
  { y: 1448, m: 1, g: '2026-06-16' },
  { y: 1448, m: 2, g: '2026-07-15' },
  { y: 1448, m: 3, g: '2026-08-14' },
  { y: 1448, m: 4, g: '2026-09-12' },
  { y: 1448, m: 5, g: '2026-10-12' },
  { y: 1448, m: 6, g: '2026-11-11' },
  { y: 1448, m: 7, g: '2026-12-10' },
  { y: 1448, m: 8, g: '2027-01-09' },
  { y: 1448, m: 9, g: '2027-02-08' },
  { y: 1448, m: 10, g: '2027-03-09' },
  { y: 1448, m: 11, g: '2027-04-08' },
  { y: 1448, m: 12, g: '2027-05-07' },
  { y: 1449, m: 1, g: '2027-06-06' },
  { y: 1449, m: 2, g: '2027-07-05' },
  { y: 1449, m: 3, g: '2027-08-03' },
  { y: 1449, m: 4, g: '2027-09-02' },
  { y: 1449, m: 5, g: '2027-10-01' },
  { y: 1449, m: 6, g: '2027-10-31' },
  { y: 1449, m: 7, g: '2027-11-29' },
  { y: 1449, m: 8, g: '2027-12-29' },
  { y: 1449, m: 9, g: '2028-01-28' },
  { y: 1449, m: 10, g: '2028-02-26' },
  { y: 1449, m: 11, g: '2028-03-27' },
  { y: 1449, m: 12, g: '2028-04-26' },
  { y: 1450, m: 1, g: '2028-05-25' },
  { y: 1450, m: 2, g: '2028-06-24' },
  { y: 1450, m: 3, g: '2028-07-23' },
  { y: 1450, m: 4, g: '2028-08-22' },
  { y: 1450, m: 5, g: '2028-09-20' },
  { y: 1450, m: 6, g: '2028-10-19' },
  { y: 1450, m: 7, g: '2028-11-18' },
  { y: 1450, m: 8, g: '2028-12-17' },
  { y: 1450, m: 9, g: '2029-01-16' },
  { y: 1450, m: 10, g: '2029-02-14' },
  { y: 1450, m: 11, g: '2029-03-16' },
  { y: 1450, m: 12, g: '2029-04-15' },
  { y: 1451, m: 1, g: '2029-05-14' },
].map(entry => {
  const [yy, mm, dd] = entry.g.split('-').map(Number);
  return {
    y: entry.y,
    m: entry.m,
    gDayNum: Math.floor(Date.UTC(yy, mm - 1, dd) / 86_400_000),
  };
});

function toArabicIndicDigits(value: number | string): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(value).replace(/\d/g, d => map[Number(d)] ?? d);
}

function tabularHijriFromJulianDay(jd: number): { year: number; month: number; day: number } {
  let l = jd - 1948440 + 10632;
  const n = Math.floor((l - 1) / 10631);
  l = l - 10631 * n + 354;
  const j =
    Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) +
    Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
  l =
    l -
    Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) +
    29;
  const month = Math.floor((24 * l) / 709);
  const day = l - Math.floor((709 * month) / 24);
  const year = 30 * n + j - 30;
  return { year, month, day };
}

function gregorianToJulianDay(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

export function getUmmAlQuraHijriDate(date: Date): HijriFormattedDate {
  const gy = date.getFullYear();
  const gm = date.getMonth() + 1;
  const gd = date.getDate();
  const weekdayIdx = date.getDay();
  const weekdayEn = WEEKDAYS_EN[weekdayIdx] || 'Tuesday';
  const weekdayAr = WEEKDAYS_AR[weekdayIdx] || 'الثلاثاء';

  const dayNum = Math.floor(Date.UTC(gy, gm - 1, gd) / 86_400_000);
  const firstStart = UMM_AL_QURA_MONTH_STARTS[0].gDayNum;
  const lastStart = UMM_AL_QURA_MONTH_STARTS[UMM_AL_QURA_MONTH_STARTS.length - 1].gDayNum;

  let hYear = 1448;
  let hMonth = 8;
  let hDay = 4;

  if (dayNum >= firstStart && dayNum < lastStart + 30) {
    for (let i = UMM_AL_QURA_MONTH_STARTS.length - 1; i >= 0; i--) {
      const entry = UMM_AL_QURA_MONTH_STARTS[i];
      if (dayNum >= entry.gDayNum) {
        hYear = entry.y;
        hMonth = entry.m;
        hDay = dayNum - entry.gDayNum + 1;
        break;
      }
    }
  } else {
    let resolvedViaIntl = false;
    try {
      const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        timeZone: 'UTC',
      });
      const utcNoon = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0));
      const parts = fmt.formatToParts(utcNoon);
      const parsedY = Number(parts.find(p => p.type === 'year')?.value);
      const parsedM = Number(parts.find(p => p.type === 'month')?.value);
      const parsedD = Number(parts.find(p => p.type === 'day')?.value);
      if (parsedY > 1300 && parsedM >= 1 && parsedM <= 12 && parsedD >= 1 && parsedD <= 30) {
        hYear = parsedY;
        hMonth = parsedM;
        hDay = parsedD;
        resolvedViaIntl = true;
      }
    } catch {
      // Fallback to Kuwayti/tabular math below
    }
    if (!resolvedViaIntl) {
      const tab = tabularHijriFromJulianDay(gregorianToJulianDay(gy, gm, gd));
      hYear = tab.year;
      hMonth = tab.month;
      hDay = tab.day;
    }
  }

  const monthNameEn = HIJRI_MONTHS_EN[hMonth - 1] || HIJRI_MONTHS_EN[7];
  const monthNameAr = HIJRI_MONTHS_AR[hMonth - 1] || HIJRI_MONTHS_AR[7];

  return {
    day: hDay,
    month: hMonth,
    monthNameEn,
    monthNameAr,
    year: hYear,
    weekdayEn,
    weekdayAr,
    english: `${hDay} ${monthNameEn}, ${weekdayEn} ${hYear} AH`,
    arabic: `${weekdayAr}، ${toArabicIndicDigits(hDay)} ${monthNameAr} ${toArabicIndicDigits(hYear)} هـ`,
  };
}

export const DEFAULT_LAUNCH_ENDS_AT = '2027-01-12T00:00:00';
export const DEFAULT_LAUNCH_SUBTITLE = 'Tuesday, January 12, 2027 · 12:00 AM';

/**
 * Ensures stale legacy dates (< Jan 12, 2027) automatically normalize to
 * Tuesday, January 12, 2027 · 12:00 AM without UTC day-shift bugs.
 */
export function normalizeCountdownTarget(rawEndsAt?: string | null): string {
  if (!rawEndsAt || typeof rawEndsAt !== 'string') {
    return DEFAULT_LAUNCH_ENDS_AT;
  }
  const trimmed = rawEndsAt.trim();
  if (!trimmed) return DEFAULT_LAUNCH_ENDS_AT;

  // Catch any legacy Jan 2 / Jan 3 2027 timestamps (including UTC-shifted ones like 2027-01-02T19:00:00.000Z)
  if (/^2027-01-0[1-4]/.test(trimmed)) {
    return DEFAULT_LAUNCH_ENDS_AT;
  }

  // Catch accidental UTC-midnight/prev-day shifts around Jan 11-12, 2027 from earlier saves
  if (/^2027-01-11T1[4-9]:|^2027-01-11T2\d:/.test(trimmed) && trimmed.endsWith('Z')) {
    return DEFAULT_LAUNCH_ENDS_AT;
  }
  if (/^2027-01-12T00:00(:00(\.000)?)?Z$/i.test(trimmed)) {
    return DEFAULT_LAUNCH_ENDS_AT;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return DEFAULT_LAUNCH_ENDS_AT;
  }

  const minLaunch = new Date(DEFAULT_LAUNCH_ENDS_AT).getTime();
  if (parsed.getTime() < minLaunch - 12 * 3600 * 1000 && /^202[0-6]-|^2027-01-0/.test(trimmed)) {
    return DEFAULT_LAUNCH_ENDS_AT;
  }

  return trimmed;
}
