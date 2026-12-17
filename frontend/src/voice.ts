import type { Lang } from './i18n';

const LOCALES: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' };

export interface SpeechOptions {
  lang: Lang;
  voiceURI: string;
  rate: number;
  pitch: number;
  volume: number;
}

export function getInstalledVoices(): SpeechSynthesisVoice[] {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
    ? window.speechSynthesis.getVoices()
    : [];
}

export function getClockTime(date: Date, timeZone: string, lang: Lang): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  const hour = part('hour');
  const minute = part('minute');
 const seconde = part('second');
 
  if (hour === 12 && minute === 0) return lang === 'fr' ? 'midi pile' : lang === 'en' ? 'noon sharp' : 'الظهر تمامًا';
  if (hour === 0 && minute === 0) return lang === 'fr' ? 'minuit pile' : lang === 'en' ? 'midnight sharp' : 'منتصف الليل تمامًا';

  if (lang === 'fr') {
    if (hour === 0 || hour === 12) {
      const base = hour === 0 ? 'minuit' : 'midi';
      return `${base} ${minute} minute${minute === 1 ? '' : 's'} ${seconde} seconde${seconde === 1 ? '' : 's'}`;
    }
    return `${hour} heure${hour === 1 ? '' : 's'}${minute === 0 ? ' pile' : ` ${minute}`}`;
  }
  if (lang === 'en') {
    return new Intl.DateTimeFormat(LOCALES.en, {
      timeZone, hour: 'numeric', minute: '2-digit', hour12: true,
    }).format(date);
  }
  return `الساعة ${hour}:${String(minute).padStart(2, '0')}`;
}

export function formatClockAnnouncement(template: string, time: string): string {
  const message = template.trim();
  if (!message) return time;
  return message.includes('{time}') ? message.split('{time}').join(time) : `${message} ${time}`;
}

export function formatAlarmMessage(template: string, time: string): string {
  return template.split('{time}').join(time);
}

export function speakText(text: string, options: SpeechOptions, onError?: () => void): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    return false;
  }

  const synthesis = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(text);
  const locale = LOCALES[options.lang];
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
}
