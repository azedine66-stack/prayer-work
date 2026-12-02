import { useState, useEffect } from 'react';
import type { City } from './types';
import { t } from './i18n';

interface QiblaProps {
  city?: City;
  theme?: any;
  lang?: string;
}

export default function Qibla({ city }: QiblaProps) {
  const [heading, setHeading] = useState<number | null>(null);
  const [qiblaDirection, setQiblaDirection] = useState<number>(67.5);
  const [error, setError] = useState<string | null>(null);

  const kaabaLat = 21.4225;
  const kaabaLon = 39.8262;

  useEffect(() => {
    let targetLat = city?.latitude ?? 33.5731; // Casablanca par défaut
    let targetLon = city?.longitude ?? -7.5898;

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          targetLat = position.coords.latitude;
          targetLon = position.coords.longitude;
          computeQibla(targetLat, targetLon);
        },
        (err) => {
          console.warn("GPS non disponible, utilisation de la ville active.", err);
          computeQibla(targetLat, targetLon);
        },
        { timeout: 10000 }
      );
    } else {
      computeQibla(targetLat, targetLon);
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

    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.alpha !== null) {
        setHeading(event.alpha);
      }
    };

    if (window.DeviceOrientationEvent) {
      window.addEventListener('deviceorientation', handleOrientation, true);
    } else {
      setError(t('qibla.errorCompass') || "Boussole non supportée sur cet appareil.");
    }

    return () => {
      if (window.DeviceOrientationEvent) {
        window.removeEventListener('deviceorientation', handleOrientation, true);
      }
    };
  }, [city]);

  const needleRotation = heading !== null ? qiblaDirection - heading : qiblaDirection;

  return (
    <div className="qibla-container flex flex-col items-center justify-center p-6 text-center">
      <h2 className="text-xl font-bold mb-2">{t('qibla.title') || "Direction de la Qibla"}</h2>
      <p className="text-sm opacity-80 mb-6">{t('qibla.subtitle') || "Orientez votre appareil pour aligner l'aiguille vers la Kaaba."}</p>

      <div className="qibla-compass-wrapper relative w-64 h-64 rounded-full border-4 border-slate-500 bg-slate-900 shadow-2xl flex items-center justify-center my-4">
        <span className="absolute top-2 text-xs font-bold text-red-400">N</span>
        <span className="absolute bottom-2 text-xs font-bold text-slate-400">S</span>
        <span className="absolute right-3 text-xs font-bold text-slate-400">E</span>
        <span className="absolute left-3 text-xs font-bold text-slate-400">W</span>

        <div 
          className="qibla-needle absolute w-full h-full transition-transform duration-300 ease-out"
          style={{ transform: `rotate(${needleRotation}deg)` }}
        >
          <div className="absolute top-6 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-b-[40px] border-b-emerald-500 filter drop-shadow" />
        </div>

        <div className="qibla-center-info z-10 bg-slate-800/90 px-4 py-2 rounded-full border border-slate-600 shadow">
          <span className="qibla-angle-value text-lg font-black text-emerald-400">
            {Math.round(qiblaDirection)}°
          </span>
        </div>
      </div>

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