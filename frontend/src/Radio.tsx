import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';

type Props = { lang: 'fr' | 'en' | 'ar'; themeClass?: string };
type Token = { url: string; expires: number };
const API = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';
const TEXT = {
  fr: { title: 'Radio Mohammed VI du Saint Coran', live: 'LIVE', connecting: 'Connexion à la radio…', retry: 'Reconnexion dans 3 secondes…', stopped: 'Lecture arrêtée', play: 'Écouter', pause: 'Pause', volume: 'Volume', error: 'La radio est momentanément indisponible.' },
  en: { title: 'Mohammed VI Radio of the Holy Quran', live: 'LIVE', connecting: 'Connecting to the radio…', retry: 'Reconnecting in 3 seconds…', stopped: 'Playback stopped', play: 'Play', pause: 'Pause', volume: 'Volume', error: 'The radio is temporarily unavailable.' },
  ar: { title: 'إذاعة محمد السادس للقرآن الكريم', live: 'مباشر', connecting: 'جارٍ الاتصال بالإذاعة…', retry: 'إعادة الاتصال خلال 3 ثوانٍ…', stopped: 'تم إيقاف التشغيل', play: 'استماع', pause: 'إيقاف مؤقت', volume: 'مستوى الصوت', error: 'الإذاعة غير متاحة مؤقتًا.' },
};

export default function Radio({ lang, themeClass = 'bg-white/80 text-slate-900' }: Props) {
  const words = TEXT[lang];
  const audioRef = useRef<HTMLAudioElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopped = useRef(false);
  const paused = useRef(false);
  const [status, setStatus] = useState<'connecting' | 'live' | 'retry' | 'stopped'>('connecting');
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.8);

  const dispose = useCallback(() => {
    if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
    const audio = audioRef.current;
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
  }, []);

  const start = useCallback(async () => {
    if (stopped.current || paused.current) return;
    setStatus('connecting'); dispose();
    try {
      const response = await fetch(`${API}/api/radio/token`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json() as Token;
      if (!data.url || !data.expires) throw new Error('Invalid token response');
      const audio = audioRef.current;
      if (!audio) return;
      audio.volume = volume;
      if (Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true, lowLatencyMode: true, backBufferLength: 30 });
        hlsRef.current = hls;
        hls.attachMedia(audio);
        hls.on(Hls.Events.MEDIA_ATTACHED, () => hls.loadSource(data.url));
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          audio.play().then(() => { setPlaying(true); setStatus('live'); }).catch(() => setStatus('stopped'));
        });
        hls.on(Hls.Events.ERROR, (_event: string, info: { fatal: boolean }) => {
          if (info.fatal) scheduleRetry();
        });
      } else if (audio.canPlayType('application/vnd.apple.mpegurl')) {
        audio.src = data.url;
        await audio.play(); setPlaying(true); setStatus('live');
      } else throw new Error('HLS not supported by this browser');
    } catch {
      scheduleRetry();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispose, volume]);

  const scheduleRetry = useCallback(() => {
    if (stopped.current || retryTimer.current) return;
    dispose(); setPlaying(false); setStatus('retry');
    retryTimer.current = setTimeout(() => { retryTimer.current = null; void start(); }, 3000);
  }, [dispose, start]);

  useEffect(() => {
    stopped.current = false; paused.current = false;
    void start();
    refreshTimer.current = setInterval(() => { if (!stopped.current && !paused.current) void start(); }, 5 * 60 * 1000);
    const audio = audioRef.current;
    const onPlaying = () => { setPlaying(true); setStatus('live'); };
    const onWaiting = () => { if (!stopped.current) setStatus('connecting'); };
    const onError = () => scheduleRetry();
    audio?.addEventListener('playing', onPlaying);
    audio?.addEventListener('waiting', onWaiting);
    audio?.addEventListener('error', onError);
    return () => {
      stopped.current = true;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      if (refreshTimer.current) clearInterval(refreshTimer.current);
      audio?.removeEventListener('playing', onPlaying);
      audio?.removeEventListener('waiting', onWaiting);
      audio?.removeEventListener('error', onError);
      dispose();
    };
  }, [start, scheduleRetry, dispose]);

  useEffect(() => { if (audioRef.current) audioRef.current.volume = volume; }, [volume]);
  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) { paused.current = true; audio.pause(); dispose(); setPlaying(false); setStatus('stopped'); }
    else { paused.current = false; stopped.current = false; await start(); }
  };
  const statusText = status === 'live' ? words.live : status === 'retry' ? words.retry : status === 'stopped' ? words.stopped : words.connecting;

  return <section className={`mt-4 rounded-3xl p-5 shadow-lg ${themeClass}`}>
    <audio ref={audioRef} preload="none" />
    <div className="flex items-center gap-3">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-700 text-2xl text-white" aria-hidden>☪</div>
      <div className="min-w-0 flex-1"><h2 className="text-lg font-bold">{words.title}</h2>
        <p className="mt-1 flex items-center gap-2 text-xs opacity-75">
          <span className={`inline-block h-2 w-2 rounded-full ${status === 'live' ? 'animate-pulse bg-red-500' : 'bg-amber-500'}`} />{statusText}
        </p>
      </div>
      {status === 'live' && <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-bold tracking-wider text-white">{words.live}</span>}
    </div>
    <div className="mt-6 flex items-center gap-4">
      <button type="button" onClick={toggle} className="rounded-full bg-emerald-700 px-6 py-3 font-semibold text-white shadow hover:bg-emerald-800">{playing ? words.pause : words.play}</button>
      <div className="flex-1"><label className="mb-1 block text-xs opacity-70">{words.volume} · {Math.round(volume * 100)}%</label>
        <input aria-label={words.volume} className="w-full accent-emerald-700" type="range" min="0" max="1" step="0.01" value={volume} onChange={e => setVolume(Number(e.target.value))} /></div>
    </div>
    <p className="mt-4 text-center text-xs opacity-60">HLS · renouvellement automatique du token</p>
  </section>;
}
