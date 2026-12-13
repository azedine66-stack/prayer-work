import { intlLocale, t } from './i18n';
import { PRAYER_TIME_KEYS, type PrayerTimeAdjustments, type PrayerTimes } from './types';

export const adjustPrayerTimes = (times: PrayerTimes, adjustments: PrayerTimeAdjustments): PrayerTimes => {
  const adjusted = { ...times };
  for (const key of PRAYER_TIME_KEYS) {
    const [hours, minutes] = times[key].split(':').map(Number);
    const totalMinutes = (hours * 60 + minutes + adjustments[key] + 1440) % 1440;
    adjusted[key] = `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
  }
  return adjusted;
};

export const secsInTz = (tz: string): number => {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const g = (k: string) => Number(p.find((x) => x.type === k)!.value);
  return (g('hour') % 24) * 3600 + g('minute') * 60 + g('second');
};

export const dateKeyInTz = (tz: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date()); // YYYY-MM-DD

export const toSecs = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 3600 + m * 60;
};

export const fmtCountdown = (s: number): string => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
};

export const fmtTime = (hhmm: string, hour12: boolean): string => {
  if (!hour12) return hhmm;
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? t('time.am') : t('time.pm')}`;
};

export const gregLabel = (tz: string) =>
  new Intl.DateTimeFormat(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: tz })
    .format(new Date());

// Date grégorienne d'un jour donné (AAAA-MM-JJ), sans conversion de fuseau : sert à afficher la date des horaires reçus.
export const gregLabelOf = (iso: string) =>
  new Intl.DateTimeFormat(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${iso}T12:00:00Z`));

// Calendrier Umm al-Qura : on conserve un petit ajustement automatique observé sur les dates hijri retournées par AlAdhan.
const OFFSET_KEY = 'hijriOffset';

const umalquraDay = (iso: string): number =>
  Number(new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${iso}T12:00:00Z`)));

export function learnHijriOffset(iso: string, officialDay: number) {
  let d = officialDay - umalquraDay(iso);
  if (d > 15) d -= 30; else if (d < -15) d += 30;       // changement de mois entre les deux calendriers
  if (Math.abs(d) <= 2) { try { localStorage.setItem(OFFSET_KEY, String(d)); } catch { /* stockage indisponible */ } }
}

const hijriOffset = (): number => {
  try { const v = Number(localStorage.getItem(OFFSET_KEY)); return Number.isFinite(v) ? v : 0; } catch { return 0; }
};

export const hijriLabel = (tz: string) =>
  new Intl.DateTimeFormat(intlLocale('islamic-umalqura'), { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz })
    .format(new Date(Date.now() + hijriOffset() * 86_400_000));

export const hijriYear = (tz: string): string =>
  new Intl.DateTimeFormat(intlLocale('islamic-umalqura'), { year: 'numeric', timeZone: tz })
    .formatToParts(new Date()).find((p) => p.type === 'year')?.value ?? '';

// Nom du mois hijri dans la langue de l'interface.
export const hijriMonthName = (iso: string): string =>
  new Intl.DateTimeFormat(intlLocale('islamic-umalqura'), { month: 'long', timeZone: 'UTC' })
    .format(new Date(`${iso}T12:00:00Z`));

export const weekdayName = (iso: string): string =>
  new Intl.DateTimeFormat(intlLocale(), { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

export const monthName = (m: number): string => {
  const n = new Intl.DateTimeFormat(intlLocale(), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, m - 1, 15)));
  return n.charAt(0).toUpperCase() + n.slice(1);
};

// Date hijri affichée avec correction utilisateur comprise entre -2 et +2 jours.
export const hijriPartsOf = (iso: string, adjustment = 0) => {
  const safe = Math.max(-2, Math.min(2, Math.trunc(adjustment)));
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + safe);
  const parts = new Intl.DateTimeFormat(intlLocale('islamic-umalqura'), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).formatToParts(date);
  return {
    day: parts.find((p) => p.type === 'day')?.value ?? '',
    month: parts.find((p) => p.type === 'month')?.value ?? '',
    year: parts.find((p) => p.type === 'year')?.value ?? '',
  };
};
export const adjustedHijriLabel = (iso: string, adjustment: number): string => {
  const parts = hijriPartsOf(iso, adjustment);
  return `${parts.day} ${parts.month} ${parts.year}`;
};
