import { useState, useEffect, useRef, useCallback } from 'react';
import type { City } from './types';
import { t } from './i18n';
import { requestDevicePosition } from './deviceLocation';
import type { Theme } from './settings';

interface QiblaProps {
  city?: City;
  theme?: Theme;
  lang?: 'fr' | 'en' | 'ar';
}

const normalizeAngle = (angle: number) => ((angle % 360) + 360) % 360;
const shortestAngle = (angle: number) => ((angle + 540) % 360) - 180;

export default function Qibla({ city, theme }: QiblaProps) {
  const [heading, setHeading] = useState<number | null>(null);
  const [qiblaDirection, setQiblaDirection] = useState<number>(67.5);
  const [error, setError] = useState<string | null>(null);
  const [sensorEnabled, setSensorEnabled] = useState(false);
  const [aligned, setAligned] = useState(false);
  const alignedRef = useRef(false);
  const filteredVector = useRef<{ x: number; y: number } | null>(null);
  const dark = Boolean(theme?.page.includes('bg-slate-900') || theme?.page.includes('bg-[#2a1c13]'));

  const kaabaLat = 21.4225;
  const kaabaLon = 39.8262;

  useEffect(() => {
    let targetLat = city?.latitude ?? 33.5731; // Casablanca par défaut
    let targetLon = city?.longitude ?? -7.5898;
    computeQibla(targetLat, targetLon);

    {
      requestDevicePosition(
        (position) => {
          targetLat = position.coords.latitude;
          targetLon = position.coords.longitude;
          computeQibla(targetLat, targetLon);
        },
        (err) => {
          console.warn("GPS non disponible, utilisation de la ville active.", err);
          computeQibla(targetLat, targetLon);
        },
        { timeout: 12000, maximumAge: 30000, enableHighAccuracy: true }
      );
    }

    function computeQibla(lat: number, lon: number) {
      const φ1 = (lat * Math.PI) / 180;
      const φ2 = (kaabaLat * Math.PI) / 180;
      const Δλ = ((kaabaLon - lon) * Math.PI) / 180;

      const y = Math.sin(Δλ) * Math.cos(φ2);
      const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
      let θ = Math.atan2(y, x);
      let qibla = (θ * 180) / Math.PI;
      qibla = (qibla + 360) % 360;
      
      setQiblaDirection(qibla);
    }
  }, [city]);

  useEffect(() => {
    if (!sensorEnabled) return;
    const handleOrientation = (rawEvent: Event) => {
      const event = rawEvent as DeviceOrientationEvent & { webkitCompassHeading?: number };
      let deviceHeading: number;
      if (Number.isFinite(event.webkitCompassHeading)) {
        deviceHeading = event.webkitCompassHeading as number;
      } else if (event.alpha !== null && Number.isFinite(event.alpha)) {
        const screenAngle = window.screen.orientation?.angle ?? (window as Window & { orientation?: number }).orientation ?? 0;
        deviceHeading = 360 - event.alpha + screenAngle;
      } else return;

      const radians = normalizeAngle(deviceHeading) * Math.PI / 180;
      const vector = filteredVector.current;
      const x = vector ? vector.x * 0.82 + Math.cos(radians) * 0.18 : Math.cos(radians);
      const y = vector ? vector.y * 0.82 + Math.sin(radians) * 0.18 : Math.sin(radians);
      filteredVector.current = { x, y };
      const smoothed = normalizeAngle(Math.atan2(y, x) * 180 / Math.PI);
      setHeading(smoothed);
      const distance = Math.abs(shortestAngle(qiblaDirection - smoothed));
      if (distance <= 4 && !alignedRef.current) {
        alignedRef.current = true;
        setAligned(true);
        if (typeof navigator.vibrate === 'function') navigator.vibrate([110, 60, 110]);
      } else if (distance >= 9 && alignedRef.current) {
        alignedRef.current = false;
        setAligned(false);
      }
    };
    const absoluteSupported = 'ondeviceorientationabsolute' in window;
    window.addEventListener(absoluteSupported ? 'deviceorientationabsolute' : 'deviceorientation', handleOrientation, true);
    return () => window.removeEventListener(absoluteSupported ? 'deviceorientationabsolute' : 'deviceorientation', handleOrientation, true);
  }, [sensorEnabled, qiblaDirection]);

  const enableCompass = useCallback(async () => {
    setError(null);
    if (typeof DeviceOrientationEvent === 'undefined') {
      setError(t('qibla.errorCompass'));
      return;
    }
    const deviceOrientation = DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };
    if (typeof deviceOrientation.requestPermission === 'function') {
      try {
        const permission = await deviceOrientation.requestPermission();
        if (permission !== 'granted') {
          setError(t('qibla.compassPermission'));
          return;
        }
      } catch {
        setError(t('qibla.compassPermission'));
        return;
      }
    }
    filteredVector.current = null;
    setSensorEnabled(true);
  }, []);

  const needleRotation = heading !== null ? shortestAngle(qiblaDirection - heading) : 0;
  const compassClasses = `qibla-container flex flex-col items-center justify-center p-6 text-center ${dark ? 'text-inherit' : 'text-slate-800'}`;

  return (
    <div className={compassClasses}>
      <h2 className="text-xl font-bold mb-2">{t('qibla.title') || "Direction de la Qibla"}</h2>
      <p className="text-sm opacity-80 mb-3">{t('qibla.subtitle')}</p><p className={`rounded-full border-2 shadow-2xl text-xl font-bold ${theme?.accent}`}>🕋</p>
      <button type="button" onClick={() => void enableCompass()} className={`mb-3 rounded-lg px-4 py-2 text-sm font-medium ${theme?.accent ?? 'bg-emerald-600 text-white'}`}>
        {t(sensorEnabled ? 'qibla.compassActive' : 'qibla.enableCompass')}
      </button>

      <div className={`qibla-compass-wrapper relative my-4 flex h-64 w-64 items-center justify-center rounded-full border-4 shadow-2xl ${dark ? 'border-slate-500 bg-slate-900' : 'border-slate-400 bg-slate-100'}`}>
        <span className="absolute top-9 text-xs font-bold opacity-60">N</span>
        <span className="absolute bottom-9 text-xs font-bold opacity-60">S</span>
        <span className="absolute right-9 text-xs font-bold opacity-60">E</span>
        <span className="absolute left-9 text-xs font-bold opacity-60">W</span>

        <svg className="absolute left-1/2 top-1 z-20 h-9 w-12 -translate-x-1/2" viewBox="0 0 48 36" role="img" aria-label={t('qibla.marker')}>
          <path d="M24 1 43 29 24 23 5 29Z" fill={aligned ? '#facc15' : '#10b981'} stroke={dark ? '#052e24' : '#065f46'} strokeWidth="2" strokeLinejoin="round" />
          <circle cx="24" cy="20" r="3" fill={dark ? '#f8fafc' : '#064e3b'} />
        </svg>

        <div 
          className="qibla-needle absolute w-full h-full transition-transform duration-300 ease-out"
          style={{ transform: `rotate(${needleRotation}deg)` }}
        >
          <svg className="absolute left-1/2 top-0 h-12 w-8 -translate-x-1/2 drop-shadow" viewBox="0 0 32 48" aria-hidden="true">
            <path d="M16 2 29 42 16 34 3 42Z" fill="#38bdf8" stroke="#0c4a6e" strokeWidth="2" strokeLinejoin="round" />
          </svg>
        </div>

        <div className={`qibla-center-info z-10 rounded-full border px-4 py-2 shadow ${dark ? 'border-slate-600 bg-slate-800/90' : 'border-slate-300 bg-white/90'}`}>
          <span className={`qibla-angle-value text-lg font-black ${dark ? 'text-emerald-300' : 'text-emerald-700'}`}>{qiblaDirection.toFixed(1)}°</span>
        </div>
      </div>

      <p className={`mt-1 min-h-5 text-sm font-semibold ${aligned ? 'text-emerald-500' : 'opacity-70'}`}>{aligned ? t('qibla.aligned') : heading === null ? t('qibla.waitingCompass') : t('qibla.alignHint')}</p>

      <p className="text-xs opacity-70 mt-2">
        {t('qibla.angle')?.replace('{value}', qiblaDirection.toFixed(1)) || `Angle calculé : ${qiblaDirection.toFixed(1)}° par rapport au Nord.`}
      </p>

      {error && (
        <div className="mt-4 p-3 bg-amber-500/20 border border-amber-500/50 rounded-xl text-xs text-amber-200">
          {error}
        </div>
      )}
    </div>
  );
}
