import { useEffect, useMemo, useState } from 'react';
import type { City, PrayerTimes } from './types';
import { t, type Lang } from './i18n';
import type { Theme } from './settings';

type Props = { city: City; cityLabel?: string; lang: Lang; prayerTimes?: PrayerTimes | null; compact?: boolean; theme: Theme };
type WeatherData = {
  current: { temperature_2m: number; relative_humidity_2m: number; apparent_temperature: number; is_day: number; weather_code: number; wind_speed_10m: number; wind_direction_10m: number; pressure_msl: number };
  hourly: { time: string[]; temperature_2m: number[]; weather_code: number[]; precipitation_probability: number[]; precipitation: number[] };
  daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] };
};
type AirQualityData = { current: { us_aqi: number; pm2_5: number } };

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
  fr: { title: 'Météo', now: 'Actuellement', max: 'Maximum', min: 'Minimum', humidity: 'Humidité', wind: 'Vent', direction: 'Direction', feels: 'Ressenti', pressure: 'Pression', precipitation: 'Précipitations prévues (6 h)', airQuality: 'Qualité de l’air (AQI)', pm25: 'PM2.5', unavailable: 'Indisponible', prayer: 'Température à l’heure des prières', updated: 'Actualisé', loading: 'Chargement de la météo…', error: 'Météo momentanément indisponible', source: 'Source : Open-Meteo', calm: 'Calme', north: 'Nord', northeast: 'Nord-est', east: 'Est', southeast: 'Sud-est', south: 'Sud', southwest: 'Sud-ouest', west: 'Ouest', northwest: 'Nord-ouest', sunny: 'Ensoleillé', mainlyClear: 'Peu nuageux', partlyCloudy: 'Partiellement nuageux', overcast: 'Couvert', fog: 'Brouillard', rimeFog: 'Brouillard givrant', drizzle: 'Bruine', rain: 'Pluie', heavyRain: 'Forte pluie', snow: 'Neige', heavySnow: 'Forte neige', showers: 'Averses', heavyShowers: 'Fortes averses', thunderstorm: 'Orage', aqiGood: 'Bon', aqiModerate: 'Modéré', aqiSensitive: 'Mauvais pour les personnes sensibles', aqiUnhealthy: 'Mauvais', aqiVeryUnhealthy: 'Très mauvais', aqiHazardous: 'Dangereux' },
  en: { title: 'Weather', now: 'Current', max: 'High', min: 'Low', humidity: 'Humidity', wind: 'Wind', direction: 'Direction', feels: 'Feels like', pressure: 'Pressure', precipitation: 'Precipitation forecast (6 h)', airQuality: 'Air quality (AQI)', pm25: 'PM2.5', unavailable: 'Unavailable', prayer: 'Temperature at prayer times', updated: 'Updated', loading: 'Loading weather…', error: 'Weather temporarily unavailable', source: 'Source: Open-Meteo', calm: 'Calm', north: 'North', northeast: 'North-east', east: 'East', southeast: 'South-east', south: 'South', southwest: 'South-west', west: 'West', northwest: 'North-west', sunny: 'Sunny', mainlyClear: 'Mainly clear', partlyCloudy: 'Partly cloudy', overcast: 'Overcast', fog: 'Fog', rimeFog: 'Rime fog', drizzle: 'Drizzle', rain: 'Rain', heavyRain: 'Heavy rain', snow: 'Snow', heavySnow: 'Heavy snow', showers: 'Showers', heavyShowers: 'Heavy showers', thunderstorm: 'Thunderstorm', aqiGood: 'Good', aqiModerate: 'Moderate', aqiSensitive: 'Unhealthy for sensitive groups', aqiUnhealthy: 'Unhealthy', aqiVeryUnhealthy: 'Very unhealthy', aqiHazardous: 'Hazardous' },
  ar: { title: 'الطقس', now: 'حالياً', max: 'العظمى', min: 'الصغرى', humidity: 'الرطوبة', wind: 'الرياح', direction: 'الاتجاه', feels: 'المحسوسة', pressure: 'الضغط', precipitation: 'توقعات الأمطار (6 ساعات)', airQuality: 'جودة الهواء (AQI)', pm25: 'PM2.5', unavailable: 'غير متاح', prayer: 'درجة الحرارة عند أوقات الصلاة', updated: 'آخر تحديث', loading: 'جارٍ تحميل الطقس…', error: 'الطقس غير متاح مؤقتاً', source: 'المصدر: Open-Meteo', calm: 'هادئة', north: 'شمال', northeast: 'شمال شرقي', east: 'شرق', southeast: 'جنوب شرقي', south: 'جنوب', southwest: 'جنوب غربي', west: 'غرب', northwest: 'شمال غربي', sunny: 'مشمس', mainlyClear: 'صافٍ غالباً', partlyCloudy: 'غائم جزئياً', overcast: 'غائم', fog: 'ضباب', rimeFog: 'ضباب متجمد', drizzle: 'رذاذ', rain: 'مطر', heavyRain: 'أمطار غزيرة', snow: 'ثلج', heavySnow: 'ثلوج كثيفة', showers: 'زخات', heavyShowers: 'زخات غزيرة', thunderstorm: 'عاصفة رعدية', aqiGood: 'جيد', aqiModerate: 'معتدل', aqiSensitive: 'غير صحي للفئات الحساسة', aqiUnhealthy: 'غير صحي', aqiVeryUnhealthy: 'سيئ جداً', aqiHazardous: 'خطير' },
};
const WEATHER: Record<number, [string, string]> = {
  0: ['☀️', 'sunny'], 1: ['🌤️', 'mainlyClear'], 2: ['⛅', 'partlyCloudy'], 3: ['☁️', 'overcast'],
  45: ['🌫️', 'fog'], 48: ['🌫️', 'rimeFog'], 51: ['🌦️', 'drizzle'], 53: ['🌦️', 'drizzle'], 55: ['🌧️', 'drizzle'],
  61: ['🌧️', 'rain'], 63: ['🌧️', 'rain'], 65: ['🌧️', 'heavyRain'], 71: ['🌨️', 'snow'], 73: ['🌨️', 'snow'], 75: ['❄️', 'heavySnow'],
  80: ['🌦️', 'showers'], 81: ['🌧️', 'showers'], 82: ['⛈️', 'heavyShowers'], 95: ['⛈️', 'thunderstorm'], 96: ['⛈️', 'thunderstorm'], 99: ['⛈️', 'thunderstorm'],
};
const DIRECTIONS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
function weatherIcon(code: number, isDay = 1) {
  if (!isDay && code <= 1) return '🌙';
  return WEATHER[code]?.[0] ?? '🌡️';
}
function windDirection(degrees: number, labels: Record<string, string>) {
  const key = DIRECTIONS[Math.round(degrees / 45) % 8];
  return labels[key];
}
function prayerHour(date: string, time: string) { return `${date}T${time.slice(0, 5)}`; }
function airQualityLabel(aqi: number, labels: Record<string, string>) {
  if (aqi <= 50) return labels.aqiGood;
  if (aqi <= 100) return labels.aqiModerate;
  if (aqi <= 150) return labels.aqiSensitive;
  if (aqi <= 200) return labels.aqiUnhealthy;
  if (aqi <= 300) return labels.aqiVeryUnhealthy;
  return labels.aqiHazardous;
}

function localizedCityName(city: City, lang: Lang): string {
  return lang === 'ar' && city.nameAr ? city.nameAr : lang === 'en' ? city.nameEn ?? city.name : city.nameFr ?? city.name;
}

export default function WeatherPanel({ city, cityLabel, lang, prayerTimes, compact = false, theme }: Props) {
  const [data, setData] = useState<WeatherData | null>(null);
  const [airQuality, setAirQuality] = useState<AirQualityData['current'] | null>(null);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [error, setError] = useState(false);
  const [airQualityError, setAirQualityError] = useState(false);
  const labels = TXT[lang];
  const displayCityName = cityLabel ?? localizedCityName(city, lang);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setData(null);
    setAirQuality(null);
    setError(false);
    setAirQualityError(false);
    if (!Number.isFinite(city.latitude) || !Number.isFinite(city.longitude)) {
      setError(true);
      setAirQualityError(true);
      return () => { active = false; controller.abort(); };
    }
    const load = async () => {
      const params = new URLSearchParams({
        latitude: String(city.latitude), longitude: String(city.longitude),
        current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl',
        hourly: 'temperature_2m,weather_code,precipitation_probability,precipitation',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min',
        timezone: 'Africa/Casablanca', forecast_days: '2',
      });
      const weatherRequest = fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Open-Meteo forecast error');
          return response.json() as Promise<WeatherData>;
        })
        .then((json) => {
          if (active) { setData(json); setUpdated(new Date()); setError(false); }
        })
        .catch(() => { if (active && !controller.signal.aborted) setError(true); });
      const airParams = new URLSearchParams({
        latitude: String(city.latitude), longitude: String(city.longitude),
        current: 'us_aqi,pm2_5', timezone: 'Africa/Casablanca',
      });
      const airRequest = fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${airParams}`, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Open-Meteo air quality error');
          return response.json() as Promise<AirQualityData>;
        })
        .then((json) => {
          if (active) { setAirQuality(json.current); setAirQualityError(false); }
        })
        .catch(() => { if (active && !controller.signal.aborted) setAirQualityError(true); });
      await Promise.all([weatherRequest, airRequest]);
    };
    void load();
    const timer = window.setInterval(() => void load(), 30 * 60 * 1000);
    return () => { active = false; controller.abort(); window.clearInterval(timer); };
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
  const forecastStart = data.hourly.time.findIndex((hour) => hour.slice(0, 13) >= new Date().toLocaleString('sv-SE', { timeZone: 'Africa/Casablanca' }).replace(' ', 'T').slice(0, 13));
  const nextHours = forecastStart >= 0 ? data.hourly.time.slice(forecastStart, forecastStart + 6) : [];
  const precipitationIndices = nextHours.map((hour) => data.hourly.time.indexOf(hour));
  const precipitationChance = precipitationIndices.length
    ? Math.max(...precipitationIndices.map((index) => data.hourly.precipitation_probability[index] ?? 0))
    : null;
  const precipitationTotal = precipitationIndices.length
    ? precipitationIndices.reduce((total, index) => total + (data.hourly.precipitation[index] ?? 0), 0)
    : null;
  return <section className={`rounded-2xl p-4 shadow-sm ${theme.card} ${compact ? '' : 'mt-4'}`}>
    <div className="flex items-center justify-between gap-2">
      <div><h2 className="font-bold">{labels.title} · {displayCityName}</h2><p className={`text-xs ${theme.muted}`}>{labels.now}</p></div>
      <span className="text-4xl" aria-hidden>{weatherIcon(c.weather_code, c.is_day)}</span>
    </div>
    <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1"><strong className="text-4xl">{Math.round(c.temperature_2m)}°</strong><span className={`pb-1 text-sm ${theme.muted}`}>{labels.feels}: {Math.round(c.apparent_temperature)}°</span><span className="pb-1 text-sm font-medium">{labels[WEATHER[c.weather_code]?.[1] ?? 'unavailable']}</span></div>
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
      <Metric theme={theme} label={labels.max} value={`${Math.round(data.daily.temperature_2m_max[todayIndex])}°`} />
      <Metric theme={theme} label={labels.min} value={`${Math.round(data.daily.temperature_2m_min[todayIndex])}°`} />
      <Metric theme={theme} label={labels.humidity} value={`${c.relative_humidity_2m}%`} />
      <Metric theme={theme} label={labels.wind} value={`${Math.round(c.wind_speed_10m)} km/h`} />
      <Metric theme={theme} label={labels.pressure} value={`${Math.round(c.pressure_msl)} hPa`} />
      <Metric theme={theme} label={labels.precipitation} value={precipitationChance == null ? '—' : `${precipitationChance}%`} detail={precipitationTotal == null ? undefined : `${precipitationTotal.toFixed(1)} mm`} />
      <Metric theme={theme} label={labels.airQuality} value={airQuality ? `${Math.round(airQuality.us_aqi)} · ${airQualityLabel(airQuality.us_aqi, labels)}` : airQualityError ? labels.unavailable : '…'} detail={airQuality ? `${labels.pm25}: ${airQuality.pm2_5.toFixed(1)} µg/m³` : undefined} />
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
function Metric({ label, value, detail, theme }: { label: string; value: string; detail?: string; theme: Theme }) { return <div className={`rounded-lg p-3 ${theme.today}`}><p className={`text-xs ${theme.muted}`}>{label}</p><p className="mt-1 font-semibold">{value}</p>{detail && <p className={`mt-1 text-xs ${theme.muted}`}>{detail}</p>}</div>; }
