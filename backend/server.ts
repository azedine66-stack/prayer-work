import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { rootCertificates } from 'node:tls';
import { readFileSync } from 'node:fs';
import { readFile, readdir, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import * as cheerio from 'cheerio';
import JSON5 from 'json5';
import { HABOUS_CITY_NAMES } from './habous-city-names.js';

type City = {
  id: string; name: string; nameAr: string; latitude: number; longitude: number;
  nameFr?: string; nameEn?: string;
};
type PrayerTimes = {
  ville: string; date: string; hijriDay: number; hijriMonth: string;
  fajr: string; sunrise: string; dhuhr: string; asr: string; maghrib: string; isha: string;
  estimatedFrom: string | null;
};
type SurahInfo = { number: number; nameAr: string; nameEn: string; meaning: string; ayahCount: number; revelation: string };
type Ayah = { number: number; ar: string; translation: string };
type IndexedAyah = { surah: number; ayah: number; text: string; norm: string };
type Dua = {
  id: string; source: string; arabic: string; arabicParts: { text: string; rec: boolean }[];
  phonetic: string; translation: string; grade: string; times: number; reference: string; url: string;
};

class SourceUnavailable extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'SourceUnavailable';
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.basename(here) === 'dist' ? path.dirname(here) : here;
const env = process.env;
const port = Number(env.PORT ?? 8080);
const aladhanBase = (env.ALADHAN_BASE_URL ?? 'https://api.aladhan.com/v1').replace(/\/+$/, '');
const quranBase = (env.QURAN_BASE_URL ?? 'https://api.alquran.cloud/v1').replace(/\/+$/, '');
const dataDirectory = path.resolve(env.HABOUS_DATA_DIRECTORY ?? (
  env.VERCEL === '1'
    ? path.join(process.cwd(), 'backend', 'data', 'habous')
    : path.join(backendRoot, 'data', 'habous')
));
const cache = new Map<string, { expires: number; value: unknown }>();
const CACHE_MS = 12 * 60 * 60 * 1000;

function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const found = cache.get(key);
  if (found && found.expires > Date.now()) return Promise.resolve(found.value as T);
  const pending = fn();
  return pending.then((value) => {
    cache.set(key, { value, expires: Date.now() + CACHE_MS });
    if (cache.size > 500) {
      for (const [k, item] of cache) if (item.expires <= Date.now()) cache.delete(k);
      if (cache.size > 500) cache.delete(cache.keys().next().value as string);
    }
    return value;
  });
}

const cities: City[] = [
  ['casablanca', 'Casablanca', 'الدار البيضاء', 33.5731, -7.5898], ['rabat', 'Rabat', 'الرباط', 34.0209, -6.8416],
  ['sale', 'Salé', 'سلا', 34.0331, -6.7985], ['marrakech', 'Marrakech', 'مراكش', 31.6295, -7.9811],
  ['fes', 'Fès', 'فاس', 34.0331, -5.0003], ['meknes', 'Meknès', 'مكناس', 33.8935, -5.5473],
  ['tanger', 'Tanger', 'طنجة', 35.7595, -5.834], ['agadir', 'Agadir', 'أكادير', 30.4278, -9.5981],
  ['oujda', 'Oujda', 'وجدة', 34.6814, -1.9086], ['kenitra', 'Kénitra', 'القنيطرة', 34.261, -6.5802],
  ['tetouan', 'Tétouan', 'تطوان', 35.5785, -5.3684], ['safi', 'Safi', 'آسفي', 32.2994, -9.2372],
  ['eljadida', 'El Jadida', 'الجديدة', 33.2316, -8.5007], ['beni-mellal', 'Béni Mellal', 'بني ملال', 32.3373, -6.3498],
  ['nador', 'Nador', 'الناظور', 35.1681, -2.9335], ['laayoune', 'Laâyoune', 'العيون', 27.1536, -13.2033],
  ['dakhla', 'Dakhla', 'الداخلة', 23.6848, -15.957], ['bouskoura', 'Bouskoura', 'بوسكورة', 33.4489, -7.6524],
].map(([id, name, nameAr, latitude, longitude]) => ({
  id: String(id), name: String(name), nameAr: String(nameAr), latitude: Number(latitude), longitude: Number(longitude),
}));

function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}+/gu, '').replace(/[\u0640\u06dd\u06de\u06e5\u06e6]/gu, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

function stripBismillah(text: string): string {
  const words = text.trim().split(/\s+/);
  return words.length > 4 && normalizeText(words[0]) === 'بسم' ? words.slice(4).join(' ') : text;
}

function localDate(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function addDays(date: string, amount: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0, 10);
}

function dateParts(date: string): [number, number, number] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error('Date invalide.');
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function queryString(req: Request, key: string, fallback?: string): string {
  const value = req.query[key];
  if (typeof value === 'string') return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`Paramètre manquant : ${key}`);
}

function validateInt(value: string, name: string, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new Error(`Paramètre invalide : ${name}`);
  return parsed;
}

async function fetchJson<T>(url: string, label: string, timeout = 30_000): Promise<T> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json() as T;
  } catch (error) {
    throw new SourceUnavailable(`${label} est inaccessible.`, { cause: error });
  }
}

type AladhanResponse = {
  code: number;
  data: {
    timings: Record<string, string>;
    date: { gregorian?: { date?: string }; hijri: { day: string; month: { fr?: string; en?: string } } };
  } | Array<unknown>;
};

function findCity(id: string): City {
  return cities.find((city) => city.id.toLowerCase() === id.toLowerCase()) ?? cities[0];
}

function parseAladhan(data: AladhanResponse['data'], city: City, date: string): PrayerTimes {
  if (Array.isArray(data)) throw new SourceUnavailable('Réponse AlAdhan invalide.');
  const time = (key: string): string => {
    const result = data.timings?.[key];
    if (!result || result.length < 5) throw new SourceUnavailable(`Horaire AlAdhan manquant : ${key}`);
    return result.slice(0, 5);
  };
  return {
    ville: city.id, date, hijriDay: Number(data.date?.hijri?.day ?? 0),
    hijriMonth: data.date?.hijri?.month?.fr ?? data.date?.hijri?.month?.en ?? '',
    fajr: time('Fajr'), sunrise: time('Sunrise'), dhuhr: time('Dhuhr'), asr: time('Asr'),
    maghrib: time('Maghrib'), isha: time('Isha'), estimatedFrom: null,
  };
}

async function aladhanDay(cityId: string, date: string): Promise<PrayerTimes> {
  const city = findCity(cityId);
  const [year, month, day] = dateParts(date);
  const method = encodeURIComponent(env.ALADHAN_METHOD ?? '21');
  const school = encodeURIComponent(env.ALADHAN_SCHOOL ?? '0');
  const url = new URL(`${aladhanBase}/timings/${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`);
  url.search = new URLSearchParams({
    latitude: String(city.latitude), longitude: String(city.longitude), method, school, timezonestring: 'Africa/Casablanca',
  }).toString();
  const root = await fetchJson<AladhanResponse>(url.toString(), 'AlAdhan');
  if (root.code !== 200 || !root.data) throw new SourceUnavailable('Réponse AlAdhan invalide.');
  return parseAladhan(root.data, city, date);
}

async function aladhanMonth(cityId: string, date: string): Promise<PrayerTimes[]> {
  const city = findCity(cityId);
  const [year, month] = dateParts(date);
  const url = new URL(`${aladhanBase}/calendar/${year}/${month}`);
  url.search = new URLSearchParams({
    latitude: String(city.latitude), longitude: String(city.longitude),
    method: env.ALADHAN_METHOD ?? '21', school: env.ALADHAN_SCHOOL ?? '0', timezonestring: 'Africa/Casablanca',
  }).toString();
  const root = await fetchJson<AladhanResponse>(url.toString(), 'AlAdhan');
  if (root.code !== 200 || !Array.isArray(root.data)) throw new SourceUnavailable('Réponse AlAdhan invalide.');
  return root.data.flatMap((day) => {
    const record = day as AladhanResponse['data'] & { date?: { gregorian?: { date?: string } } };
    const gregorian = record.date?.gregorian?.date;
    if (!gregorian || !/^\d{2}-\d{2}-\d{4}$/.test(gregorian)) return [];
    const [d, m, y] = gregorian.split('-');
    return [parseAladhan(record, city, `${y}-${m}-${d}`)];
  });
}

type Schedule = { annee: number; mois: number; villes: { c: string | number; n: string; h: string[][] }[] };
type HijriCalendar = { mois: { debut: string; mois: number; annee: number; duree?: number | null }[] };
const hijriNames = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذي القعدة', 'ذي الحجة'];
const HABOUS_CACHE_MS = 6 * 60 * 60 * 1000;
const HABOUS_ERROR_BACKOFF_MS = 5 * 60 * 1000;
const habousMemoryCache = new Map<string, { expires: number; value: unknown }>();
const habousInFlight = new Map<string, Promise<unknown>>();
const habousFailureBackoff = new Map<string, number>();
let habousCaBundle: string[] | undefined;

function getHabousCaBundle(): string[] {
  if (!habousCaBundle) {
    const extra: string[] = [];
    try {
      extra.push(readFileSync(path.join(backendRoot, 'certs', 'SectigoR36.pem'), 'utf8'));
    } catch {
      // Optional intermediate certificate for habous.gov.ma.
    }
    habousCaBundle = [...rootCertificates, ...extra];
  }
  return habousCaBundle;
}

function isHabousAutoSyncEnabled(): boolean {
  return (env.HABOUS_AUTO_SYNC ?? 'true') === 'true';
}

function habousBaseUrl(): string {
  return (env.HABOUS_BASE_URL ?? 'https://habous.gov.ma/data').replace(/\/+$/, '');
}

function parseHabousObject<T>(contents: string, filename: string): T {
  const start = contents.indexOf('{');
  const end = contents.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error(`Format JavaScript Habous non reconnu : ${filename}`);
  try { return JSON5.parse(contents.slice(start, end + 1)) as T; } catch (error) {
    throw new Error(`Contenu JSON invalide dans le fichier Habous : ${filename}`, { cause: error });
  }
}

function fetchHabousText(urlString: string, timeoutMs: number, maxBytes: number, redirectsLeft = 5): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const isHttps = url.protocol === 'https:';
    const requestFn = isHttps ? httpsRequest : httpRequest;
    const req = requestFn(url, {
      method: 'GET',
      headers: { accept: 'application/javascript, text/javascript, */*;q=0.8', 'user-agent': 'PrayerTimesHabousSync/1.0' },
      ...(isHttps ? { ca: getHabousCaBundle() } : {}),
      timeout: timeoutMs,
    }, (res) => {
      const status = res.statusCode ?? 0;
      const location = res.headers.location;
      if (status >= 300 && status < 400 && location) {
        res.resume();
        if (redirectsLeft <= 0) {
          reject(new Error(`Trop de redirections depuis ${urlString}`));
          return;
        }
        const nextUrl = new URL(location, url).toString();
        fetchHabousText(nextUrl, timeoutMs, maxBytes, redirectsLeft - 1).then(resolve, reject);
        return;
      }
      if (status < 200 || status >= 300) {
        res.resume();
        reject(new Error(`HTTP ${status} depuis ${urlString}`));
        return;
      }
      const chunks: Buffer[] = [];
      let total = 0;
      res.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > maxBytes) {
          res.destroy();
          reject(new Error('Fichier Habous vide ou supérieur à la limite.'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => {
        if (total === 0) {
          reject(new Error('Fichier Habous vide ou supérieur à la limite.'));
          return;
        }
        resolve(Buffer.concat(chunks).toString('utf8'));
      });
      res.on('error', reject);
    });
    req.on('timeout', () => {
      req.destroy(new Error(`Délai dépassé (${timeoutMs} ms) depuis ${urlString}`));
    });
    req.on('error', reject);
    req.end();
  });
}

async function persistHabousFile(filename: string, body: string): Promise<void> {
  if (env.VERCEL === '1') return;
  try {
    await mkdir(dataDirectory, { recursive: true });
    const temporary = path.join(dataDirectory, `${filename}.${process.pid}.${Date.now()}.download`);
    const target = path.join(dataDirectory, filename);
    try {
      await writeFile(temporary, body, 'utf8');
      await rename(temporary, target);
    } finally { await rm(temporary, { force: true }); }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code === 'EROFS' || code === 'EACCES' || code === 'EPERM') {
      console.warn(`Écriture disque Habous ignorée pour ${filename} (${code}) : cache mémoire conservé.`);
      return;
    }
    console.warn(`Sauvegarde disque Habous impossible pour ${filename} :`, error);
  }
}

async function readJsObject<T>(filename: string, required = true): Promise<T | null> {
  const candidates = [path.join(dataDirectory, filename), path.join(backendRoot, 'data', 'habous', filename)];
  let contents: string | undefined;
  for (const candidate of candidates) {
    try { contents = await readFile(candidate, 'utf8'); break; } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  if (contents === undefined) {
    if (required) throw new Error(`Fichier Habous absent : ${filename}`);
    return null;
  }
  return parseHabousObject<T>(contents, filename);
}

function validateSchedule(schedule: Schedule, year: number, month: number, filename: string): void {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (schedule.annee !== year || schedule.mois !== month || !Array.isArray(schedule.villes) || !schedule.villes.length) {
    throw new Error(`Calendrier Habous invalide : ${filename}`);
  }
  const codes = new Set<string>();
  for (const city of schedule.villes) {
    const code = String(city.c);
    if (!code.trim() || !city.n?.trim() || codes.has(code) || !Array.isArray(city.h) || !city.h.length || city.h.length > daysInMonth) {
      throw new Error(`Calendrier Habous incomplet ou ville invalide : ${code}`);
    }
    codes.add(code);
    for (const row of city.h) {
      if (!Array.isArray(row) || row.length !== 6 || row.some((time) => !/^\d{2}:\d{2}$/.test(time))) {
        throw new Error(`Format horaire Habous invalide : ${code}`);
      }
    }
  }
}

function validateHijriCalendar(root: HijriCalendar): void {
  if (!Array.isArray(root.mois) || !root.mois.length || root.mois.some((item) =>
    !/^\d{4}-\d{2}-\d{2}$/.test(item.debut) || item.mois < 1 || item.mois > 12 ||
    item.annee < 1 || (item.duree != null && item.duree !== 29 && item.duree !== 30))) {
    throw new Error('Calendrier Hijri Habous invalide.');
  }
}

function downloadAndCacheHabous<T>(filename: string, validate: (parsed: T) => void): Promise<T> {
  const active = habousInFlight.get(filename);
  if (active) return active as Promise<T>;
  const task = (async () => {
    const baseUrl = habousBaseUrl();
    const timeout = Number(env.HABOUS_REQUEST_TIMEOUT_MS ?? 12_000);
    const maxBytes = Number(env.HABOUS_MAX_FILE_BYTES ?? 5 * 1024 * 1024);
    const body = await fetchHabousText(`${baseUrl}/${filename}`, timeout, maxBytes);
    const parsed = parseHabousObject<T>(body, filename);
    validate(parsed);
    habousMemoryCache.set(filename, { value: parsed, expires: Date.now() + HABOUS_CACHE_MS });
    habousFailureBackoff.delete(filename);
    await persistHabousFile(filename, body);
    return parsed;
  })();
  habousInFlight.set(filename, task);
  return task.finally(() => { habousInFlight.delete(filename); }).catch((error) => {
    habousFailureBackoff.set(filename, Date.now() + HABOUS_ERROR_BACKOFF_MS);
    throw error;
  });
}

function canAttemptHabousSync(filename: string, forceRefresh: boolean): boolean {
  if (!isHabousAutoSyncEnabled()) return false;
  if (forceRefresh) return true;
  const blockedUntil = habousFailureBackoff.get(filename) ?? 0;
  return Date.now() >= blockedUntil;
}

function hijriDate(calendar: HijriCalendar | null, date: string): { day: number; month: string } {
  if (!calendar) return { day: 0, month: '' };
  const chosen = [...calendar.mois].sort((a, b) => b.debut.localeCompare(a.debut)).find((item) => item.debut <= date);
  if (!chosen) return { day: 0, month: '' };
  const offset = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${chosen.debut}T00:00:00Z`)) / 86_400_000;
  const duration = chosen.duree ?? 29;
  if (offset < 0 || offset >= 30 || (chosen.duree === null && offset >= 29) || offset >= duration) return { day: 0, month: '' };
  return { day: offset + 1, month: hijriNames[chosen.mois - 1] ?? '' };
}

async function getSchedule(date: string, options?: { forceRefresh?: boolean }): Promise<Schedule> {
  const [year, month] = dateParts(date);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const filename = `horaires-${year}-${String(month).padStart(2, '0')}.js`;
  const forceRefresh = options?.forceRefresh ?? false;

  if (!forceRefresh) {
    const cachedEntry = habousMemoryCache.get(filename);
    if (cachedEntry && cachedEntry.expires > Date.now()) return cachedEntry.value as Schedule;

    const local = await readJsObject<Schedule>(filename, false);
    if (local) {
      validateSchedule(local, year, month, filename);
      const isPartial = local.villes.some((city) => city.h.length < daysInMonth);
      if (!isPartial || !canAttemptHabousSync(filename, false)) {
        habousMemoryCache.set(filename, { value: local, expires: Date.now() + HABOUS_CACHE_MS });
        return local;
      }
      try {
        return await downloadAndCacheHabous<Schedule>(filename, (parsed) => validateSchedule(parsed, year, month, filename));
      } catch (error) {
        console.warn(`Mise à jour Habous de ${filename} impossible (repli local conservé) :`, error);
        habousMemoryCache.set(filename, { value: local, expires: Date.now() + HABOUS_ERROR_BACKOFF_MS });
        return local;
      }
    }
  }

  if (canAttemptHabousSync(filename, forceRefresh)) {
    try {
      return await downloadAndCacheHabous<Schedule>(filename, (parsed) => validateSchedule(parsed, year, month, filename));
    } catch (error) {
      const local = await readJsObject<Schedule>(filename, false);
      if (local) {
        validateSchedule(local, year, month, filename);
        console.warn(`Téléchargement Habous de ${filename} impossible (repli local conservé) :`, error);
        return local;
      }
      throw new Error(`Fichier Habous absent : ${filename}`, { cause: error });
    }
  }

  throw new Error(`Fichier Habous absent : ${filename}`);
}

async function getHijriCalendar(options?: { forceRefresh?: boolean }): Promise<HijriCalendar | null> {
  const filename = 'hijri.js';
  const forceRefresh = options?.forceRefresh ?? false;

  if (!forceRefresh) {
    const cachedEntry = habousMemoryCache.get(filename);
    if (cachedEntry && cachedEntry.expires > Date.now()) return cachedEntry.value as HijriCalendar;
  }

  if (canAttemptHabousSync(filename, forceRefresh)) {
    try {
      return await downloadAndCacheHabous<HijriCalendar>(filename, validateHijriCalendar);
    } catch (error) {
      console.warn('Téléchargement Habous de hijri.js impossible :', error);
    }
  }

  const local = await readJsObject<HijriCalendar>(filename, false);
  if (local) {
    validateHijriCalendar(local);
    habousMemoryCache.set(filename, { value: local, expires: Date.now() + HABOUS_ERROR_BACKOFF_MS });
    return local;
  }
  return null;
}

async function habousDay(cityCode: string, date: string, adjustment: number): Promise<PrayerTimes> {
  const [, , day] = dateParts(date);
  let schedule = await getSchedule(date);
  let city = schedule.villes.find((item) => String(item.c) === cityCode);
  if (!city) throw new Error(`Code ville Habous inconnu : ${cityCode}`);
  if (!city.h[day - 1] && isHabousAutoSyncEnabled()) {
    const blockedUntil = habousFailureBackoff.get(`horaires-${date.slice(0, 7)}.js`) ?? 0;
    if (Date.now() >= blockedUntil) {
      schedule = await getSchedule(date, { forceRefresh: true });
      city = schedule.villes.find((item) => String(item.c) === cityCode) ?? city;
    }
  }
  const row = city.h[day - 1];
  if (!row || row.length !== 6) throw new Error(`Horaires Habous incomplets pour ${date} / ville ${cityCode}`);
  const calendar = await getHijriCalendar();
  const hijri = hijriDate(calendar, addDays(date, Math.max(-2, Math.min(2, adjustment))));
  return {
    ville: cityCode, date, hijriDay: hijri.day, hijriMonth: hijri.month,
    fajr: row[0], sunrise: row[1], dhuhr: row[2], asr: row[3], maghrib: row[4], isha: row[5],
    estimatedFrom: null,
  };
}

async function habousMonth(cityCode: string, date: string, adjustment: number): Promise<PrayerTimes[]> {
  const [year, month] = dateParts(date);
  const schedule = await getSchedule(date);
  const city = schedule.villes.find((item) => String(item.c) === cityCode);
  if (!city) throw new Error(`Code ville Habous inconnu : ${cityCode}`);
  const calendar = await getHijriCalendar();
  return Array.from({ length: city.h.length }, (_, index) => {
    const day = index + 1;
    const currentDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const row = city.h[index];
    if (!row || row.length !== 6) throw new Error(`Horaires Habous incomplets pour ${currentDate} / ville ${cityCode}`);
    const hijri = hijriDate(calendar, addDays(currentDate, Math.max(-2, Math.min(2, adjustment))));
    return {
      ville: cityCode, date: currentDate, hijriDay: hijri.day, hijriMonth: hijri.month,
      fajr: row[0], sunrise: row[1], dhuhr: row[2], asr: row[3], maghrib: row[4], isha: row[5],
      estimatedFrom: null,
    };
  });
}

async function habousCities(): Promise<City[]> {
  let schedule: Schedule | null = null;
  try {
    schedule = await getSchedule(localDate('UTC'));
  } catch (error) {
    console.warn('Chargement des villes Habous du mois courant impossible (repli sur le dernier fichier local) :', error);
  }
  if (!schedule) {
    let latest: string;
    try {
      const filenames = (await readdir(dataDirectory)).filter((name) => /^horaires-\d{4}-\d{2}\.js$/.test(name)).sort();
      latest = filenames.at(-1) ?? '';
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      latest = '';
    }
    if (!latest) {
      const index = await readFile(path.join(backendRoot, 'data', 'habous', 'index.txt'), 'utf8');
      latest = index.split(/\r?\n/).filter((name) => /^horaires-\d{4}-\d{2}\.js$/.test(name.trim())).map((name) => name.trim()).sort().at(-1) ?? '';
    }
    if (!latest) throw new Error('Index des fichiers Habous vide ou invalide.');
    schedule = await readJsObject<Schedule>(latest);
    const [, y, m] = /^horaires-(\d{4})-(\d{2})\.js$/.exec(latest)!;
    validateSchedule(schedule!, Number(y), Number(m), latest);
  }
  return schedule!.villes.map((item) => {
    const code = String(item.c);
    const names = HABOUS_CITY_NAMES[code];
    if (!names) throw new Error(`Noms français et anglais manquants pour la ville Habous ${code} (${item.n}).`);
    const matched = cities.find((city) => city.id === code || city.nameAr === item.n);
    return {
      id: code, name: names.fr, nameFr: names.fr, nameEn: names.en, nameAr: item.n,
      latitude: matched?.latitude ?? 0, longitude: matched?.longitude ?? 0,
    };
  });
}

const quranGet = async <T>(endpoint: string): Promise<T> => cached(`quran:${endpoint}`, async () => {
  const body = await fetchJson<{ code?: number; data?: T }>(`${quranBase}${endpoint}`, 'L’API du Coran');
  if (body.code !== 200 || body.data === undefined) throw new SourceUnavailable('L’API du Coran a renvoyé une réponse invalide.');
  return body.data;
});

async function surahs(): Promise<SurahInfo[]> {
  const data = await quranGet<Record<string, unknown>[]>('/surah');
  const list = data.map((item) => ({
    number: Number(item.number), nameAr: String(item.name), nameEn: String(item.englishName),
    meaning: String(item.englishNameTranslation), ayahCount: Number(item.numberOfAyahs), revelation: String(item.revelationType),
  }));
  if (!list.length) throw new SourceUnavailable('Liste des sourates vide.');
  return list;
}

async function surahContent(number: number, translation: string) {
  const data = await quranGet<Record<string, unknown>[]>(`/surah/${number}/editions/quran-uthmani,${translation}`);
  if (data.length < 2) throw new SourceUnavailable('Réponse inattendue de l’API du Coran.');
  const arabic = data[0];
  const arabicAyahs = arabic.ayahs as Record<string, unknown>[];
  const translatedAyahs = (data[1].ayahs ?? []) as Record<string, unknown>[];
  const bismillah = number !== 1 && number !== 9;
  const ayahs: Ayah[] = arabicAyahs.map((item, index) => {
    let text = String(item.text ?? '');
    if (bismillah && Number(item.numberInSurah) === 1) text = stripBismillah(text);
    return { number: Number(item.numberInSurah), ar: text, translation: String(translatedAyahs[index]?.text ?? '') };
  });
  return {
    number, nameAr: String(arabic.name), nameEn: String(arabic.englishName),
    meaning: String(arabic.englishNameTranslation), revelation: String(arabic.revelationType), bismillah, ayahs,
  };
}

type Reciter = { id: string; nameEn: string; nameAr: string; type: string };
async function reciters(): Promise<Reciter[]> {
  const data = await quranGet<Record<string, string>[]>('/edition/format/audio');
  const output: Reciter[] = [];
  for (const item of data) {
    if (item.language !== 'ar') continue;
    let type = item.type ?? 'versebyverse';
    if (type === 'translation') type = 'versebyverse';
    if (!['versebyverse', 'surahbysurah'].includes(type)) continue;
    const id = item.identifier ?? '';
    const nameEn = item.englishName ?? id;
    const lower = nameEn.toLowerCase();
    if (!id || nameEn === id || lower.includes('translation') || lower.includes('traduit')) continue;
    output.push({ id, nameEn, nameAr: item.name ?? '', type });
  }
  if ((env.QURAN_HIDE_VARIANTS ?? 'true') === 'true') {
    const ids = new Set(output.map((item) => item.id));
    for (let i = output.length - 1; i >= 0; i--) {
      const base = output[i].id.replace(/-\d+$/, '');
      if (base !== output[i].id && ids.has(base)) output.splice(i, 1);
    }
  }
  for (const entry of (env.QURAN_EXTRA_RECITERS ?? '').split(';')) {
    const [id, nameEn = '', nameAr = '', type = 'versebyverse'] = entry.trim().split('|').map((part) => part.trim());
    if (id && !output.some((item) => item.id === id)) output.push({ id, nameEn: nameEn || id, nameAr, type });
  }
  output.sort((a, b) => a.nameEn.localeCompare(b.nameEn));
  if (!output.length) throw new SourceUnavailable('Liste des récitateurs vide.');
  return output;
}

async function surahAudio(number: number, reciter: string) {
  const data = await quranGet<Record<string, unknown>>(`/surah/${number}/${reciter}`);
  const ayahs = (data.ayahs ?? []) as Record<string, string>[];
  const urls = ayahs.map((item) => item.audio ?? '');
  if (urls.some(Boolean)) return { mode: 'verse', surahUrl: '', ayahUrls: urls };
  if (data.audio) return { mode: 'surah', surahUrl: String(data.audio), ayahUrls: [] };
  throw new SourceUnavailable('Aucun audio disponible pour ce récitateur.');
}

async function quranEdition(edition: string): Promise<IndexedAyah[]> {
  return cached(`edition:${edition}`, async () => {
    const data = await quranGet<{ surahs: { number: number; ayahs: { numberInSurah: number; text: string }[] }[] }>(`/quran/${edition}`);
    const arabic = edition.startsWith('quran-');
    const out: IndexedAyah[] = [];
    for (const surah of data.surahs ?? []) {
      for (const ayah of surah.ayahs) {
        let text = ayah.text;
        if (arabic && ayah.numberInSurah === 1 && surah.number !== 1 && surah.number !== 9) text = stripBismillah(text);
        out.push({ surah: surah.number, ayah: ayah.numberInSurah, text, norm: normalizeText(text) });
      }
    }
    if (out.length < 6000) throw new SourceUnavailable(`Édition incomplète : ${edition}`);
    return out;
  });
}

async function searchQuran(query: string, translation: string, scope: string) {
  const normalized = normalizeText(query);
  if (normalized.length < 2) return { total: 0, hits: [] };
  const [arabic, translated, names] = await Promise.all([quranEdition('quran-uthmani'), quranEdition(translation), surahs()]);
  const namesByNumber = new Map(names.map((item) => [item.number, item]));
  const hits = [];
  let total = 0;
  const inArabic = scope !== 'tr';
  const inTranslation = scope !== 'ar';
  for (let i = 0; i < Math.min(arabic.length, translated.length); i++) {
    const a = arabic[i]; const t = translated[i];
    if (a.surah !== t.surah || a.ayah !== t.ayah) throw new SourceUnavailable('Éditions non alignées.');
    if ((inArabic && a.norm.includes(normalized)) || (inTranslation && t.norm.includes(normalized))) {
      total++;
      if (hits.length < 50) {
        const name = namesByNumber.get(a.surah);
        hits.push({ surah: a.surah, surahNameEn: name?.nameEn ?? '', surahNameAr: name?.nameAr ?? '', ayah: a.ayah, ar: a.text, translation: t.text });
      }
    }
  }
  return { total, hits };
}

const duaSources: Record<string, Record<string, string>> = {
  dhikr: { fr: 'https://fr.assabile.com/dua/dhikr-et-tasbih', en: 'https://www.assabile.com/dua/dhikr-and-tasbih', ar: 'https://ar.assabile.com/dua/fadl-at-tasbih' },
  istighfar: { fr: 'https://fr.assabile.com/dua/istighfar-et-repentir', en: 'https://www.assabile.com/dua/istighfar', ar: 'https://ar.assabile.com/dua/al-istighfar' },
  salawat: { fr: 'https://fr.assabile.com/dua/priere-sur-le-prophete', en: 'https://www.assabile.com/dua/salawat', ar: 'https://ar.assabile.com/dua/as-salat-ala-an-nabi' },
};

async function fetchDuas(source: string, lang: string): Promise<Dua[]> {
  const url = duaSources[source]?.[lang];
  if (!url) throw new SourceUnavailable(`Source d’invocations inconnue : ${source}/${lang}`);
  return cached(`dua:${source}:${lang}`, async () => {
    let html: string;
    try {
      const response = await fetch(url, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; PrayerTimesApp/1.0; usage personnel, cache 12h)' },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      html = await response.text();
    } catch (error) { throw new SourceUnavailable('Assabile est inaccessible.', { cause: error }); }
    const $ = cheerio.load(html);
    const out: Dua[] = [];
    $('article.dua[id]').each((_, element) => {
      const article = $(element);
      const id = article.attr('id') ?? '';
      if (!/^d\d+$/.test(id)) return;
      const parts: { text: string; rec: boolean }[] = [];
      article.find('.dua-ar span.dua-rec, .dua-ar span.dua-cons').each((__, span) => {
        const text = $(span).text();
        if (text) parts.push({ text, rec: $(span).hasClass('dua-rec') });
      });
      const arabic = (parts.length ? parts.map((part) => part.text).join(' ') : article.find('.dua-ar').text()).replace(/\s+/g, ' ').trim();
      const tl = article.find('.dua-tl .tl-p').first().text() || article.find('.dua-tl').children().first().text();
      const translation = `${article.find('.dua-consigne').text()} ${article.find('.dua-tr').text()}`.trim();
      const count = Number.parseInt(article.attr('data-total') ?? '', 10);
      const counter = /×\s*(\d+)/.exec(article.find('.dua-count').text());
      const reference = article.find('.dua-notes li').map((__, li) => $(li).text().trim()).get().filter(Boolean).join(' ').slice(0, 220);
      if (!arabic || (lang !== 'ar' && translation.length < 10)) return;
      out.push({
        id: id.slice(1), source, arabic, arabicParts: parts, phonetic: tl.trim(),
        translation: lang === 'ar' ? '' : translation,
        grade: article.find('.dua-degre').text().trim(),
        times: Number.isFinite(count) ? Math.max(1, count) : Number(counter?.[1] ?? 1),
        reference, url: `${url}#${id}`,
      });
    });
    if (!out.length) throw new SourceUnavailable(`Aucune invocation reconnue sur ${url} : structure de la page modifiée ?`);
    return out;
  });
}

async function pickDua(lang: string, seed: number): Promise<Dua> {
  const order = Object.keys(duaSources).sort((a, b) => hash(`${seed}:${a}`) - hash(`${seed}:${b}`));
  for (const source of order) {
    try {
      const base = await fetchDuas(source, 'fr');
      if (!base.length) continue;
      const selected = base[Math.abs(hash(String(seed))) % base.length];
      if (lang === 'fr') return selected;
      try {
        const localized = (await fetchDuas(source, lang)).find((item) => item.id === selected.id);
        if (localized) return {
          ...localized,
          grade: localized.grade || selected.grade,
          times: localized.times > 1 ? localized.times : selected.times,
        };
      } catch (error) {
        if (!(error instanceof SourceUnavailable)) throw error;
      }
      return selected;
    } catch (error) {
      if (!(error instanceof SourceUnavailable)) throw error;
    }
  }
  throw new SourceUnavailable('Aucune source d’invocations n’est disponible.');
}

function hash(value: string): number {
  let result = 0;
  for (let i = 0; i < value.length; i++) result = (Math.imul(31, result) + value.charCodeAt(i)) | 0;
  return result;
}

async function freshRadioToken() {
  const streamBase = env.RADIO_STREAM_BASE ?? 'https://cdn.live.easybroadcast.io/live/radio_med_VI/chunks.m3u8';
  const tokenEndpoint = env.RADIO_TOKEN_ENDPOINT ?? 'https://token.easybroadcast.io/all';
  const url = new URL(tokenEndpoint);
  url.searchParams.set('url', streamBase);
  let params: string;
  try {
const response = await fetch(url, {
  signal: AbortSignal.timeout(10_000),
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': '*/*',
    'Origin': 'https://snrtlive.ma',
    'Referer': 'https://snrtlive.ma'
  }
});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    params = (await response.text()).trim();
  } catch (error) { throw new SourceUnavailable('Impossible de renouveler le token de la radio.', { cause: error }); }
  if (!params) throw new SourceUnavailable('Réponse vide du service EasyBroadcast.');
  if (params.startsWith('?')) params = params.slice(1);
  if (!params.trim() || /[\n\r<>]/.test(params)) throw new SourceUnavailable('Réponse EasyBroadcast invalide.');
  const tokenPathRaw = /(?:^|&)token_path=([^&]*)/.exec(params)?.[1];
  const expiresRaw = /(?:^|&)expires=([^&]*)/.exec(params)?.[1];
  const token = /(?:^|&)token=([^&]*)/.exec(params)?.[1];
  const expires = Number(expiresRaw);
  if (!token || !tokenPathRaw || !expiresRaw || !Number.isSafeInteger(expires)) throw new SourceUnavailable('Paramètres EasyBroadcast incomplets.');
  if (expires <= Math.floor(Date.now() / 1000)) throw new SourceUnavailable('Le token EasyBroadcast est déjà expiré.');
  const completeUrl = `${streamBase}${streamBase.includes('?') ? '&' : '?'}${params}`;
  let tokenPath: string;
  try { tokenPath = decodeURIComponent(tokenPathRaw.replace(/\+/g, ' ')); } catch (error) {
    throw new SourceUnavailable('token_path EasyBroadcast invalide.', { cause: error });
  }
  return { url: completeUrl, tokenPath, expires, refreshAfterSeconds: 300 };
}

async function refreshHabous(): Promise<void> {
  if (!isHabousAutoSyncEnabled()) return;
  const [year, month] = dateParts(localDate(env.HABOUS_TIME_ZONE ?? 'Africa/Casablanca'));
  const filename = `horaires-${year}-${String(month).padStart(2, '0')}.js`;
  try {
    await downloadAndCacheHabous<Schedule>(filename, (root) => validateSchedule(root, year, month, filename));
    console.info(`Fichier Habous ${filename} téléchargé et validé.`);
  } catch (error) { console.warn(`Téléchargement Habous de ${filename} impossible :`, error); }
  try {
    await downloadAndCacheHabous<HijriCalendar>('hijri.js', validateHijriCalendar);
  } catch (error) { console.warn('Téléchargement Habous de hijri.js impossible :', error); }
}

const app = express();
const allowedOrigins = (env.APP_CORS_ALLOWED_ORIGINS ?? 'http://localhost:5173').split(',').map((origin) => origin.trim());
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    res.setHeader('Access-Control-Max-Age', '3600');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/api/prayertimes', async (req, res, next) => {
  try {
    const ville = queryString(req, 'ville', '58');
    const source = queryString(req, 'source', 'ALADHAN').toUpperCase();
    const adjustment = validateInt(queryString(req, 'hijriAdjustment', '0'), 'hijriAdjustment', -2, 2);
    const date = localDate(source === 'HABOUS' ? 'UTC' : 'Africa/Casablanca');
    res.json(source === 'HABOUS' ? await habousDay(ville, date, adjustment) : await aladhanDay(ville, date));
  } catch (error) { next(error); }
});

app.get('/api/prayertimes/month', async (req, res, next) => {
  try {
    const ville = queryString(req, 'ville', '58');
    const source = queryString(req, 'source', 'ALADHAN').toUpperCase();
    const adjustment = validateInt(queryString(req, 'hijriAdjustment', '0'), 'hijriAdjustment', -2, 2);
    const date = localDate(source === 'HABOUS' ? 'UTC' : 'Africa/Casablanca');
    if (source !== 'HABOUS') return res.json(await aladhanMonth(ville, date));
    res.json(await habousMonth(ville, date, adjustment));
  } catch (error) { next(error); }
});

app.get('/api/cities', async (req, res, next) => {
  try {
    res.json(queryString(req, 'source', 'ALADHAN').toUpperCase() === 'HABOUS' ? await habousCities() : cities);
  } catch (error) { next(error); }
});

app.get('/api/quran/surahs', async (_req, res, next) => {
  try { res.json(await surahs()); } catch (error) { next(error); }
});
app.get('/api/quran/surah/:number', async (req, res, next) => {
  try {
    const number = validateInt(req.params.number, 'number', 1, 114);
    const translation = queryString(req, 'translation', 'fr.hamidullah');
    if (!/^[a-z]{2}\.[a-z0-9_-]{2,30}$/.test(translation)) throw new Error('Paramètre invalide : translation');
    res.json(await surahContent(number, translation));
  } catch (error) { next(error); }
});
app.get('/api/quran/surah/:number/audio', async (req, res, next) => {
  try {
    const number = validateInt(req.params.number, 'number', 1, 114);
    const reciter = queryString(req, 'reciter', 'ar.alafasy');
    if (!/^ar\.[a-z0-9_-]{3,30}$/.test(reciter)) throw new Error('Paramètre invalide : reciter');
    res.json(await surahAudio(number, reciter));
  } catch (error) { next(error); }
});
app.get('/api/quran/reciters', async (_req, res, next) => {
  try { res.json(await reciters()); } catch (error) { next(error); }
});
app.get('/api/quran/search', async (req, res, next) => {
  try {
    const query = queryString(req, 'q');
    const translation = queryString(req, 'translation', 'fr.hamidullah');
    const scope = queryString(req, 'scope', 'all');
    if (query.length < 2 || query.length > 60) throw new Error('Paramètre invalide : q');
    if (!/^[a-z]{2}\.[a-z0-9_-]{2,30}$/.test(translation)) throw new Error('Paramètre invalide : translation');
    if (!/^(all|ar|tr)$/.test(scope)) throw new Error('Paramètre invalide : scope');
    res.json(await searchQuran(query, translation, scope));
  } catch (error) { next(error); }
});

app.get('/api/duas/daily', async (req, res, next) => {
  try {
    const lang = queryString(req, 'lang', 'fr');
    if (!/^(fr|en|ar)$/.test(lang)) throw new Error('Paramètre invalide : lang');
    const date = localDate('Africa/Casablanca');
    res.json(await cached(`duaDaily:${date}:${lang}`, () => pickDua(lang, hash(date) * 7919 + 17)));
  } catch (error) { next(error); }
});
app.get('/api/duas/random', async (req, res, next) => {
  try {
    const lang = queryString(req, 'lang', 'fr');
    if (!/^(fr|en|ar)$/.test(lang)) throw new Error('Paramètre invalide : lang');
    res.json(await pickDua(lang, Date.now() + Math.random() * 1_000_000));
  } catch (error) { next(error); }
});
app.get('/api/radio/token', async (_req, res, next) => {
  try { res.setHeader('Cache-Control', 'no-store'); res.json(await freshRadioToken()); } catch (error) { next(error); }
});

app.use((_req, res) => res.status(404).json({ error: 'Route introuvable.' }));
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = error instanceof Error ? error.message : 'Erreur interne.';
  if (error instanceof SourceUnavailable) {
    console.warn('Source indisponible :', error.message, error.cause ?? '');
    return res.status(502).json({ error: message, cause: error.cause instanceof Error ? error.cause.toString() : '' });
  }
  if (error instanceof SyntaxError) return res.status(400).json({ error: message });
  if (/^(Paramètre|Code ville Habous inconnu)/.test(message)) return res.status(400).json({ error: message });
  if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
    console.warn('Données locales indisponibles :', message);
    return res.status(503).json({ error: message });
  }
  if (/^(Fichier|Index des fichiers Habous|Calendrier Habous|Horaires Habous|Format horaire Habous|Code ville)/.test(message)) {
    console.warn('Données locales indisponibles :', message);
    return res.status(503).json({ error: message });
  }
  console.error('Erreur serveur :', error);
  return res.status(500).json({ error: message });
});

const server = createServer(app);
if (process.env.VERCEL !== '1') {
  void refreshHabous();
  server.listen(port, () => console.info(`Prayer API (TypeScript) listening on http://localhost:${port}`));
  scheduleDailyRefresh();
}

function scheduleDailyRefresh(): void {
  const zone = env.HABOUS_TIME_ZONE ?? 'Africa/Casablanca';
  const now = new Date();
  const local = new Date(now.toLocaleString('en-US', { timeZone: zone }));
  const target = new Date(local);
  target.setHours(3, 15, 0, 0);
  if (target <= local) target.setDate(target.getDate() + 1);
  const delay = Math.max(1000, target.getTime() - local.getTime());
  setTimeout(() => {
    void refreshHabous().finally(scheduleDailyRefresh);
  }, delay).unref();
}

export default app;
