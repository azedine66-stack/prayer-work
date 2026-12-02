import { t } from './i18n';
import type { City, Dua, PrayerTimes, ReciterInfo, SearchResponse, SurahAudio, SurahContent, SurahInfo } from './types';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(`${BASE}${path}`, { signal });
  if (!r.ok) {
    const body = await r.json().catch(() => null);
    throw new Error(
      r.status === 502
        ? `${body?.error ?? t('err.source')} ${t('err.retryLater')}`
        : body?.error ?? t('err.server', { n: r.status }),
    );
  }
  return r.json() as Promise<T>;
}

export const fetchToday = (ville: string, source: 'ALADHAN' | 'HABOUS' = 'ALADHAN', hijriAdjustment = 0, signal?: AbortSignal) =>
  get<PrayerTimes>(`/api/prayertimes?ville=${encodeURIComponent(ville)}&source=${source}&hijriAdjustment=${hijriAdjustment}`, signal);

export const fetchMonth = (ville: string, source: 'ALADHAN' | 'HABOUS' = 'ALADHAN', hijriAdjustment = 0, signal?: AbortSignal) =>
  get<PrayerTimes[]>(`/api/prayertimes/month?ville=${encodeURIComponent(ville)}&source=${source}&hijriAdjustment=${hijriAdjustment}`, signal);

export const fetchCities = (source: 'ALADHAN' | 'HABOUS' = 'ALADHAN', signal?: AbortSignal) => get<City[]>(`/api/cities?source=${source}`, signal);

export const fetchSurahs = (signal?: AbortSignal) => get<SurahInfo[]>('/api/quran/surahs', signal);

export const fetchSurah = (n: number, translation: string, signal?: AbortSignal) =>
  get<SurahContent>(`/api/quran/surah/${n}?translation=${translation}`, signal);

export const fetchAudio = (n: number, reciter: string, signal?: AbortSignal) =>
  get<SurahAudio>(`/api/quran/surah/${n}/audio?reciter=${reciter}`, signal);

export const searchQuran = (q: string, translation: string, scope: string, signal?: AbortSignal) =>
  get<SearchResponse>(`/api/quran/search?q=${encodeURIComponent(q)}&translation=${translation}&scope=${scope}`, signal);

export const fetchReciters = (signal?: AbortSignal) => get<ReciterInfo[]>('/api/quran/reciters', signal);

export const fetchDuaDaily = (lang: string, signal?: AbortSignal) => get<Dua>(`/api/duas/daily?lang=${lang}`, signal);

export const fetchDuaRandom = (lang: string, signal?: AbortSignal) => get<Dua>(`/api/duas/random?lang=${lang}`, signal);
