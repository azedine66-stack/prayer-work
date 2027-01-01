import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { detectLang, type Lang } from './i18n';
import { PRAYER_TIME_KEYS, type PrayerTimeAdjustments } from './types';

export interface CityDisplayOverride {
  forVille: string;
  name: string;
  nameFr?: string;
  nameEn?: string;
  nameAr?: string;
}

export interface Settings {
  ville: string;
  cityDisplay?: CityDisplayOverride | null;
  theme: keyof typeof THEMES;
  fontFamily: 'system' | 'serif' | 'amiri';
  tz: string;
  hour12: boolean;
  adhan: boolean;
  adhanSrc: string;
  notif: boolean;
  preAlertMin: number; // 0 = désactivé
  bgOverlay: number;   // 0-90 : opacité du voile posé sur l'image de fond
  bgPreset: string;    // 'none' ou identifiant d'un fond intégré (backgrounds.ts)
  version: number;     // version du format des réglages (voir SETTINGS_VERSION)
  lang: Lang;          // langue de l'interface : fr | en | ar
  prayerSource: 'HABOUS' | 'ALADHAN';
  hijriAdjustment: number; // correction manuelle de la date hijri : -2 à +2 jours
  prayerTimeAdjustments: PrayerTimeAdjustments;
  textSize: number;
  layoutSpacing: number;
  pageBodyWidth: number;
  madhhab: 'SHAFI' | 'HANAFI';
  invocationSources: { id: string; name: string; kind: 'local' | 'url'; status: string; content?: string }[];
  localInvocationPriority: boolean;
  invocationRules: Record<string, { size: number; color: string; font: string }>;
  scrollEnabled: boolean;
  scrollDirection: 'horizontal' | 'vertical';
  scrollSpeed: number;
  invocationChangeEnabled: boolean;
  invocationChangeInterval: number;
  invocationChangeUnit: 'seconds' | 'minutes';
  radioAutoplay: boolean;
  radioBehavior: 'manual' | 'remember';
  radioEffect: 'none' | 'laser' | 'frosted' | 'light' | 'aurora';
  reciter: string;
  translation: string;
  quranAutoplay: boolean;
  quranRepeat: boolean;
  clockSpeakOnLaunch: boolean;
  clockSpeakInterval: 0 | 15 | 30 | 60;
  clockSpeakMessage: string;
  speechVoiceURI: string;
  speechRate: number;
  speechPitch: number;
  speechVolume: number;
  alarmEnabled: boolean;
  alarmRepeat: 'once' | 'daily' | 'weekly';
  alarmDate: string;
  alarmTime: string;
  alarmWeekday: number;
  alarmMessage: string;
}

export const THEMES = {
  emeraude: { page: 'bg-emerald-50 text-slate-800', card: 'bg-white', radio: 'bg-gradient-to-br from-emerald-100 via-white to-emerald-200 text-slate-800', accent: 'bg-emerald-600 text-white', ring: 'ring-emerald-500', muted: 'text-emerald-700', today: 'bg-gray-200', overlay: 'bg-emerald-50' },
  indigo:   { page: 'bg-indigo-50 text-slate-800',  card: 'bg-white', radio: 'bg-gradient-to-br from-indigo-100 via-white to-violet-200 text-slate-800', accent: 'bg-indigo-600 text-white',  ring: 'ring-indigo-500',  muted: 'text-indigo-700', today: 'bg-gray-200', overlay: 'bg-indigo-50' },
  sable:    { page: 'bg-amber-50 text-stone-800',   card: 'bg-white', radio: 'bg-gradient-to-br from-amber-100 via-white to-orange-200 text-stone-800', accent: 'bg-amber-600 text-white',   ring: 'ring-amber-500',   muted: 'text-amber-700', today: 'bg-stone-200', overlay: 'bg-amber-50' },
  nuit:     { page: 'bg-slate-900 text-slate-100',  card: 'bg-slate-800', radio: 'bg-gradient-to-br from-slate-800 via-slate-900 to-sky-950 text-slate-100', accent: 'bg-sky-500 text-white', ring: 'ring-sky-400',     muted: 'text-sky-300', today: 'bg-slate-600', overlay: 'bg-slate-900' },
  vertor: { page: 'bg-[#f4f7f5] text-[#193a32]', card: 'border border-[#e2ebe6] bg-white text-[#203c35]', radio: 'bg-gradient-to-br from-[#e8f2ec] via-white to-[#c9ddd2] text-[#193a32]', accent: 'bg-[#0f5b46] text-white', ring: 'ring-[#d2a84a]', muted: 'text-[#52796d]', today: 'bg-[#e8f2ec]', overlay: 'bg-[#f4f7f5]' },
  brunOr: { page: 'bg-[#2a1c13] text-[#fff7e6]', card: 'border border-[#72552d] bg-[#3a291d] text-[#fff8e9]', radio: 'bg-gradient-to-br from-[#49331f] via-[#3a291d] to-[#21150f] text-[#fff8e9]', accent: 'bg-[#b88a3b] text-[#21170e]', ring: 'ring-[#ddb85f]', muted: 'text-[#d9bd83]', today: 'bg-[#543b24]', overlay: 'bg-[#21150f]' },
} as const;

export const ADHANS = [
  { label: 'adhan.takbir', src: '/adhan/takbir.mp3' }, // premier de la liste = choix par défaut
  { label: 'adhan.makkah', src: '/adhan/makkah.mp3' },
  { label: 'adhan.madinah', src: '/adhan/madinah.mp3' },
  { label: 'adhan.fajr', src: '/adhan/fajr.mp3' },
];

// v2 : l'adhan par défaut devient Takbir ; appliqué une seule fois aux réglages déjà enregistrés.
// Pour une future migration unique, incrémenter ce numéro et ajouter son traitement dans useSettings.
const SETTINGS_VERSION = 4;

const DEFAULTS: Settings = {
  ville: '58', theme: 'brunOr', fontFamily: 'system', tz: 'UTC', hour12: false,
  adhan: true, adhanSrc: ADHANS[0].src, notif: true, preAlertMin: 5, bgOverlay: 45, bgPreset: 'none', version: SETTINGS_VERSION, lang: 'fr', prayerSource: 'HABOUS', hijriAdjustment: 0, prayerTimeAdjustments: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 }, textSize: 100, layoutSpacing: 100, pageBodyWidth: 80, madhhab: 'SHAFI', invocationSources: [], localInvocationPriority: false, invocationRules: Object.fromEntries(['{}','[]','quotes','french'].map(k => [k,{size:120,color:'#334155',font:'serif'}])), scrollEnabled: false, scrollDirection: 'vertical', scrollSpeed: 30, invocationChangeEnabled: true, invocationChangeInterval: 15,   invocationChangeUnit: 'minutes', radioAutoplay: true, radioBehavior: 'remember', radioEffect: 'light', reciter: 'ar.alafasy', translation: 'fr.hamidullah', quranAutoplay: false, quranRepeat: false,
  clockSpeakOnLaunch: true, clockSpeakInterval: 15, clockSpeakMessage: '', speechVoiceURI: '', speechRate: 1, speechPitch: 1, speechVolume: 1,
  alarmEnabled: false, alarmRepeat: 'once', alarmDate: '', alarmTime: '08:00', alarmWeekday: 1, alarmMessage: '',
};

type DisplayDefaults = Pick<Settings, 'textSize' | 'layoutSpacing' | 'pageBodyWidth'>;

function getDisplayDefaults(): DisplayDefaults {
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const isSmartphone = /iPhone|iPod|Android.*Mobile|Windows Phone|IEMobile|BlackBerry|Opera Mini/i.test(userAgent);
  return isSmartphone
    ? { textSize: 90, layoutSpacing: 90, pageBodyWidth: 90 }
    : { textSize: 100, layoutSpacing: 100, pageBodyWidth: 80 };
}

export function useSettings(): [Settings, (s: Settings) => void] {
  const [s, set] = useState<Settings>(() => {
    const displayDefaults = getDisplayDefaults();
    try {
      const raw = localStorage.getItem('settings');
      const saved = JSON.parse(raw ?? '{}');
      const merged: Settings = { ...DEFAULTS, ...(Capacitor.isNativePlatform() ? { notif: false } : {}), ...saved, ...displayDefaults };
      merged.alarmDate ||= new Intl.DateTimeFormat('en-CA', { timeZone: merged.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      merged.prayerTimeAdjustments = { ...DEFAULTS.prayerTimeAdjustments };
      for (const key of PRAYER_TIME_KEYS) {
        const value = Number(saved.prayerTimeAdjustments?.[key]);
        if (Number.isFinite(value)) merged.prayerTimeAdjustments[key] = Math.max(-30, Math.min(30, Math.trunc(value)));
      }
      try {
        const quranSaved = JSON.parse(localStorage.getItem('quran') ?? '{}');
        if (!saved.reciter && quranSaved.reciter) merged.reciter = quranSaved.reciter;
        if (!saved.translation && quranSaved.tr) merged.translation = quranSaved.tr;
      } catch { /* Keep the defaults if old Quran preferences are malformed. */ }
      // Utilisateurs existants : français (comme avant) ; nouveaux utilisateurs : langue du navigateur
      if (!saved.lang) merged.lang = raw ? 'fr' : detectLang();
      const savedVersion = Number(saved.version ?? 1);
      if (savedVersion < 3) merged.adhanSrc = ADHANS[0].src;
      if (savedVersion < SETTINGS_VERSION) {   // migration unique
        merged.version = SETTINGS_VERSION;
        localStorage.setItem('settings', JSON.stringify(merged));
      }
      merged.invocationSources ??= []; merged.localInvocationPriority ??= false; merged.invocationRules ??= DEFAULTS.invocationRules;
      merged.fontFamily ??= 'serif';
      merged.textSize ??= displayDefaults.textSize; merged.layoutSpacing ??= displayDefaults.layoutSpacing; merged.pageBodyWidth ??= displayDefaults.pageBodyWidth; merged.madhhab ??= 'SHAFI'; merged.scrollEnabled ??= false; merged.scrollDirection ??= 'vertical'; merged.scrollSpeed ??= 30;
      merged.invocationChangeEnabled ??= false; merged.invocationChangeInterval ??= 1; merged.invocationChangeUnit ??= 'minutes';
      merged.radioAutoplay ??= false; merged.radioBehavior ??= 'manual'; merged.radioEffect ??= 'none'; merged.reciter ||= 'ar.alafasy'; merged.translation ||= 'fr.hamidullah'; merged.quranAutoplay ??= false; merged.quranRepeat ??= false;
      merged.clockSpeakOnLaunch ??= true; merged.clockSpeakInterval ??= 0; merged.clockSpeakMessage ??= ''; merged.speechVoiceURI ??= ''; merged.speechRate ??= 1; merged.speechPitch ??= 1; merged.speechVolume ??= 1;
      merged.alarmEnabled ??= false; merged.alarmRepeat ??= 'once'; merged.alarmTime ??= '08:00'; merged.alarmWeekday ??= 1; merged.alarmMessage ??= '';
      return merged;
    } catch { return { ...DEFAULTS, ...displayDefaults }; }
  });
  const save = (n: Settings) => { set(n); localStorage.setItem('settings', JSON.stringify(n)); };
  return [s, save];
}

export type Theme = (typeof THEMES)[keyof typeof THEMES];
