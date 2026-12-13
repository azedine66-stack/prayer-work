export const PRAYER_TIME_KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type PrayerTimeKey = (typeof PRAYER_TIME_KEYS)[number];
export type PrayerTimeAdjustments = Record<PrayerTimeKey, number>;

export interface PrayerTimes {
  ville: string;
  date: string; // YYYY-MM-DD
  hijriDay: number;
  hijriMonth: string;
  estimatedFrom?: string | null; // renseigné si les horaires du jour ne sont pas encore publiés (ce sont ceux de cette date)
  fajr: string;
  sunrise: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
}

export interface City {
  id: string; name: string; nameFr?: string; nameEn?: string; nameAr?: string;
  latitude: number; longitude: number;
}

export interface SurahInfo { number: number; nameAr: string; nameEn: string; meaning: string; ayahCount: number; revelation: string; }
export interface Ayah { number: number; ar: string; translation: string; }
export interface SurahContent {
  number: number; nameAr: string; nameEn: string; meaning: string; revelation: string;
  bismillah: boolean; ayahs: Ayah[];
}

export interface SearchHit { surah: number; surahNameEn: string; surahNameAr: string; ayah: number; ar: string; translation: string; }
export interface SearchResponse { total: number; hits: SearchHit[]; }

export interface ReciterInfo { id: string; nameEn: string; nameAr: string; type: string; }
export interface SurahAudio { mode: 'verse' | 'surah'; surahUrl: string; ayahUrls: string[]; }

export interface Dua {
  id: string; source: 'dhikr' | 'istighfar' | 'salawat' | string;
  arabic: string; arabicParts?: { text: string; rec: boolean }[]; phonetic: string; translation: string;
  grade: string; times: number; reference: string; url: string;
}
