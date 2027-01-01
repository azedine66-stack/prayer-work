import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { fetchCities, fetchMonth, fetchToday } from './api';
import { CITIES } from './cities';
import DuaCard, { InvocationScroll } from './Dua';
import { PRESETS, presetStyle, type Preset } from './backgrounds';
import { LANGS, isRtl, setLang, t } from './i18n';
import { matchDetectedCity, normalizeCityName } from './location';
import { requestDevicePosition } from './deviceLocation';
import { isNative, listenForPreAlertAdhanDisable, requestNotificationPermission, stopNativeAdhan, syncPrayerNotifications } from './nativeNotifications';
import { syncBackgroundClock } from './nativeClock';
import { syncWidgetData, type WidgetScheduleDay } from './nativeWidget';
import { App as NativeApp } from '@capacitor/app';
import { ADHANS, THEMES, useSettings, type Settings } from './settings';
import {
  adjustPrayerTimes, dateKeyInTz, fmtCountdown, fmtTime, gregLabel, gregLabelOf, hijriLabel, hijriMonthName, adjustedHijriLabel, hijriPartsOf,
  learnHijriOffset, secsInTz, toSecs, weekdayName,
} from './time';
import { PRAYER_TIME_KEYS, type City, type PrayerTimeKey, type PrayerTimes } from './types';
import { fetchInstalledVoices, formatAlarmMessage, formatClockAnnouncement, getClockTime, getInstalledVoices, speakText, stopSpeech, type VoiceOption } from './voice';
import WeatherPanel, { usePrayerTemperatureMap } from './Weather';

const QuranReader = lazy(() => import('./Quran'));
const RadioPlayer = lazy(() => import('./RadioPlayer'));
const Qibla = lazy(() => import('./Qibla'));											

const KEYS = PRAYER_TIME_KEYS;
type Key = PrayerTimeKey;
type Tab = 'today'| 'quran' | 'weather' | 'radio' | 'qibla' | 'month' ;

const ELAPSED_WINDOW = 30 * 60; // durée d'affichage du minuteur « depuis l'heure de la prière »
const REMINDER_AT = 15 * 60;    // rappel jaune à partir de 15 min
const FONT_STACKS: Record<Settings['fontFamily'], string> = {
  system: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  amiri: "'Amiri', 'Traditional Arabic', serif",
};

// Nom de ville selon la langue, avec repli sur le catalogue existant.
const cityLabel = (c: { name: string; nameFr?: string; nameEn?: string; nameAr?: string }, lang: string = (isRtl() ? 'ar' : 'fr')) =>
  lang === 'ar' && c.nameAr ? c.nameAr : lang === 'en' ? c.nameEn ?? c.name : c.nameFr ?? c.name;

const habousMonthLabel = (m: string, lang: string) => {
  const names: Record<string, [string,string,string]> = { 'محرم':['Mouharram','Muharram','محرم'], 'صفر':['Safar','Safar','صفر'], 'ربيع الأول':['Rabi al-awwal','Rabi al-Awwal','ربيع الأول'], 'ربيع الآخر':['Rabi al-thani','Rabi al-Thani','ربيع الآخر'], 'جمادى الأولى':['Joumada al oula','Jumada al-Ula','جمادى الأولى'], 'جمادى الآخرة':['Joumada ath-thania','Jumada al-Akhirah','جمادى الآخرة'], 'رجب':['Rajab','Rajab','رجب'], 'شعبان':['Chaabane','Sha’ban','شعبان'], 'رمضان':['Ramadan','Ramadan','رمضان'], 'شوال':['Chawwal','Shawwal','شوال'], 'ذي القعدة':['Dhou al qi’da','Dhu al-Qadah','ذي القعدة'], 'ذي الحجة':['Dhou al hijja','Dhu al-Hijjah','ذي الحجة'] }; return names[m]?.[lang === 'ar' ? 2 : lang === 'en' ? 1 : 0] ?? m; };

const formatHijriForDay = (day: PrayerTimes, source: Settings['prayerSource'], lang: Settings['lang'], hijriAdjustment: number): string => {
  if (hijriAdjustment !== 0 && source !== 'HABOUS') {
    return adjustedHijriLabel(day.date, hijriAdjustment);
  }
  if (day.hijriDay > 0) {
    const monthLabel = source === 'HABOUS'
      ? habousMonthLabel(day.hijriMonth, lang)
      : lang === 'fr' ? day.hijriMonth : hijriMonthName(day.date);
    const yearLabel = hijriPartsOf(day.date, 0).year;
    return `${day.hijriDay} ${monthLabel} ${yearLabel}`;
  }
  return `≈ ${adjustedHijriLabel(day.date, 0)}`;
};

const widgetScheduleMeta = (s: Settings): string => {
  const adjKey = s.prayerSource === 'ALADHAN' ? JSON.stringify(s.prayerTimeAdjustments) : '';
  return `${s.ville}|${s.prayerSource}|${s.lang}|${s.hijriAdjustment}|${adjKey}`;
};

export default function App() {
  const [s, setS] = useSettings();
  setLang(s.lang); // la langue courante est lue par t() dans toute l'application
  const th = THEMES[s.theme];
  const preset = PRESETS.find((p) => p.id === s.bgPreset);
  const [tab, setTab] = useState<Tab>('today');
  const [showSettings, setShowSettings] = useState(false);
  const [quranSeen, setQuranSeen] = useState(false);
  const [radioSeen, setRadioSeen] = useState(false);
  const [positionMessage, setPositionMessage] = useState<string | null>(null);
  const [positionPending, setPositionPending] = useState(false);

  useEffect(() => {
    if (!positionMessage) return;
    const id = setTimeout(() => setPositionMessage(null), 15_000);
    return () => clearTimeout(id);
  }, [positionMessage]);
  // Image de fond : enregistrée à part (data URL) pour ne pas alourdir les réglages
  const [bgImage, setBgImageState] = useState<string | null>(() => {
    try { return localStorage.getItem('bgImage'); } catch { return null; }
  });
  const setBgImage = (v: string | null): boolean => {
    try {
      if (v) localStorage.setItem('bgImage', v); else localStorage.removeItem('bgImage');
      setBgImageState(v);
      return true;
    } catch { return false; } // stockage plein
  };
  const [times, setTimes] = useState<PrayerTimes | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => ({ secs: secsInTz(s.tz), date: dateKeyInTz(s.tz) }));
  const [banner, setBanner] = useState<string | null>(null);
  const [resumeCount, setResumeCount] = useState(0);
  const [cities, setCities] = useState(CITIES);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fired = useRef(new Set<string>());
  const spokenEvents = useRef(new Set<string>());
  const launchSpoken = useRef(false);
  const userInteracted = useRef(false);
  const widgetMonthKeyRef = useRef<string>('');

  const quitApp = useCallback(() => {
    if (isNative()) {
      void NativeApp.exitApp();
    } else if (typeof window !== 'undefined') {
      window.close();
      setBanner(t('app.quitWebHint'));
    }
  }, []);

  useEffect(() => {
    if (!isNative()) return;
    const listener = NativeApp.addListener('backButton', () => {
      if (showSettings) {
        setShowSettings(false);
      } else {
        void NativeApp.exitApp();
      }
    });
    return () => { void listener.then(handle => handle.remove()); };
  }, [showSettings]);

  useEffect(() => {
    if (!isNative()) return;
    const listener = NativeApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) setResumeCount(n => n + 1);
    });
    return () => { void listener.then(handle => handle.remove()); };
  }, []);

  useEffect(() => {
    if (!isNative()) return;
    void syncPrayerNotifications(s).catch(error => console.warn('Notification scheduling failed', error));
  }, [times?.date, s.notif, s.ville, s.prayerSource, s.hijriAdjustment, s.preAlertMin,
    s.prayerTimeAdjustments, s.adhan, s.adhanSrc, s.lang, resumeCount]);
  useEffect(() => {
    if (!isNative()) return;
    const stopLabel = t('notif.disableAdhan');
    let remove: (() => void) | undefined;
    void listenForPreAlertAdhanDisable(stopLabel, () => setBanner(t('notif.adhanSkipped')))
      .then(listener => { remove = () => { void listener.remove(); }; })
      .catch(error => console.warn('Could not register pre-alert action', error));
    return () => remove?.();
  }, [s.lang]);
  useEffect(() => {
    if (!isNative()) return;
    void syncBackgroundClock(s).catch(error => console.warn('Clock announcement scheduling failed', error));
  }, [s.clockSpeakInterval, s.clockSpeakMessage, s.tz, s.lang, s.hour12, s.speechVoiceURI, s.speechRate, s.speechPitch, s.speechVolume, resumeCount]);

  useEffect(() => {
    if (isNative()) return;
    const activate = () => { userInteracted.current = true; };
    window.addEventListener('pointerdown', activate, { once: true });
    window.addEventListener('keydown', activate, { once: true });
    return () => {
      window.removeEventListener('pointerdown', activate);
      window.removeEventListener('keydown', activate);
    };
  }, []);

  const say = useCallback((text: string) => {
    if (!isNative() && !userInteracted.current) return;
    const showSpeechNotice = (message: string) => {
      setBanner(message);
      setTimeout(() => setBanner(current => current === message ? null : current), 15_000);
    };
    const supported = speakText(text, {
      lang: s.lang, voiceURI: s.speechVoiceURI, rate: s.speechRate, pitch: s.speechPitch, volume: s.speechVolume,
    }, () => showSpeechNotice(t('set.speechError')));
    if (!supported) showSpeechNotice(t('set.speechUnavailable'));
  }, [s.lang, s.speechVoiceURI, s.speechRate, s.speechPitch, s.speechVolume]);

  // Langue : attributs du document (sens de lecture, titre)
  useEffect(() => {
    document.documentElement.lang = s.lang;
    document.documentElement.dir = isRtl(s.lang) ? 'rtl' : 'ltr';
    document.title = t('app.title');
  }, [s.lang]);

  // Catalogue local de villes marocaines (coordonnées pour AlAdhan et Open-Meteo)
  useEffect(() => {
    fetchCities(s.prayerSource).then((items) => {
      const previous = cities.find((c) => c.id === s.ville) ?? CITIES.find((c) => c.id === s.ville);
      setCities(items);
      if (!items.some((c) => c.id === s.ville)) {
        const same = previous && items.find((c) => normalizeCityName(c.name) === normalizeCityName(previous.name) || (!!c.nameAr && !!previous.nameAr && c.nameAr === previous.nameAr));
        const nextVille = same?.id ?? (items.some((c) => c.id === '58') ? '58' : items[0]?.id ?? s.ville);
        const nextDisplay = s.cityDisplay && s.cityDisplay.forVille === s.ville && same
          ? { ...s.cityDisplay, forVille: nextVille }
          : null;
        setS({ ...s, ville: nextVille, cityDisplay: nextDisplay });
      }
    }).catch(() => {});
    // source changes trigger a city catalog refresh; do not re-fetch on each setting update
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.prayerSource]);

  useEffect(() => {
    if (tab === 'quran') setQuranSeen(true);
    if (tab === 'radio') setRadioSeen(true);
  }, [tab]);

  // Horloge (1 s) dans le fuseau choisi
  useEffect(() => {
    const id = setInterval(() => setNow({ secs: secsInTz(s.tz), date: dateKeyInTz(s.tz) }), 1000);
    return () => clearInterval(id);
  }, [s.tz]);

  useEffect(() => {
    if (launchSpoken.current) return;
    launchSpoken.current = true;
    if (!s.clockSpeakOnLaunch) return;
    const minute = Math.floor(now.secs / 60);
    if (!isNative() && s.clockSpeakInterval > 0 && minute % s.clockSpeakInterval === 0) {
      spokenEvents.current.add(`clock-${now.date}-${minute}-${s.clockSpeakInterval}`);
    }
    const time = getClockTime(new Date(), s.tz, s.lang, s.hour12);
    say(formatClockAnnouncement(s.clockSpeakMessage.trim() || t('clock.defaultTemplate'), time));
    // Announce once at startup using the initial persisted settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const minute = Math.floor(now.secs / 60);
    const hour = Math.floor(now.secs / 3600);
    const minuteOfHour = Math.floor((now.secs % 3600) / 60);
    const hhmm = `${String(hour).padStart(2, '0')}:${String(minuteOfHour).padStart(2, '0')}`;
    if (!isNative() && s.clockSpeakInterval > 0 && minute % s.clockSpeakInterval === 0) {
      const eventId = `clock-${now.date}-${minute}-${s.clockSpeakInterval}`;
      if (!spokenEvents.current.has(eventId)) {
        spokenEvents.current.add(eventId);
        const time = getClockTime(new Date(), s.tz, s.lang, s.hour12);
        say(formatClockAnnouncement(s.clockSpeakMessage.trim() || t('clock.defaultTemplate'), time));
      }
    }

    if (!s.alarmEnabled || now.secs % 60 !== 0 || s.alarmTime !== hhmm) return;
    const weekday = new Date(`${now.date}T00:00:00Z`).getUTCDay();
    const alarmIsDue = s.alarmRepeat === 'once'
      ? s.alarmDate === now.date
      : s.alarmRepeat === 'daily' || s.alarmWeekday === weekday;
    if (!alarmIsDue) return;

    const eventId = `alarm-${now.date}-${s.alarmTime}`;
    if (spokenEvents.current.has(eventId)) return;
    spokenEvents.current.add(eventId);
    const time = getClockTime(new Date(), s.tz, s.lang, s.hour12);
    say(formatAlarmMessage(s.alarmMessage.trim() || t('set.alarmTestFallback'), time));
    if (s.alarmRepeat === 'once') setS({ ...s, alarmEnabled: false });
  }, [now, s, say, setS]);

  // Appel API (loading / erreur)
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError(null);
    try { setTimes(await fetchToday(s.ville, s.prayerSource, s.hijriAdjustment, signal)); }
    catch (e) { if ((e as Error).name !== 'AbortError') setError((e as Error).message || t('err.network')); }
    finally { setLoading(false); }
  }, [s.ville, s.prayerSource, s.hijriAdjustment]);

  useEffect(() => { const c = new AbortController(); load(c.signal); return () => c.abort(); }, [load]);
  // Nouveau jour -> on recharge
  useEffect(() => { if (times && times.date !== now.date) load(); /* eslint-disable-next-line */ }, [now.date]);
  // Date hijri reçue depuis AlAdhan -> on mémorise l'écart avec le calendrier local
  useEffect(() => { if (s.prayerSource === 'ALADHAN' && times && times.hijriDay > 0) learnHijriOffset(times.date, times.hijriDay); }, [times, s.prayerSource]);
  // Actualisation périodique si le service signale des horaires estimés
  useEffect(() => {
    if (!times?.estimatedFrom) return;
    const id = setInterval(() => load(), 30 * 60 * 1000);
    return () => clearInterval(id);
  }, [times?.estimatedFrom, load]);

  const displayTimes = useMemo(
    () => times && s.prayerSource === 'ALADHAN' ? adjustPrayerTimes(times, s.prayerTimeAdjustments) : times,
    [times, s.prayerSource, s.prayerTimeAdjustments],
  );
  const list = useMemo(
    () => (displayTimes ? KEYS.map((key) => ({ key, label: t('prayer.' + key), time: displayTimes[key], secs: toSecs(displayTimes[key]) })) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [displayTimes, s.lang],
  );
  const nextIdx = list.findIndex((p) => p.secs > now.secs);          // -1 : toutes passées -> Fajr de demain
  const next = list.length ? list[nextIdx === -1 ? 0 : nextIdx] : null;
  const remaining = next ? (nextIdx === -1 ? next.secs + 86400 : next.secs) - now.secs : 0;
  const currentIdx = nextIdx <= 0 ? list.length - 1 : nextIdx - 1;   // avant Fajr -> Isha

  // Temps écoulé depuis l'heure de la prière en cours (Chourouk n'est pas une prière : pas de minuteur)
  const cur = list[currentIdx];
  const elapsed = cur ? (((now.secs - cur.secs) % 86400) + 86400) % 86400 : 0;
  const showElapsed = !!cur && cur.key !== 'sunrise' && elapsed < ELAPSED_WINDOW;

  // Alertes : adhan, notification, bannière, pré-alerte
  const ring = useCallback((key: Key, label: string, pre: boolean) => {
    const msg = pre ? t('banner.pre', { name: label, n: s.preAlertMin }) : t('banner.now', { name: label });
    setBanner(msg); setTimeout(() => setBanner(null), 15_000);
    if (!isNative() && !pre && s.adhan && key !== 'sunrise' && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => setBanner(t('banner.blocked', { msg })));
    }
    if (!isNative() && s.notif && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(t('notif.title'), { body: msg });
    }
  }, [s.adhan, s.notif, s.preAlertMin, s.lang]);

  useEffect(() => {
    for (const p of list) {
      const id = `${now.date}-${p.key}`;
      if (now.secs - p.secs >= 0 && now.secs - p.secs < 5 && !fired.current.has(id)) {
        fired.current.add(id); ring(p.key, p.label, false);
      }
      const lead = s.preAlertMin * 60;
      if (lead && p.secs - now.secs <= lead && p.secs - now.secs > lead - 5 && !fired.current.has(id + '-pre')) {
        fired.current.add(id + '-pre'); ring(p.key, p.label, true);
      }
    }
  }, [now, list, ring, s.preAlertMin]);

  const city = cities.find((c) => c.id === s.ville) ?? cities[0];
  const prayerTemperatures = usePrayerTemperatureMap(city, displayTimes);
  const detectMainPosition = () => {
    setPositionPending(true);
    setPositionMessage(null);
    requestDevicePosition(async (pos) => {
      const { latitude, longitude } = pos.coords;
      let place = '';
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=${s.lang}&lat=${latitude}&lon=${longitude}`);
        if (response.ok) {
          const address = (await response.json()).address ?? {};
          place = address.city ?? address.town ?? address.village ?? address.municipality ?? address.city_district ?? address.county ?? '';
        }
      } catch { /* Les coordonnées suffisent pour sélectionner la ville la plus proche. */ }
      const detection = matchDetectedCity(place, latitude, longitude, cities, s.prayerSource);
      const match = detection?.city;
      if (match) {
        const cityDisplay = detection.displayCity ? { ...detection.displayCity, forVille: match.id } : null;
        setS({ ...s, ville: match.id, cityDisplay });
        const shownPlace = detection.displayCity ? cityLabel(detection.displayCity, s.lang) : (place || cityLabel(match, s.lang));
        setPositionMessage(detection.matchedByName
          ? t('set.detected', { place: shownPlace })
          : t('set.detectedNearest', { place: shownPlace || t('set.unknownPlace'), city: cityLabel(match, s.lang) }));
      } else setPositionMessage(place ? t('set.detectedNoMatch', { place }) : t('set.detectFail'));
      setPositionPending(false);
    }, (error) => {
      setPositionMessage(error.code === 1 ? t('set.denied') : error.code === 2 ? t('set.positionUnavailable') : t('set.positionTimeout'));
      setPositionPending(false);
    }, { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 });
  };
  // Mois hijri fourni par AlAdhan ; la date est issue de son calendrier
  const hijriOfficial = !!times && times.hijriDay > 0;
  const hijriText = times
    ? formatHijriForDay(times, s.prayerSource, s.lang, s.hijriAdjustment)
    : s.hijriAdjustment !== 0 && s.prayerSource !== 'HABOUS'
      ? adjustedHijriLabel(now.date, s.hijriAdjustment)
      : `≈ ${hijriLabel(s.tz)}`;   // date calculée : signalée par « ≈ »
  const matchedCity = cities.find((c) => c.id === s.ville);
  const activeCityDisplay = s.cityDisplay && s.cityDisplay.forVille === s.ville ? s.cityDisplay : null;
  const selectedCityName = activeCityDisplay ? cityLabel(activeCityDisplay, s.lang) : matchedCity ? cityLabel(matchedCity, s.lang) : '';
  const scheduleMeta = useMemo(() => widgetScheduleMeta(s), [s.ville, s.prayerSource, s.lang, s.hijriAdjustment, s.prayerTimeAdjustments]);

  useEffect(() => {
    if (!isNative()) return;
    const cityField = selectedCityName ? { city: selectedCityName } : {};
    if (!displayTimes || displayTimes.ville !== s.ville) {
      void syncWidgetData({
        ...cityField,
        timezone: s.tz,
        lang: s.lang,
        hour12: s.hour12,
        hijri_adjustment: s.hijriAdjustment,
        schedule_meta: scheduleMeta,
        label_fajr: t('prayer.fajr'),
        label_dhuhr: t('prayer.dhuhr'),
        label_asr: t('prayer.asr'),
        label_maghrib: t('prayer.maghrib'),
        label_isha: t('prayer.isha'),
      });
      return;
    }
    void syncWidgetData({
      ...cityField,
      timezone: s.tz,
      lang: s.lang,
      hour12: s.hour12,
      data_date: displayTimes.date,
      hijri_adjustment: s.hijriAdjustment,
      schedule_meta: scheduleMeta,
      gregorian_date: gregLabelOf(displayTimes.date),
      hijri_date: hijriText,
      fajr: displayTimes.fajr,
      dhuhr: displayTimes.dhuhr,
      asr: displayTimes.asr,
      maghrib: displayTimes.maghrib,
      isha: displayTimes.isha,
      label_fajr: t('prayer.fajr'),
      label_dhuhr: t('prayer.dhuhr'),
      label_asr: t('prayer.asr'),
      label_maghrib: t('prayer.maghrib'),
      label_isha: t('prayer.isha'),
    });
  }, [displayTimes, selectedCityName, s.ville, s.tz, s.lang, s.hour12, s.hijriAdjustment, scheduleMeta, hijriText, resumeCount]);

  useEffect(() => {
    if (!isNative() || !displayTimes || displayTimes.ville !== s.ville) return;
    const monthKey = `${scheduleMeta}|${displayTimes.date.slice(0, 7)}`;
    if (widgetMonthKeyRef.current === monthKey) return;
    const controller = new AbortController();
    fetchMonth(s.ville, s.prayerSource, s.hijriAdjustment, controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        const schedule: WidgetScheduleDay[] = rows.map((row) => {
          const adjusted = s.prayerSource === 'ALADHAN' ? adjustPrayerTimes(row, s.prayerTimeAdjustments) : row;
          return {
            date: adjusted.date,
            gregorianDate: gregLabelOf(adjusted.date),
            hijriDate: formatHijriForDay(adjusted, s.prayerSource, s.lang, s.hijriAdjustment),
            fajr: adjusted.fajr,
            dhuhr: adjusted.dhuhr,
            asr: adjusted.asr,
            maghrib: adjusted.maghrib,
            isha: adjusted.isha,
          };
        });
        widgetMonthKeyRef.current = monthKey;
        void syncWidgetData({
          ...(selectedCityName ? { city: selectedCityName } : {}),
          timezone: s.tz,
          lang: s.lang,
          hour12: s.hour12,
          hijri_adjustment: s.hijriAdjustment,
          schedule_meta: scheduleMeta,
          month_schedule: JSON.stringify(schedule),
        });
      })
      .catch(() => { /* Le widget conserve les horaires du jour déjà synchronisés. */ });
    return () => controller.abort();
  }, [displayTimes, selectedCityName, s.ville, s.prayerSource, s.hijriAdjustment, s.prayerTimeAdjustments, s.lang, s.tz, s.hour12, scheduleMeta]);
  const clockLocale = s.lang === 'ar' ? 'ar-MA' : s.lang === 'en' ? 'en-GB' : 'fr-FR';
  const digitalClock = new Intl.DateTimeFormat(clockLocale, { timeZone: s.tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: s.hour12 }).format(new Date());
  const zoneOffset = new Intl.DateTimeFormat(clockLocale, { timeZone: s.tz, timeZoneName: 'short' }).formatToParts(new Date()).find((part) => part.type === 'timeZoneName')?.value ?? '';
  const zoneLabel = s.lang === 'ar' ? 'المنطقة الزمنية' : s.lang === 'en' ? 'Time zone' : 'Fuseau horaire';
  const hourAngle = (now.secs % 43200) / 120;
  const minuteAngle = (now.secs % 3600) / 10;
  const secondAngle = (now.secs % 60) * 6;

  return (
    <div dir={isRtl(s.lang) ? 'rtl' : 'ltr'} data-text-scale style={{ '--app-text-scale': s.textSize / 100, '--app-layout-spacing': s.layoutSpacing / 100, fontFamily: FONT_STACKS[s.fontFamily] } as CSSProperties} className={`relative min-h-screen ${th.page}`}>
      <audio ref={audioRef} src={s.adhanSrc} preload="auto" />
      {(bgImage || preset) && (
        <>
          <div aria-hidden className="fixed inset-0"
               style={bgImage
                 ? { backgroundImage: `url(${bgImage})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }
                 : presetStyle(preset!)} />
          <div aria-hidden className={`fixed inset-0 ${th.overlay}`} style={{ opacity: s.bgOverlay / 100 }} />
        </>
      )}
      <div style={{ width: `${s.pageBodyWidth}%` }} className="relative mx-auto px-2 pb-24 pt-4">
        <header className="flex items-start justify-between gap-3">
          {/* Ville et dates dans le même style que les onglets : la ville comme l'onglet actif, les dates comme les onglets inactifs */}
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center gap-2">
              <label className="min-w-[10ch] flex-1">
                <span className="sr-only">{t('set.city')} ({cities.length})</span>
                <select autoFocus aria-label={`${t('set.city')} (${cities.length})`} title={`${t('set.city')} (${cities.length})`} className={`min-w-[10ch] w-full cursor-pointer rounded-xl px-4 py-2 text-center text-xs font-bold shadow-sm sm:text-xs ${th.accent}`} value={s.ville} onChange={(event) => setS({ ...s, ville: event.target.value, cityDisplay: null })}>
                  {cities.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {activeCityDisplay && candidate.id === s.ville ? cityLabel(activeCityDisplay, s.lang) : cityLabel(candidate, s.lang)}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={detectMainPosition} disabled={positionPending} aria-label={t('set.detect')} className={`shrink-0 rounded-xl px-3 py-2 text-sm font-semibold shadow-sm disabled:opacity-60 ${th.card}`}>
                {positionPending ? '…' : '📍'} <span className="hidden sm:inline">{positionPending ? t('today.loading') : t('set.detect')}</span>
              </button>
            </div>
            {positionMessage && <p role="status" className={`text-xs ${th.muted}`}>{positionMessage}</p>}

          </div>
          <div className="flex items-center gap-2">
            <div dir="ltr" role="group" aria-label={t('set.language')} className={`flex overflow-hidden rounded-full text-xs font-semibold shadow ${th.card}`}>
              {LANGS.map((l) => (
                <button key={l.id} onClick={() => setS({ ...s, lang: l.id })} aria-pressed={s.lang === l.id}
                        className={`px-2.5 py-2 ${s.lang === l.id ? th.accent : ''}`}>{l.id === 'ar' ? 'ع' : l.id.toUpperCase()}</button>
              ))}
            </div>
            <button onClick={() => setShowSettings(true)} aria-label={t('set.title')} title={t('set.title')}
                    className={`rounded-full px-3 py-2 text-lg shadow ${th.card}`}>⚙️</button>
          </div>
        </header>
		
		
            <div className="grid grid-cols-2 gap-2 text-sm font-medium w-full">
              <p className={`w-full rounded-xl px-3 py-2 text-center capitalize shadow-sm ${th.card}`}>{times ? gregLabelOf(times.date) : gregLabel(s.tz)}</p>
              <p title={hijriOfficial ? undefined : t('hijri.calculated')} className={`w-full rounded-xl px-3 py-2 text-center shadow-sm ${th.card} ${th.muted}`}>{hijriText}</p>
            </div>
            <div className={`clock-panel w-full rounded-2xl p-6 text-center shadow ${th.accent}`}>
              <button type="button" className="clock-panel__face" aria-label={t('clock.speak')} title={t('clock.speak')}
                      onClick={() => say(formatClockAnnouncement(s.clockSpeakMessage.trim() || t('clock.defaultTemplate'), getClockTime(new Date(), s.tz, s.lang, s.hour12)))}><p className={`rounded-full text-lg shadow ${th.card}`}>🔊</p>
                <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
                  <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="2" />
                  {Array.from({ length: 60 }, (_, tick) => <line key={tick} x1="50" y1={tick % 5 === 0 ? 7 : 9} x2="50" y2="13" stroke="currentColor" strokeWidth={tick % 5 === 0 ? 1.5 : 0.7} transform={`rotate(${tick * 6} 50 50)`} />)}
                  <line x1="50" y1="51" x2="50" y2="31" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" transform={`rotate(${hourAngle} 50 50)`} />
                  <line x1="50" y1="51" x2="50" y2="19" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" transform={`rotate(${minuteAngle} 50 50)`} />
                  <line x1="50" y1="55" x2="50" y2="12" stroke="#ef4444" strokeWidth="1" strokeLinecap="round" transform={`rotate(${secondAngle} 50 50)`} />
                  <circle cx="50" cy="50" r="2.7" fill="#ef4444" />
                </svg>
              </button>
              <div className="clock-panel__digital">
                <p dir="ltr" className="whitespace-nowrap font-mono text-2xl font-black tracking-wider">{digitalClock}</p>
                <p className="mt-1 break-all text-xs font-medium opacity-85">{zoneLabel} · {s.tz}{zoneOffset ? ` (${zoneOffset})` : ''}</p>
              </div>
            </div>
			
			
        {banner && <div className={`mt-4 rounded-xl p-3 text-center font-semibold ${th.accent}`}>🔔 {banner}</div>}

        <nav className="mt-4 grid grid-cols-3 gap-2 text-xs font-medium sm:grid-cols-6 sm:text-sm">
          {(['today', 'quran', 'weather', 'radio', 'qibla', 'month'] as const).map((k) => (
            <button key={k} onClick={() => setTab(k)}
                    className={`rounded-xl py-2 shadow-sm ${tab === k ? th.accent : th.card}`}>{t('tab.' + k)}</button>
          ))}
        </nav>

        {tab === 'today' && (
          <section className="mt-4 space-y-4">
            {loading && <div className={`animate-pulse rounded-2xl p-8 text-center ${th.card}`}>{t('today.loading')}</div>}
            {error && !loading && (
              <div className="rounded-2xl bg-red-50 p-4 text-red-800">
                <p>{error}</p>
                <button onClick={() => load()} className="mt-2 rounded-lg bg-red-600 px-3 py-1 text-white">{t('common.retry')}</button>
              </div>
            )}
            {!loading && !error && next && (
              <>
                {times?.estimatedFrom && (
                  <p role="status" className="rounded-xl bg-yellow-100 p-3 text-sm text-yellow-900">
                    ⚠️ {t('today.estimated', { date: `${times.estimatedFrom.slice(8)}/${times.estimatedFrom.slice(5, 7)}` })}
                  </p>
                )}
                <div className={`rounded-2xl p-6 text-center shadow ${th.accent}`}>
                  <p className="text-sm opacity-90">{t('today.next', { name: next.label, time: fmtTime(next.time, s.hour12) })}</p>
                  <p dir="ltr" className="mt-1 font-mono text-4xl font-bold tracking-wider sm:text-5xl">{fmtCountdown(remaining)}</p>
                </div>
                {showElapsed && cur && (
                  <div className={`rounded-2xl p-4 shadow-sm ${th.card}`}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span>{t('today.since', { name: cur.label, time: fmtTime(cur.time, s.hour12) })}</span>
                      <span dir="ltr" className="font-mono font-semibold">{fmtCountdown(elapsed).slice(3)}</span>
                    </div>
                    <div className="mt-2 h-3 overflow-hidden rounded-full bg-gray-400/30" role="progressbar"
                         aria-label={t('today.sinceAria', { name: cur.label })} aria-valuemin={0} aria-valuemax={30} aria-valuenow={Math.floor(elapsed / 60)}>
                      <div className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${elapsed >= REMINDER_AT ? 'bg-yellow-400' : th.accent}`}
                           style={{ width: `${(elapsed / ELAPSED_WINDOW) * 100}%` }} />
                    </div>
                    <div className="mt-1 flex justify-between text-xs opacity-60">
                      <span>0</span><span>{t('today.min', { n: 15 })}</span><span>{t('today.min', { n: 30 })}</span>
                    </div>
                    {elapsed >= REMINDER_AT && (
                      <p role="alert" className="mt-3 rounded-xl bg-yellow-300 p-3 text-center font-bold text-yellow-900">
                        ⚠️ {t('today.reminder', { name: cur.label })}
                      </p>
                    )}
                  </div>
                )}
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {list.map((p, i) => (
                    <li key={p.key} className={`relative rounded-2xl p-4 pt-8 text-center shadow-sm ${i === currentIdx ? `${th.today} ring-2 ${th.ring}` : th.card}`}>
                      {prayerTemperatures[p.key] != null && <span className="absolute left-3 top-2 rounded-full bg-black/10 px-2 py-1 text-xs font-semibold" aria-label={`${t('prayer.' + p.key)}: ${Math.round(prayerTemperatures[p.key]!)}°`}>🌡️ {Math.round(prayerTemperatures[p.key]!)}°</span>}
                      <p className="text-sm opacity-70">{p.label}{i === currentIdx && <span className="ms-1 font-medium animate-pulse motion-reduce:animate-none"> • {t('today.current')}</span>}</p>
                      <p className="mt-1 text-2xl font-semibold">{fmtTime(p.time, s.hour12)}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <DuaCard th={th} day={now.date} lang={s.lang} sources={s.invocationSources} localPriority={s.localInvocationPriority} invocationRules={s.invocationRules} scrollEnabled={s.scrollEnabled} scrollDirection={s.scrollDirection} scrollSpeed={s.scrollSpeed} changeEnabled={s.invocationChangeEnabled} changeInterval={s.invocationChangeInterval} changeUnit={s.invocationChangeUnit} />
          </section>
        )}

        {tab === 'month' && <MonthTab ville={s.ville} today={now.date} s={s} />}

        {tab === 'qibla' && (
          <div className="mt-4">
            <Suspense fallback={<div className={`rounded-2xl p-6 text-center ${th.card}`}>{t('today.loading')}</div>}>
              <Qibla city={city} theme={th} lang={s.lang} />
            </Suspense>
          </div>
        )}
        {tab === 'weather' && city && <WeatherPanel city={city} cityLabel={selectedCityName || undefined} lang={s.lang} prayerTimes={displayTimes} theme={th} /> }
        {radioSeen && <div hidden={tab !== 'radio'}><Suspense fallback={<div className={`rounded-2xl p-6 text-center ${th.card}`}>{t('today.loading')}</div>}><RadioPlayer lang={s.lang} theme={th} effect={s.radioEffect} active={tab === 'radio'} autoPlay={s.radioAutoplay} persistAcrossTabs={s.radioBehavior === 'remember'} /></Suspense></div>}

      {quranSeen && <div hidden={tab !== 'quran'}><Suspense fallback={<div className={`rounded-2xl p-6 text-center ${th.card}`}>{t('today.loading')}</div>}><QuranReader th={th} active={tab === 'quran'} reciter={s.reciter} translation={s.translation} autoPlay={s.quranAutoplay} repeat={s.quranRepeat} onPreferencesChange={(p) => setS({ ...s, ...p })} /></Suspense></div>}
      </div>

      {showSettings && <SettingsPanel s={s} setS={setS} audio={audioRef} cities={cities} bg={bgImage} setBg={setBgImage} onClose={() => setShowSettings(false)} onQuit={quitApp} />}
    </div>
  );
}

function MonthTab({ ville, today, s }: { ville: string; today: string; s: Settings }) {
  const th = THEMES[s.theme];
  const [rows, setRows] = useState<PrayerTimes[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

useEffect(() => {
    const c = new AbortController();
    setLoading(true); setError(null);
    
    // Simulation d'un délai d'une seconde pour tester l'affichage du spinner
    const timer = setTimeout(() => {
      fetchMonth(ville, s.prayerSource, s.hijriAdjustment, c.signal).then(setRows)
        .catch((e: Error) => e.name !== 'AbortError' && setError(e.message))
        .finally(() => setLoading(false));
    }, 100);

    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [ville, s.prayerSource, s.hijriAdjustment]);

  if (loading) {
    return (
      <div className={`mt-8 flex flex-col items-center justify-center rounded-2xl p-12 shadow ${th.card}`}>
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-current border-t-transparent opacity-80" role="status" aria-label={t('month.loading')}></div>
        <p className="mt-4 text-sm font-medium opacity-75">{t('month.loading')}</p>
      </div>
    );
  }

  if (error) return <p className="mt-4 rounded-xl bg-red-50 p-3 text-red-800">{error}</p>;

  const displayRows = s.prayerSource === 'ALADHAN'
    ? rows.map((row) => adjustPrayerTimes(row, s.prayerTimeAdjustments))
    : rows;
  const hijriHead = rows.length === 0 ? t('month.hijri')
    : s.hijriAdjustment !== 0 && s.prayerSource !== 'HABOUS' ? hijriPartsOf(rows[Math.floor(rows.length / 2)].date, s.hijriAdjustment).month
    : s.prayerSource === 'HABOUS' ? habousMonthLabel(rows[0].hijriMonth, s.lang) : s.lang === 'fr' ? rows[0].hijriMonth : hijriMonthName(rows[Math.floor(rows.length / 2)].date);
  
  return (
    <div className={`mt-4 overflow-x-auto rounded-2xl shadow ${th.card}`}>
      <table className="w-full min-w-[40rem] text-center text-sm">
        <thead className={th.accent}>
          <tr>
            <th className="p-2">{t('month.day')}</th>
            <th className="p-2">{hijriHead}</th>
            <th className="p-2">{t('month.date')}</th>
            {KEYS.map((k) => <th key={k} className="p-2">{t('prayer.' + k)}</th>)}
          </tr>
        </thead>
        <tbody>
          {displayRows.map((r) => (
            <tr key={r.date} className={`border-t border-black/5 ${r.date === today ? 'font-bold ring-2 ring-inset ' + th.ring + ' ' + th.today : ''}`}>
              <td className="whitespace-nowrap p-2 capitalize">{weekdayName(r.date)}</td>
              <td className="p-2">{s.hijriAdjustment !== 0 && s.prayerSource !== 'HABOUS' ? hijriPartsOf(r.date, s.hijriAdjustment).day : r.hijriDay > 0 ? r.hijriDay : t('month.byObs')}</td>
              <td className="p-2">{r.date.slice(8)}/{r.date.slice(5, 7)}</td>
              {KEYS.map((k) => <td key={k} className="p-2">{fmtTime(r[k], s.hour12)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SettingsPanel({ s, setS, audio, cities, bg, setBg, onClose, onQuit }: {
  cities: City[];
  bg: string | null; setBg: (v: string | null) => boolean;
  s: Settings; setS: (s: Settings) => void; audio: React.RefObject<HTMLAudioElement | null>; onClose: () => void;
  onQuit: () => void;
}) {
  const [detected, setDetected] = useState<string | null>(null);
  const [bgMsg, setBgMsg] = useState<string | null>(null);
  const [invocationUrl, setInvocationUrl] = useState('');
  const [voices, setVoices] = useState<VoiceOption[]>(getInstalledVoices);
  const [speechStatus, setSpeechStatus] = useState<string | null>(null);
  const upd = (p: Partial<Settings>) => setS({ ...s, ...p });

  useEffect(() => {
    if (!detected) return;
    const id = setTimeout(() => setDetected(null), 15_000);
    return () => clearTimeout(id);
  }, [detected]);

  useEffect(() => {
    let active = true;
    fetchInstalledVoices().then((list) => {
      if (active && list.length > 0) setVoices(list);
    });
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const refreshVoices = () => {
        fetchInstalledVoices().then((list) => {
          if (active && list.length > 0) setVoices(list);
        });
      };
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
      return () => {
        active = false;
        window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
      };
    }
    return () => { active = false; };
  }, []);

  // Fond intégré (ou aucun) : remplace une éventuelle image importée
  const pickPreset = (p: Preset | null) => {
    setBg(null); setBgMsg(null);
    upd(p ? { bgPreset: p.id, bgOverlay: p.overlay } : { bgPreset: 'none' });
  };

  // Réduit l'image (1600 px max, JPEG) pour tenir dans le stockage du navigateur
  const pickImage = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setBgMsg(t('set.imgBad')); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        const ok = setBg(c.toDataURL('image/jpeg', 0.75));
        setBgMsg(ok ? null : t('set.imgTooBig'));
        if (ok) upd({ bgPreset: 'none' });
      };
      img.onerror = () => setBgMsg(t('set.imgUnreadable'));
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-800';

  const testAudio = () => { if (audio.current) { audio.current.currentTime = 0; audio.current.play().catch(() => alert(t('set.audioMissing'))); } };
  const stopAudio = () => { audio.current?.pause(); void stopNativeAdhan().catch(() => {}); };
  const runSpeechTest = (text: string) => {
    const supported = speakText(text, {
      lang: s.lang, voiceURI: s.speechVoiceURI, rate: s.speechRate, pitch: s.speechPitch, volume: s.speechVolume,
    }, () => setSpeechStatus(t('set.speechError')));
    setSpeechStatus(supported ? null : t('set.speechUnavailable'));
  };
  const testClockSpeech = () => {
    const time = getClockTime(new Date(), s.tz, s.lang, s.hour12);
    runSpeechTest(formatClockAnnouncement(s.clockSpeakMessage.trim() || t('clock.defaultTemplate'), time));
  };
  const testAlarmSpeech = () => {
    const time = getClockTime(new Date(), s.tz, s.lang, s.hour12);
    runSpeechTest(formatAlarmMessage(s.alarmMessage.trim() || t('set.alarmTestFallback'), time));
  };
  const handleStopSpeech = () => {
    stopSpeech();
    setSpeechStatus(null);
  };
  const speechSupported = isNative() || (typeof window !== 'undefined' && 'speechSynthesis' in window);
  const speechLocale = s.lang === 'ar' ? 'ar-MA' : s.lang === 'en' ? 'en-GB' : 'fr-FR';
  const alarmDays = Array.from({ length: 7 }, (_, day) => ({
    day,
    label: new Intl.DateTimeFormat(speechLocale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 4 + day))),
  }));

  const toggleAdhan = async (on: boolean) => {
    if (on && isNative() && !(await requestNotificationPermission())) return;
    upd({ adhan: on });
  };

  const toggleNotif = async (on: boolean) => {
    if (on && isNative()) {
      if (!(await requestNotificationPermission())) return;
    } else if (on && 'Notification' in window && (await Notification.requestPermission()) !== 'granted') return;
    upd({ notif: on });
  };

  // Localisation : géolocalisation navigateur + géocodage inverse OpenStreetMap (Nominatim)
  const detect = () => {
    requestDevicePosition(async (pos) => {
      const { latitude, longitude } = pos.coords;
      let place = '';
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=${s.lang}&lat=${latitude}&lon=${longitude}`);
        if (r.ok) {
          const a = (await r.json()).address ?? {};
          place = a.city ?? a.town ?? a.village ?? a.municipality ?? a.city_district ?? a.county ?? '';
        }
      } catch { /* Coordinates still allow nearest-city matching if reverse geocoding is unavailable. */ }

      const detection = matchDetectedCity(place, latitude, longitude, cities, s.prayerSource);
      const match = detection?.city;
      if (match) {
        const cityDisplay = detection.displayCity ? { ...detection.displayCity, forVille: match.id } : null;
        const shownPlace = detection.displayCity ? cityLabel(detection.displayCity, s.lang) : (place || cityLabel(match, s.lang));
        if (detection.matchedByName) setDetected(t('set.detected', { place: shownPlace }));
        else setDetected(t('set.detectedNearest', { place: shownPlace || t('set.unknownPlace'), city: cityLabel(match, s.lang) }));
        upd({ ville: match.id, cityDisplay });
      } else if (place) setDetected(t('set.detectedNoMatch', { place }));
      else setDetected(t('set.detectFail'));
    }, (error) => {
      setDetected(error.code === 1 ? t('set.denied') : error.code === 2 ? t('set.positionUnavailable') : t('set.positionTimeout'));
    }, { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 });
  };

  return (
    <div className="fixed inset-0 z-10 flex justify-end bg-black/40" onClick={onClose}>
      <aside dir={isRtl(s.lang) ? 'rtl' : 'ltr'} className="h-full w-full max-w-sm space-y-3 overflow-y-auto bg-slate-50 p-5 text-slate-800 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-lg font-bold">{t('set.title')}</h2><button onClick={onClose} className="text-2xl">×</button></div>

        <details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer font-semibold">{t('set.locationPrayerTimes')}</summary>
        <label className="block text-sm font-medium">{t('set.city')}
          <select className={`${field} min-w-[10ch]`} value={s.ville} onChange={(e) => upd({ ville: e.target.value, cityDisplay: null })}>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {s.cityDisplay && s.cityDisplay.forVille === s.ville && c.id === s.ville ? cityLabel(s.cityDisplay, s.lang) : cityLabel(c, s.lang)}
              </option>
            ))}
          </select>
        </label>
        <button onClick={detect} className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm">{t('set.detect')}</button>
        {detected && <p className="text-sm">{detected}</p>}

        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <label className="block text-sm font-semibold">{t('set.prayerSource')}
            <select className={field} value={s.prayerSource} onChange={(e) => upd({ prayerSource: e.target.value as Settings['prayerSource'] })}>
              <option value="ALADHAN">AlAdhan · Maroc 21</option>
              <option value="HABOUS">{t('set.habousOfficial')}</option>
            </select>
          </label>
          <p className="mt-1 text-xs text-slate-600">{s.prayerSource === 'HABOUS' ? t('set.habousInfo') : t('set.prayerSourceInfo')}</p>
        </div>
        <label className="block text-sm font-medium">{t('set.hijriAdjustment')}
          <select className={field} value={s.hijriAdjustment} onChange={(e) => upd({ hijriAdjustment: Number(e.target.value) })}>
            {[-2, -1, 0, 1, 2].map((n) => <option key={n} value={n}>{n > 0 ? `+${n}` : n} {t('set.days')}</option>)}
          </select>
        </label>
        {s.prayerSource === 'ALADHAN' && <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t('set.prayerTimeAdjustments')}</h3>
          <p className="text-xs text-slate-600">{t('set.prayerTimeAdjustmentHint')}</p>
          {KEYS.map((key) => (
            <label key={key} className="block text-sm font-medium">{t(`prayer.${key}`)}
              <select
                className={field}
                value={s.prayerTimeAdjustments[key]}
                onChange={(e) => upd({ prayerTimeAdjustments: { ...s.prayerTimeAdjustments, [key]: Number(e.target.value) } })}
              >
                {Array.from({ length: 61 }, (_, index) => index - 30).map((minutes) => (
                  <option key={minutes} value={minutes}>{minutes > 0 ? `+${minutes}` : minutes} {t('set.minutes')}</option>
                ))}
              </select>
            </label>
          ))}
        </div>}

        <label className="block text-sm font-medium">{t('set.tz')}
          <select className={field} value={s.tz} onChange={(e) => upd({ tz: e.target.value })}>
            {['Africa/Casablanca', 'UTC', 'Europe/Paris', 'Asia/Riyadh'].map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>

        <p className="-mt-2 text-xs opacity-70">{t('set.tzHint')}</p>

        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.hour12} onChange={(e) => upd({ hour12: e.target.checked })} /> {t('set.hour12')}</label>

        <label className="block text-sm">{t('set.madhhab')}<select className={field} value={s.madhhab} onChange={e=>upd({madhhab:e.target.value as Settings['madhhab']})}><option value="SHAFI">{t('set.madhhabStandard')}</option><option value="HANAFI">{t('set.madhhabHanafi')}</option></select></label>
        </details>
        <details className="rounded-xl border bg-white p-3">
          <summary className="cursor-pointer font-semibold">{t('set.voiceClockTitle')}</summary>
          <p className="mt-2 text-xs text-slate-600">{t('set.voiceAvailabilityHint')}</p>
          <label className="mt-2 flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={s.clockSpeakOnLaunch} onChange={e=>upd({clockSpeakOnLaunch:e.target.checked})}/>
            {t('set.clockSpeakOnLaunch')}
          </label>
          <label className="mt-2 block text-sm font-medium">{t('set.clockInterval')}
            <select className={field} value={s.clockSpeakInterval} onChange={e=>upd({clockSpeakInterval:Number(e.target.value) as Settings['clockSpeakInterval']})}>
              <option value={0}>{t('set.clockOff')}</option>
              <option value={15}>{t('set.clock15')}</option>
              <option value={30}>{t('set.clock30')}</option>
              <option value={60}>{t('set.clock60')}</option>
            </select>
          </label>
          <label className="mt-2 block text-sm font-medium">{t('set.clockMessage')}
            <textarea className={field} rows={2} value={s.clockSpeakMessage} placeholder={t('clock.defaultTemplate')} onChange={e=>upd({clockSpeakMessage:e.target.value})}/>
          </label>
          <p className="text-xs text-slate-600">{t('set.clockMessageHint')}</p>

          <label className="mt-2 block text-sm font-medium">{t('set.speechVoice')}
            <select className={field} value={voices.some(voice=>voice.voiceURI===s.speechVoiceURI)?s.speechVoiceURI:''} onChange={e=>upd({speechVoiceURI:e.target.value})}>
              <option value="">{t('set.speechDefaultVoice')}</option>
              {voices.map(voice=><option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} ({voice.lang})</option>)}
            </select>
          </label>
          <label className="mt-2 block text-sm">{t('set.speechRate')} · {s.speechRate.toFixed(1)}
            <input type="range" min="0.5" max="2" step="0.1" value={s.speechRate} className="w-full" onChange={e=>upd({speechRate:Number(e.target.value)})}/>
          </label>
          <label className="block text-sm">{t('set.speechPitch')} · {s.speechPitch.toFixed(1)}
            <input type="range" min="0" max="2" step="0.1" value={s.speechPitch} className="w-full" onChange={e=>upd({speechPitch:Number(e.target.value)})}/>
          </label>
          <label className="block text-sm">{t('set.speechVolume')} · {Math.round(s.speechVolume * 100)}%
            <input type="range" min="0" max="1" step="0.05" value={s.speechVolume} className="w-full" onChange={e=>upd({speechVolume:Number(e.target.value)})}/>
          </label>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={testClockSpeech} className="flex-1 rounded-lg bg-slate-800 p-2 text-sm text-white">{t('set.testClock')}</button>
            <button type="button" onClick={handleStopSpeech} className="rounded-lg border border-slate-300 bg-white p-2 text-sm">{t('set.stopSpeech')}</button>
          </div>
          {!speechSupported && <p role="status" className="mt-2 text-sm text-red-700">{t('set.speechUnavailable')}</p>}
          {speechStatus && <p role="status" className="mt-2 text-sm text-red-700">{speechStatus}</p>}

          <div className="mt-4 border-t pt-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={s.alarmEnabled} onChange={e=>upd({alarmEnabled:e.target.checked})}/>
              {t('set.alarmEnabled')}
            </label>
            <label className="mt-2 block text-sm font-medium">{t('set.alarmRepeat')}
              <select className={field} value={s.alarmRepeat} onChange={e=>upd({alarmRepeat:e.target.value as Settings['alarmRepeat']})}>
                <option value="once">{t('set.alarmOnce')}</option>
                <option value="daily">{t('set.alarmDaily')}</option>
                <option value="weekly">{t('set.alarmWeekly')}</option>
              </select>
            </label>
            {s.alarmRepeat === 'once' && <label className="mt-2 block text-sm font-medium">{t('set.alarmDate')}
              <input type="date" min={dateKeyInTz(s.tz)} className={field} value={s.alarmDate} onChange={e=>upd({alarmDate:e.target.value})}/>
            </label>}
            {s.alarmRepeat === 'weekly' && <label className="mt-2 block text-sm font-medium">{t('set.alarmWeekday')}
              <select className={field} value={s.alarmWeekday} onChange={e=>upd({alarmWeekday:Number(e.target.value)})}>
                {alarmDays.map(({day,label})=><option key={day} value={day}>{label}</option>)}
              </select>
            </label>}
            <label className="mt-2 block text-sm font-medium">{t('set.alarmTime')}
              <input type="time" className={field} value={s.alarmTime} onChange={e=>upd({alarmTime:e.target.value})}/>
            </label>
            <label className="mt-2 block text-sm font-medium">{t('set.alarmMessage')}
              <textarea className={field} rows={2} value={s.alarmMessage} placeholder={t('set.alarmTestFallback')} onChange={e=>upd({alarmMessage:e.target.value})}/>
            </label>
            <p className="text-xs text-slate-600">{t('set.alarmMessageHint')}</p>
            <button type="button" onClick={testAlarmSpeech} className="mt-2 w-full rounded-lg bg-slate-800 p-2 text-sm text-white">{t('set.testAlarm')}</button>
          </div>
        </details>
        <details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer font-semibold">{t('tab.radio')}</summary><p className="text-xs opacity-70">Radio Mohammed VI du Saint Coran</p><label className="flex gap-2"><input type="checkbox" checked={s.radioAutoplay} onChange={e=>upd({radioAutoplay:e.target.checked})}/>{t('set.radioAutoplay')}</label><label>{t('set.radioBehavior')}<select className={field} value={s.radioBehavior} onChange={e=>upd({radioBehavior:e.target.value as Settings['radioBehavior']})}><option value="manual">{t('set.radioStop')}</option><option value="remember">{t('set.radioContinue')}</option></select></label><label>{t('set.radioEffect')}<select className={field} value={s.radioEffect} onChange={e=>upd({radioEffect:e.target.value as Settings['radioEffect']})}><option value="none">{t('set.radioEffectNone')}</option><option value="laser">{t('set.radioEffectLaser')}</option><option value="frosted">{t('set.radioEffectFrosted')}</option><option value="light">{t('set.radioEffectLight')}</option><option value="aurora">{t('set.radioEffectAurora')}</option></select></label></details>
        <details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer font-semibold">{t('set.invocations')}</summary>
          <label className="flex gap-2 py-2 text-sm"><input type="checkbox" checked={s.localInvocationPriority} onChange={e=>upd({localInvocationPriority:e.target.checked})}/>{t('set.localInvocationPriority')}</label>
          <p className="mt-2 text-sm font-medium">{t('set.localSources')}</p>
          <label htmlFor="invocation-local-files" className="mt-1 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-700 bg-white px-3 py-2 text-sm font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-50 focus-within:ring-2 focus-within:ring-emerald-500">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M10 4 12 6h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h6Zm10 4H11.2L9.2 6H4v12h16V8Z" /></svg>
            <span>{t('set.chooseLocalFiles')}</span>
            <input id="invocation-local-files" type="file" multiple accept=".txt,.js,.json,text/*,application/javascript" aria-label={t('set.chooseLocalFiles')} className="sr-only" onChange={async e=>{const input=e.currentTarget;const fs=Array.from(input.files??[]);const rows=await Promise.all(fs.map(async f=>({id:crypto.randomUUID(),name:f.name,kind:'local' as const,status:t('set.available'),content:await f.text()})));upd({invocationSources:[...s.invocationSources,...rows]});input.value='';}}/>
          </label>
          <div className="mt-2 flex gap-1"><input className={field} placeholder="https://…" value={invocationUrl} onChange={e=>setInvocationUrl(e.target.value)}/><button className="cursor-pointer rounded bg-slate-800 px-2 text-white hover:bg-slate-700" onClick={()=>{try{const u=new URL(invocationUrl);if(!['http:','https:'].includes(u.protocol))return;upd({invocationSources:[...s.invocationSources,{id:crypto.randomUUID(),name:u.href,kind:'url',status:t('set.recordedLink')}]});setInvocationUrl('');}catch{setInvocationUrl(t('set.invalidUrl'));}}}>{t('set.add')}</button></div>
          {s.invocationSources.map(src=><div key={src.id} className="flex justify-between py-1 text-xs"><span className={src.content !== undefined || /disponible|available|متاح/i.test(src.status) ? 'font-bold' : ''}>{src.name} · {src.status}</span><button className="cursor-pointer underline hover:text-red-700" onClick={()=>upd({invocationSources:s.invocationSources.filter(x=>x.id!==src.id)})}>{t('set.remove')}</button></div>)}
          <details className="mt-2"><summary className="cursor-pointer text-sm">{t('set.formatByMarker')} · {t('set.markerSizeColorFont')}</summary><div className="mt-2 space-y-2">{[['{}','{}'],['[]','[]'],['quotes','""'],['french','«»']].map(([key,label])=><div key={key} className="grid grid-cols-[1fr_auto_auto_minmax(105px,1fr)] items-center gap-2 border-b py-2"><span className="font-medium">{label}</span><input aria-label={`${t('set.markerSize')} ${label}`} title={t('set.markerSize')} type="number" min="50" max="200" value={s.invocationRules[key]?.size??100} onChange={e=>upd({invocationRules:{...s.invocationRules,[key]:{...s.invocationRules[key],size:Number(e.target.value)}}})}/><input aria-label={`${t('set.markerColor')} ${label}`} title={t('set.markerColor')} type="color" value={s.invocationRules[key]?.color??'#334155'} onChange={e=>upd({invocationRules:{...s.invocationRules,[key]:{...s.invocationRules[key],color:e.target.value}}})}/><select aria-label={`${t('set.markerFont')} ${label}`} title={t('set.markerFont')} className="rounded border p-1" value={s.invocationRules[key]?.font??'serif'} onChange={e=>upd({invocationRules:{...s.invocationRules,[key]:{...s.invocationRules[key],font:e.target.value}}})}><option value="serif">Serif</option><option value="sans-serif">Sans serif</option><option value="monospace">Monospace</option><option value="'Amiri', serif">Amiri</option></select></div>)}</div></details>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={s.scrollEnabled} onChange={e=>upd({scrollEnabled:e.target.checked})}/>{t('set.scroll')}</label><select className={field} value={s.scrollDirection} onChange={e=>upd({scrollDirection:e.target.value as Settings['scrollDirection']})}><option value="vertical">{t('set.scrollVertical')}</option><option value="horizontal">{t('set.scrollHorizontal')}</option></select><label className="block text-sm">{t('set.scrollSpeed')} {s.scrollSpeed}<input className="w-full" type="range" min="1" max="100" value={s.scrollSpeed} onChange={e=>upd({scrollSpeed:Number(e.target.value)})}/></label>
          {!s.scrollEnabled && <div className="space-y-2 rounded-lg bg-slate-50 p-2">
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={s.invocationChangeEnabled} onChange={e=>upd({invocationChangeEnabled:e.target.checked})}/>{t('set.autoChangeInvocation')}</label>
            {s.invocationChangeEnabled && <div className="grid grid-cols-2 gap-2"><label className="text-sm">{t('set.every')}<input className={field} type="number" min="1" max="3600" value={s.invocationChangeInterval} onChange={e=>upd({invocationChangeInterval:Math.max(1,Number(e.target.value)||1)})}/></label><label className="text-sm">{t('set.unit')}<select className={field} value={s.invocationChangeUnit} onChange={e=>upd({invocationChangeUnit:e.target.value as Settings['invocationChangeUnit']})}><option value="seconds">{t('set.seconds')}</option><option value="minutes">{t('set.invocationMinutes')}</option></select></label></div>}
          </div>}
          <div className="overflow-hidden rounded bg-emerald-50 p-3"><strong>{t('set.preview')}</strong><InvocationScroll enabled={s.scrollEnabled} direction={s.scrollDirection} speed={s.scrollSpeed}><p className="mt-1 text-base">دعاء: <span style={{fontSize:`${s.invocationRules['{}']?.size??100}%`,color:s.invocationRules['{}']?.color,fontFamily:s.invocationRules['{}']?.font}}>{'{'}اللهم اغفر لنا{'}'}</span> <span style={{fontSize:`${s.invocationRules['[]']?.size??100}%`,color:s.invocationRules['[]']?.color,fontFamily:s.invocationRules['[]']?.font}}>[واجعلنا من الصالحين]</span> <span style={{fontSize:`${s.invocationRules.quotes?.size??100}%`,color:s.invocationRules.quotes?.color,fontFamily:s.invocationRules.quotes?.font}}>&quot;آمين&quot;</span> <span style={{fontSize:`${s.invocationRules.french?.size??100}%`,color:s.invocationRules.french?.color,fontFamily:s.invocationRules.french?.font}}>«يا رب»</span></p></InvocationScroll></div>
        </details>
        <details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer font-semibold">{t('set.quran')}</summary><label className="block">{t('set.reciter')}<select className={field} value={s.reciter} onChange={e=>upd({reciter:e.target.value})}><option value="ar.alafasy">Mishary Alafasy</option><option value="ar.husary">Mahmoud Al-Husary</option><option value="ar.abdulsamad">Abdul Basit Abdul Samad</option><option value="ar.mahermuaiqly">Maher Al Muaiqly</option></select></label><label className="block">{t('set.translation')}<select className={field} value={s.translation} onChange={e=>upd({translation:e.target.value})}><option value="fr.hamidullah">{t('set.translationFrench')}</option><option value="en.sahih">{t('set.translationEnglish')}</option></select></label><label className="flex gap-2"><input type="checkbox" checked={s.quranAutoplay} onChange={e=>upd({quranAutoplay:e.target.checked})}/>{t('set.quranAutoplay')}</label><label className="flex gap-2"><input type="checkbox" checked={s.quranRepeat} onChange={e=>upd({quranRepeat:e.target.checked})}/>{t('set.quranRepeat')}</label></details>

        <details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer font-semibold">{t('set.themeBackground')}</summary>
        <label className="block text-sm font-medium">{t('set.theme')}
          <select className={field} value={s.theme} onChange={(e) => upd({ theme: e.target.value as Settings['theme'] })}>
            {Object.keys(THEMES).map((k) => <option key={k} value={k}>{t('theme.' + k)}</option>)}
          </select>
        </label>
        <label className="mt-2 block text-sm font-medium">{t('set.fontFamily')}
          <select className={field} value={s.fontFamily} onChange={(e) => upd({ fontFamily: e.target.value as Settings['fontFamily'] })}>
            <option value="system">{t('set.fontSystem')}</option>
            <option value="serif">{t('set.fontSerif')}</option>
            <option value="amiri">Amiri</option>
          </select>
        </label>
        <label className="block text-sm">{t('set.generalSize')} · {s.textSize} %<input type="range" min="80" max="140" step="5" value={s.textSize} className="w-full" onChange={e => upd({textSize:Number(e.target.value)})}/></label>
        <label className="block text-sm">{t('set.layoutSpacing', { n: s.layoutSpacing })}<input type="range" min="80" max="160" step="5" value={s.layoutSpacing} className="w-full" onChange={e => upd({layoutSpacing:Number(e.target.value)})}/></label>
        <label className="block text-sm">{t('set.pageBodyWidth', { n: s.pageBodyWidth })}<input type="range" min="60" max="100" step="5" value={s.pageBodyWidth} className="w-full" onChange={e => upd({pageBodyWidth:Number(e.target.value)})}/></label>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t('set.background')}</p>
          <div className="grid grid-cols-3 gap-2">
            <div className="text-center">
              <button onClick={() => pickPreset(null)} aria-label={t('set.noneAria')}
                      className={`flex h-14 w-full items-center justify-center rounded-lg border-2 bg-white text-xs ${!bg && s.bgPreset === 'none' ? 'border-slate-800' : 'border-slate-300'}`}>∅</button>
              <span className="mt-1 block text-[11px]">{t('set.none')}</span>
            </div>
            {PRESETS.map((p) => (
              <div key={p.id} className="text-center">
                <button onClick={() => pickPreset(p)} aria-label={t('bg.' + p.id)} style={presetStyle(p)}
                        className={`h-14 w-full rounded-lg border-2 ${!bg && s.bgPreset === p.id ? 'border-slate-800' : 'border-slate-300'}`} />
                <span className="mt-1 block text-[11px] leading-tight">{t('bg.' + p.id)}</span>
              </div>
            ))}
          </div>

          <p className="pt-1 text-xs opacity-70">{t('set.ownImage')}</p>
          {bg && <div className="h-24 rounded-lg bg-cover bg-center" style={{ backgroundImage: `url(${bg})` }} />}
          <input type="file" accept="image/*" className="block w-full cursor-pointer text-sm file:cursor-pointer"
                 onChange={(e) => { pickImage(e.target.files?.[0]); e.target.value = ''; }} />
          {bgMsg && <p className="text-sm text-red-600">{bgMsg}</p>}
          {(bg || s.bgPreset !== 'none') && (
            <>
              <label className="block text-sm">{t('set.overlay', { n: s.bgOverlay })}
                <input type="range" min={0} max={90} value={s.bgOverlay} className="w-full"
                       onChange={(e) => upd({ bgOverlay: Number(e.target.value) })} />
              </label>
              <button onClick={() => pickPreset(null)} className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm">{t('set.removeBg')}</button>
            </>
          )}
        </div>

        </details>
        <details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer font-semibold">{t('set.adhanNotifications')}</summary>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.adhan} onChange={(e) => void toggleAdhan(e.target.checked)} /> {t('set.adhan')}</label>
        <label className="block text-sm font-medium">{t('set.adhanChoice')}
          <select className={field} value={s.adhanSrc} onChange={(e) => upd({ adhanSrc: e.target.value })}>
            {ADHANS.map((a) => <option key={a.src} value={a.src}>{t(a.label)}</option>)}
          </select>
        </label>
        <div className="flex gap-2">
          <button onClick={testAudio} className="flex-1 rounded-lg bg-slate-800 p-2 text-sm text-white">{t('set.testAudio')}</button>
          <button onClick={stopAudio} className="rounded-lg border border-slate-300 bg-white p-2 text-sm">■</button>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.notif} onChange={(e) => toggleNotif(e.target.checked)} /> {t('set.notif')}</label>
        <label className="block text-sm font-medium">{t('set.preAlert')}
          <select className={field} value={s.preAlertMin} onChange={(e) => upd({ preAlertMin: Number(e.target.value) })}>
            {[0, 5, 10, 15, 30].map((m) => <option key={m} value={m}>{m === 0 ? t('set.preOff') : t('set.preMin', { n: m })}</option>)}
          </select>
        </label>
        </details>
        <details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer font-semibold">{t('set.dataPrivacy')}</summary><div className="mt-2 space-y-2"><button className="w-full rounded border border-slate-300 p-2 text-sm" onClick={()=>{localStorage.removeItem('settings');location.reload();}}>{t('set.resetSettings')}</button><button type="button" onClick={onQuit} className="w-full rounded-lg bg-red-600 p-2 text-sm font-semibold text-white shadow hover:bg-red-700">🚪 {t('set.quitApp')}</button></div></details>
      </aside>
    </div>
  );
}
