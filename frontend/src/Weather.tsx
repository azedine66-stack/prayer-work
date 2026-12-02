import { useEffect, useMemo, useState } from 'react';
import type { City, PrayerTimes } from './types';
import { t, type Lang } from './i18n';
import type { Theme } from './settings';

type Props = { city: City; lang: Lang; prayerTimes?: PrayerTimes | null; compact?: boolean; theme: Theme };
type WeatherData = {
  current: { temperature_2m: number; relative_humidity_2m: number; apparent_temperature: number; is_day: number; weather_code: number; wind_speed_10m: number; wind_direction_10m: number };
  hourly: { time: string[]; temperature_2m: number[]; weather_code: number[] };
  daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] };
};

export function usePrayerTemperatureMap(city: City | undefined, prayerTimes: PrayerTimes | null): Record<string, number | null> {
  const [temperatures, setTemperatures] = useState<Record<string, number | null>>({});

  useEffect(() => {
    if (!city || !prayerTimes || !Number.isFinite(city.latitude) || !Number.isFinite(city.longitude)) {
      setTemperatures({});
      return;
    }
    const controller = new AbortController();
    let active = true;
    const load = async () => {
      try {
        const params = new URLSearchParams({
          latitude: String(city.latitude), longitude: String(city.longitude),
          hourly: 'temperature_2m', timezone: 'Africa/Casablanca', forecast_days: '2',
        });
        const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Open-Meteo error');
        const forecast = await response.json() as { hourly?: { time: string[]; temperature_2m: number[] } };
        if (!forecast.hourly) throw new Error('Open-Meteo hourly forecast unavailable');

        const prayers = [
          ['fajr', prayerTimes.fajr], ['sunrise', prayerTimes.sunrise], ['dhuhr', prayerTimes.dhuhr],
          ['asr', prayerTimes.asr], ['maghrib', prayerTimes.maghrib], ['isha', prayerTimes.isha],
        ] as const;
        const next: Record<string, number | null> = {};
        for (const [key, prayerTime] of prayers) {
          const target = Date.parse(`${prayerTimes.date}T${prayerTime.slice(0, 5)}:00`);
          let bestIndex = -1;
          let bestDistance = Number.POSITIVE_INFINITY;
          forecast.hourly.time.forEach((hour, index) => {
            const distance = Math.abs(Date.parse(`${hour}:00`) - target);
            if (distance < bestDistance) { bestDistance = distance; bestIndex = index; }
          });
          next[key] = bestIndex >= 0 && bestDistance <= 60 * 60 * 1000
            ? forecast.hourly.temperature_2m[bestIndex] ?? null
            : null;
        }
        if (active) setTemperatures(next);
      } catch {
        if (active) setTemperatures({});
      }
    };
    void load();
    const refresh = window.setInterval(() => void load(), 30 * 60 * 1000);
    return () => { active = false; controller.abort(); window.clearInterval(refresh); };
  }, [city?.latitude, city?.longitude, prayerTimes?.date, prayerTimes?.fajr, prayerTimes?.sunrise, prayerTimes?.dhuhr, prayerTimes?.asr, prayerTimes?.maghrib, prayerTimes?.isha]);

  return temperatures;
}

const TXT: Record<Lang, Record<string, string>> = {
  fr: { title: 'Météo', now: 'Actuellement', max: 'Maximum', min: 'Minimum', humidity: 'Humidité', wind: 'Vent', direction: 'Direction', feels: 'Ressenti', prayer: 'Température à l’heure des prières', updated: 'Actualisé', loading: 'Chargement de la météo…', error: 'Météo momentanément indisponible', source: 'Source : Open-Meteo', calm: 'Calme', north: 'Nord', northeast: 'Nord-est', east: 'Est', southeast: 'Sud-est', south: 'Sud', southwest: 'Sud-ouest', west: 'Ouest', northwest: 'Nord-ouest' },
  en: { title: 'Weather', now: 'Current', max: 'High', min: 'Low', humidity: 'Humidity', wind: 'Wind', direction: 'Direction', feels: 'Feels like', prayer: 'Temperature at prayer times', updated: 'Updated', loading: 'Loading weather…', error: 'Weather temporarily unavailable', source: 'Source: Open-Meteo', calm: 'Calm', north: 'North', northeast: 'North-east', east: 'East', southeast: 'South-east', south: 'South', southwest: 'South-west', west: 'West', northwest: 'North-west' },
  ar: { title: 'الطقس', now: 'حالياً', max: 'العظمى', min: 'الصغرى', humidity: 'الرطوبة', wind: 'الرياح', direction: 'الاتجاه', feels: 'المحسوسة', prayer: 'درجة الحرارة عند أوقات الصلاة', updated: 'آخر تحديث', loading: 'جارٍ تحميل الطقس…', error: 'الطقس غير متاح مؤقتاً', source: 'المصدر: Open-Meteo', calm: 'هادئة', north: 'شمال', northeast: 'شمال شرقي', east: 'شرق', southeast: 'جنوب شرقي', south: 'جنوب', southwest: 'جنوب غربي', west: 'غرب', northwest: 'شمال غربي' },
};
const WEATHER: Record<number, [string, string]> = {
  0: ['☀️', 'Sunny'], 1: ['🌤️', 'Mainly clear'], 2: ['⛅', 'Partly cloudy'], 3: ['☁️', 'Overcast'],
  45: ['🌫️', 'Fog'], 48: ['🌫️', 'Rime fog'], 51: ['🌦️', 'Drizzle'], 53: ['🌦️', 'Drizzle'], 55: ['🌧️', 'Drizzle'],
  61: ['🌧️', 'Rain'], 63: ['🌧️', 'Rain'], 65: ['🌧️', 'Heavy rain'], 71: ['🌨️', 'Snow'], 73: ['🌨️', 'Snow'], 75: ['❄️', 'Heavy snow'],
  80: ['🌦️', 'Showers'], 81: ['🌧️', 'Showers'], 82: ['⛈️', 'Heavy showers'], 95: ['⛈️', 'Thunderstorm'], 96: ['⛈️', 'Thunderstorm'], 99: ['⛈️', 'Thunderstorm'],
};
const DIRECTIONS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
function weatherIcon(code: number) { return WEATHER[code]?.[0] ?? '🌡️'; }
function windDirection(degrees: number, labels: Record<string, string>) {
  const key = DIRECTIONS[Math.round(degrees / 45) % 8];
  return labels[key];
}
function prayerHour(date: string, time: string) { return `${date}T${time.slice(0, 5)}`; }

export default function WeatherPanel({ city, lang, prayerTimes, compact = false, theme }: Props) {
  const [data, setData] = useState<WeatherData | null>(null);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [error, setError] = useState(false);
  const labels = TXT[lang];

  useEffect(() => {
    let active = true;
    if (!city.latitude || !city.longitude) { setData(null); setError(true); return () => { active = false; }; }
    const load = async () => {
      try {
        const params = new URLSearchParams({
          latitude: String(city.latitude), longitude: String(city.longitude),
          current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m',
          hourly: 'temperature_2m,weather_code', daily: 'weather_code,temperature_2m_max,temperature_2m_min',
          timezone: 'Africa/Casablanca', forecast_days: '2',
        });
        const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
        if (!response.ok) throw new Error('Open-Meteo error');
        const json = await response.json() as WeatherData;
        if (active) { setData(json); setUpdated(new Date()); setError(false); }
      } catch { if (active) setError(true); }
    };
    load();
    const timer = window.setInterval(load, 30 * 60 * 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, [city.latitude, city.longitude]);

  const prayerTemperatures = useMemo(() => {
    if (!data || !prayerTimes) return [];
    const names = [['fajr', prayerTimes.fajr], ['sunrise', prayerTimes.sunrise], ['dhuhr', prayerTimes.dhuhr], ['asr', prayerTimes.asr], ['maghrib', prayerTimes.maghrib], ['isha', prayerTimes.isha]] as const;
    return names.map(([key, time]) => {
      const target = prayerHour(prayerTimes.date, time);
      let index = data.hourly.time.indexOf(target);
      if (index < 0) {
        const hour = Number(time.slice(0, 2)) + (Number(time.slice(3, 5)) >= 30 ? 1 : 0);
        const rounded = `${prayerTimes.date}T${String(hour % 24).padStart(2, '0')}:00`;
        index = data.hourly.time.indexOf(rounded);
      }
      if (index < 0) index = data.hourly.time.findIndex((v) => v.slice(0, 13) === target.slice(0, 13));
      return { key, time, temp: index >= 0 ? data.hourly.temperature_2m[index] : null };
    });
  }, [data, prayerTimes]);

  if (!data) return <div className={`mt-4 rounded-2xl p-4 text-sm ${theme.card} ${theme.muted}`}>{error ? labels.error : labels.loading}</div>;
  const c = data.current;
  const todayIndex = Math.max(0, data.daily.time.indexOf(new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' })));
  const dayIcon = weatherIcon(data.daily.weather_code[todayIndex] ?? c.weather_code);
  return <section className={`rounded-2xl p-4 shadow-sm ${theme.card} ${compact ? '' : 'mt-4'}`}>
    <div className="flex items-center justify-between gap-2">
      <div><h2 className="font-bold">{labels.title} · {city.name}</h2><p className={`text-xs ${theme.muted}`}>{labels.now}</p></div>
      <span className="text-4xl" aria-hidden>{weatherIcon(c.weather_code) || dayIcon}</span>
    </div>
    <div className="mt-2 flex items-end gap-3"><strong className="text-4xl">{Math.round(c.temperature_2m)}°</strong><span className={`pb-1 text-sm ${theme.muted}`}>{labels.feels}: {Math.round(c.apparent_temperature)}°</span></div>
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Metric theme={theme} label={labels.max} value={`${Math.round(data.daily.temperature_2m_max[todayIndex])}°`} />
      <Metric theme={theme} label={labels.min} value={`${Math.round(data.daily.temperature_2m_min[todayIndex])}°`} />
      <Metric theme={theme} label={labels.humidity} value={`${c.relative_humidity_2m}%`} />
      <Metric theme={theme} label={labels.wind} value={`${Math.round(c.wind_speed_10m)} km/h`} />
    </div>
    <p className={`mt-3 text-sm ${theme.muted}`}>{labels.direction}: <span className="inline-block" style={{ transform: `rotate(${c.wind_direction_10m}deg)` }}>↑</span> {windDirection(c.wind_direction_10m, labels)}</p>
    {prayerTemperatures.length > 0 && <div className="mt-4 border-t border-current/20 pt-3">
      <h3 className="mb-2 text-sm font-semibold">{labels.prayer}</h3>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {prayerTemperatures.map((p) => <div key={p.key} className={`rounded-lg p-2 text-center ${theme.today}`}><p className={`text-xs ${theme.muted}`}>{t(`prayer.${p.key}`)}</p><p className="font-semibold">{p.temp == null ? '—' : `${Math.round(p.temp)}°`}</p></div>)}
      </div>
    </div>}
    <p className={`mt-3 text-xs ${theme.muted} opacity-70`}>{labels.source} · {labels.updated} {updated?.toLocaleTimeString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
  </section>;
}
function Metric({ label, value, theme }: { label: string; value: string; theme: Theme }) { return <div className={`rounded-lg p-3 ${theme.today}`}><p className={`text-xs ${theme.muted}`}>{label}</p><p className="mt-1 font-semibold">{value}</p></div>; }
