import { registerPlugin, Capacitor } from '@capacitor/core';
import type { Lang } from './i18n';

const LOCALES: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' };

export interface VoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
}

export interface NativeTextToSpeechPlugin {
  getVoices(): Promise<{ voices: VoiceOption[] }>;
  speak(options: {
    text: string;
    lang?: string;
    voiceURI?: string;
    rate?: number;
    pitch?: number;
    volume?: number;
  }): Promise<void>;
  stop(): Promise<void>;
}

const NativeTTS = registerPlugin<NativeTextToSpeechPlugin>('NativeTextToSpeech');

export interface SpeechOptions {
  lang: Lang;
  voiceURI: string;
  rate: number;
  pitch: number;
  volume: number;
}

export async function fetchInstalledVoices(): Promise<VoiceOption[]> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await NativeTTS.getVoices();
      if (res && Array.isArray(res.voices) && res.voices.length > 0) {
        return res.voices;
      }
    } catch (err) {
      console.warn('Native getVoices failed, falling back', err);
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const voices = window.speechSynthesis.getVoices();
    return voices.map((v) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
    }));
  }
  return [];
}

export function getInstalledVoices(): VoiceOption[] {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    return window.speechSynthesis.getVoices().map((v) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
    }));
  }
  return [];
}

export function getClockTime(date: Date, timeZone: string, lang: Lang, hour12 = false): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value ?? 0);
  const hour = part('hour');
  const minute = part('minute');

  if (lang === 'en') {
    return new Intl.DateTimeFormat(LOCALES.en, {
      timeZone, hour: 'numeric', minute: '2-digit', hour12: true,
    }).format(date);
  }
  if (lang === 'fr') {
    if (hour === 0 && minute === 0) return 'minuit pile';
    if (hour === 12 && minute === 0) return 'midi pile';
    const spokenHour = hour12 ? (hour % 12 || 12) : hour;
    const period = hour12 ? (hour < 12 ? 'du matin' : hour < 18 ? 'de l’après-midi' : 'du soir') : '';
    const base = hour === 0 ? 'minuit' : hour === 12 ? 'midi' : `${spokenHour} heure${spokenHour === 1 ? '' : 's'}`;
    const minuteText = minute === 0 ? (hour12 ? '' : ' pile') : ` ${minute} minute${minute === 1 ? '' : 's'}`;
    return [base + minuteText, period].filter(Boolean).join(' ');
  }
  const spokenHour = hour12 ? (hour % 12 || 12) : hour;
  if (hour12 && hour === 0 && minute === 0) return 'منتصف الليل';
  if (hour12 && hour === 12 && minute === 0) return 'الظهر';
  const period = hour12 ? (hour < 12 ? 'صباحًا' : 'مساءً') : '';
  if (minute === 0) return [`الساعة ${spokenHour} تمامًا`, period].filter(Boolean).join(' ');
  return [`الساعة ${spokenHour} و ${minute} ${minute === 1 ? 'دقيقة' : 'دقائق'}`, period].filter(Boolean).join(' ');
}
export function formatClockAnnouncement(template: string, time: string): string {
  const message = template.trim();
  if (!message) return time;
  return message.includes('{time}') ? message.split('{time}').join(time) : `${message} ${time}`;
}

export function formatAlarmMessage(template: string, time: string): string {
  return template.split('{time}').join(time);
}

export function speakText(text: string, options: SpeechOptions, onError?: (err?: string) => void): boolean {
  if (!text || !text.trim()) return true;

  const locale = LOCALES[options.lang] ?? 'fr-FR';

  if (Capacitor.isNativePlatform()) {
    NativeTTS.speak({
      text,
      lang: locale,
      voiceURI: options.voiceURI,
      rate: options.rate,
      pitch: options.pitch,
      volume: options.volume,
    }).catch((err) => {
      const msg = typeof err === 'string' ? err : err?.message;
      onError?.(msg);
    });
    return true;
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    return false;
  }

  try {
    const synthesis = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = synthesis.getVoices();
    utterance.lang = locale;
    utterance.rate = options.rate;
    utterance.pitch = options.pitch;
    utterance.volume = options.volume;
    utterance.voice = voices.find((voice) => voice.voiceURI === options.voiceURI)
      ?? voices.find((voice) => voice.lang.toLowerCase() === locale.toLowerCase())
      ?? voices.find((voice) => voice.lang.toLowerCase().startsWith(`${options.lang}-`))
      ?? null;
    utterance.onerror = (event) => {
      if (event.error !== 'canceled' && event.error !== 'interrupted') onError?.();
    };

    synthesis.cancel();
    synthesis.speak(utterance);
    return true;
  } catch {
    onError?.();
    return false;
  }
}

export function stopSpeech(): void {
  if (Capacitor.isNativePlatform()) {
    NativeTTS.stop().catch(() => {});
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
