
import { useCallback, useEffect, useRef, useState } from 'react';
// Build légère suffisante pour le flux audio HLS de la radio.
import Hls from 'hls.js/light';
import type { Lang } from './i18n';
import type { Theme } from './settings';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';
const BAR_COUNT = 28;

const TXT: Record<Lang, Record<string, string>> = {
  fr: {
    title: 'Radio Mohammed VI du Saint Coran',
    subtitle: 'Diffusion en direct',
    play: 'Écouter',
    pause: 'Pause',
    reconnecting: 'Reconnexion dans 3 secondes…',
    loading: 'Connexion à la radio…',
    live: 'LIVE',
    stopped: 'Arrêtée',
    volume: 'Volume',
    unsupported: 'La lecture HLS n’est pas prise en charge par ce navigateur.',
    visualizer: 'Niveau sonore',
  },
  en: {
    title: 'Mohammed VI Radio of the Holy Quran',
    subtitle: 'Live broadcast',
    play: 'Listen',
    pause: 'Pause',
    reconnecting: 'Reconnecting in 3 seconds…',
    loading: 'Connecting to radio…',
    live: 'LIVE',
    stopped: 'Stopped',
    volume: 'Volume',
    unsupported: 'HLS playback is not supported by this browser.',
    visualizer: 'Audio levels',
  },
  ar: {
    title: 'إذاعة محمد السادس للقرآن الكريم',
    subtitle: 'بث مباشر',
    play: 'استمع',
    pause: 'إيقاف مؤقت',
    reconnecting: 'إعادة الاتصال بعد 3 ثوانٍ…',
    loading: 'جارٍ الاتصال بالإذاعة…',
    live: 'مباشر',
    stopped: 'متوقفة',
    volume: 'مستوى الصوت',
    unsupported: 'هذا المتصفح لا يدعم تشغيل HLS.',
    visualizer: 'مستوى الصوت',
  },
};

type Token = {
  url: string;
  expires: number;
  refreshAfterSeconds: number;
  tokenPath: string;
};

type Status = 'idle' | 'loading' | 'live' | 'retry' | 'error';

export default function RadioPlayer({ lang, theme, effect = 'none', active = true, autoPlay = false, persistAcrossTabs = false }: { lang: Lang; theme: Theme; effect?: 'none' | 'laser' | 'frosted' | 'light' | 'aurora'; active?: boolean; autoPlay?: boolean; persistAcrossTabs?: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);

  const retryRef = useRef<number | null>(null);
  const refreshRef = useRef<number | null>(null);

  const aliveRef = useRef(true);
  const playingRef = useRef(false);
  const busyRef = useRef(false);

  const connectRef = useRef<() => Promise<void>>(async () => {});

  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [volume, setVolume] = useState(0.75);
  const [unsupported, setUnsupported] = useState(false);
  const [levels, setLevels] = useState<number[]>(() => Array(BAR_COUNT).fill(0));

  const volumeRef = useRef(0.75);
  const labels = TXT[lang];

  const ensureAnalyser = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || typeof window.AudioContext === 'undefined') return;
    try {
      const context = audioContextRef.current ?? new AudioContext();
      audioContextRef.current = context;
      if (!analyserRef.current) {
        const analyser = context.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        const source = context.createMediaElementSource(audio);
        source.connect(analyser);
        analyser.connect(context.destination);
        analyserRef.current = analyser;
        sourceRef.current = source;
      }
      if (context.state === 'suspended') void context.resume().catch(() => {});
    } catch {
      // Keep radio playback available if Web Audio analysis is unavailable.
    }
  }, []);

  // Synchroniser l'état React avec les callbacks asynchrones.
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    if (playing) ensureAnalyser();
  }, [playing, ensureAnalyser]);

  useEffect(() => {
    const analyser = analyserRef.current;
    if (!playing || !analyser) {
      setLevels(Array(BAR_COUNT).fill(0));
      return;
    }
    const spectrum = new Uint8Array(analyser.frequencyBinCount);
    let frame = 0;
    let lastUpdate = 0;
    const draw = (timestamp: number) => {
      analyser.getByteFrequencyData(spectrum);
      if (timestamp - lastUpdate >= 70) {
        const width = Math.max(1, Math.floor(spectrum.length / BAR_COUNT));
        const next = Array.from({ length: BAR_COUNT }, (_, bar) => {
          const start = bar * width;
          const end = bar === BAR_COUNT - 1 ? spectrum.length : Math.min(spectrum.length, start + width);
          let total = 0;
          for (let bin = start; bin < end; bin++) total += spectrum[bin];
          return end > start ? total / (end - start) / 255 : 0;
        });
        setLevels(next);
        lastUpdate = timestamp;
      }
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [playing]);

  useEffect(() => () => {
    sourceRef.current?.disconnect();
    analyserRef.current?.disconnect();
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') void audioContextRef.current.close();
  }, []);

  // The settings panel controls autoplay on entry and whether playback survives tab changes.
  useEffect(() => {
    if (active && autoPlay) setPlaying(true);
    else if (!active && !persistAcrossTabs) setPlaying(false);
  }, [active, autoPlay, persistAcrossTabs]);

  const clearTimers = useCallback(() => {
    if (retryRef.current !== null) {
      window.clearTimeout(retryRef.current);
      retryRef.current = null;
    }

    if (refreshRef.current !== null) {
      window.clearTimeout(refreshRef.current);
      refreshRef.current = null;
    }
  }, []);

  const destroy = useCallback(() => {
    clearTimers();

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const audio = audioRef.current;

    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
  }, [clearTimers]);

  const getToken = useCallback(async (): Promise<Token> => {
    const response = await fetch(`${API}/api/radio/token`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Token HTTP ${response.status}`);
    }

    const token = await response.json() as Token;

    if (!token.url || !token.url.startsWith('https://')) {
      throw new Error('URL du flux radio invalide.');
    }

    if (!token.url.includes('token=') ||
        !token.url.includes('token_path=') ||
        !token.url.includes('expires=')) {
      throw new Error('Paramètres EasyBroadcast incomplets.');
    }

    return token;
  }, []);

  /**
   * Ajoute aux playlists et segments HLS les paramètres complets
   * de signature du manifeste, sans supprimer les paramètres déjà présents.
   */
  const signChildResource = useCallback(
    (requestUrl: string, signedUrl: URL, tokenPath: string): string => {
      try {
        const resource = new URL(requestUrl, signedUrl);

        let scopePath = tokenPath || signedUrl.pathname.substring(
          0,
          signedUrl.pathname.lastIndexOf('/')
        );

        try {
          scopePath = decodeURIComponent(scopePath);
        } catch {
          // Garder le chemin d'origine si le décodage est impossible.
        }

        // Ne signer que les ressources du répertoire autorisé.
        if (!resource.pathname.startsWith(scopePath)) {
          return requestUrl;
        }

        const rawParams = signedUrl.search.substring(1);

        if (!rawParams) {
          return requestUrl;
        }

        const existingKeys = new Set<string>();

        resource.search
          .replace(/^\?/, '')
          .split('&')
          .filter(Boolean)
          .forEach((part) => {
            const key = part.split('=', 1)[0];

            try {
              existingKeys.add(decodeURIComponent(key));
            } catch {
              existingKeys.add(key);
            }
          });

        const missingParams = rawParams.split('&').filter((part) => {
          const key = part.split('=', 1)[0];

          try {
            return !existingKeys.has(decodeURIComponent(key));
          } catch {
            return !existingKeys.has(key);
          }
        });

        if (missingParams.length > 0) {
          const addition = missingParams.join('&');

          resource.search = resource.search
            ? `${resource.search}&${addition}`
            : `?${addition}`;
        }

        return resource.toString();
      } catch {
        return requestUrl;
      }
    },
    []
  );

  const scheduleRefresh = useCallback((token: Token) => {
    if (refreshRef.current !== null) {
      window.clearTimeout(refreshRef.current);
    }

    const now = Date.now();

    const untilExpiry = token.expires > 0
      ? Math.max(1000, token.expires * 1000 - now - 30000)
      : 300000;

    const requestedDelay =
      token.refreshAfterSeconds > 0
        ? token.refreshAfterSeconds * 1000
        : 300000;

    const delay = Math.max(
      1000,
      Math.min(300000, requestedDelay, untilExpiry)
    );

    refreshRef.current = window.setTimeout(() => {
      refreshRef.current = null;
      void connectRef.current();
    }, delay);
  }, []);

  const queueRetry = useCallback(() => {
    if (!aliveRef.current || !playingRef.current) {
      return;
    }

    if (retryRef.current !== null) {
      return;
    }

    destroy();
    setStatus('retry');

    retryRef.current = window.setTimeout(() => {
      retryRef.current = null;
      void connectRef.current();
    }, 3000);
  }, [destroy]);

  const refreshImmediately = useCallback(() => {
    if (!aliveRef.current || !playingRef.current) {
      return;
    }

    clearTimers();

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const audio = audioRef.current;

    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }

    setStatus('loading');

    // Le serveur a refusé une ressource : demander immédiatement
    // une nouvelle signature EasyBroadcast.
    window.setTimeout(() => {
      if (aliveRef.current && playingRef.current) {
        void connectRef.current();
      }
    }, 250);
  }, [clearTimers]);

  const connect = useCallback(async () => {
    if (
      busyRef.current ||
      !aliveRef.current ||
      !playingRef.current
    ) {
      return;
    }

    busyRef.current = true;
    setStatus('loading');

    try {
      const token = await getToken();

      if (!aliveRef.current || !playingRef.current) {
        return;
      }

      const audio = audioRef.current;

      if (!audio) {
        return;
      }

      audio.volume = volumeRef.current;

      const signedUrl = new URL(token.url);

      // Navigateur avec prise en charge HLS via Media Source Extensions.
      if (Hls.isSupported()) {
        if (hlsRef.current) {
          hlsRef.current.destroy();
          hlsRef.current = null;
        }

        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 30,

          xhrSetup: (xhr, requestUrl) => {
            const completeUrl = signChildResource(
              requestUrl,
              signedUrl,
              token.tokenPath
            );

            if (completeUrl !== requestUrl) {
              xhr.open('GET', completeUrl, true);
            }
          },
        });

        hlsRef.current = hls;

        hls.on(Hls.Events.MEDIA_ATTACHED, () => {
          if (aliveRef.current && playingRef.current) {
            hls.loadSource(token.url);
          }
        });

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (!aliveRef.current || !playingRef.current) {
            return;
          }

          audio.play()
            .then(() => {
              if (aliveRef.current) {
                setStatus('live');
              }
            })
            .catch(() => {
              if (aliveRef.current) {
                setStatus('idle');
              }
            });
        });

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal || !aliveRef.current || !playingRef.current) {
            return;
          }

          // Un 403 sur le manifeste ou un segment exige une nouvelle URL.
          const httpStatus = data.response?.code;

          if (httpStatus === 403) {
            refreshImmediately();
            return;
          }

          queueRetry();
        });

        hls.attachMedia(audio);
      } else if (audio.canPlayType('application/vnd.apple.mpegurl')) {
        // Lecture HLS native, notamment Safari.
        audio.src = token.url;
        await audio.play();

        if (aliveRef.current) {
          setStatus('live');
        }
      } else {
        setUnsupported(true);
        setStatus('error');
        setPlaying(false);
        playingRef.current = false;
        return;
      }

      scheduleRefresh(token);

    } catch {
      if (aliveRef.current && playingRef.current) {
        queueRetry();
      }
    } finally {
      busyRef.current = false;
    }
  }, [
    getToken,
    queueRetry,
    refreshImmediately,
    scheduleRefresh,
    signChildResource,
  ]);

  // Référence stable utilisée par les timers et les événements HLS.
  connectRef.current = connect;

  useEffect(() => {
    aliveRef.current = true;

    if (playing) {
      playingRef.current = true;
      void connectRef.current();
    } else {
      playingRef.current = false;
      destroy();
      setStatus('idle');
    }

    return () => {
      aliveRef.current = false;
      destroy();
    };
  }, [playing, destroy]);

  useEffect(() => {
    volumeRef.current = volume;

    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;

    if (!audio) {
      return;
    }

    const onEnded = () => queueRetry();

    const onError = () => {
      if (playingRef.current) {
        queueRetry();
      }
    };

    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [queueRetry]);

  const statusText =
    status === 'live' ? labels.live :
    status === 'loading' ? labels.loading :
    status === 'retry' ? labels.reconnecting :
    status === 'error' ? labels.unsupported :
    labels.stopped;

  return (
    <section className={`relative isolate mt-4 overflow-hidden rounded-2xl p-5 shadow-xl ${theme.radio}`}>
      <audio ref={audioRef} crossOrigin="anonymous" preload="none" />
      {effect !== 'none' && <div aria-hidden="true" className={`radio-effect radio-effect-${effect}`} />}
      <div className="relative z-10">

      <div className="flex items-center gap-4">
        <div className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-4xl ${theme.accent}`}>
          📻
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug">
            {labels.title}
          </h2>

          <p className={`mt-1 text-sm ${theme.muted}`}>
            {labels.subtitle}
          </p>

          <div className="mt-2 flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                status === 'live'
                  ? 'animate-pulse bg-red-500'
                  : 'bg-current/40'
              }`}
            />

            <span className="text-xs font-bold tracking-widest">
              {statusText}
            </span>

            {status === 'live' && (
              <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold">
                LIVE
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-6 flex items-center gap-4">
        <button
          onClick={() => { if (!playing) ensureAnalyser(); setPlaying((value) => !value); }}
          disabled={unsupported}
          className={`rounded-full px-6 py-3 font-semibold shadow transition hover:scale-105 disabled:opacity-50 ${theme.accent}`}
        >
          {playing ? `Ⅱ ${labels.pause}` : `▶ ${labels.play}`}
        </button>

        <div className="flex flex-1 items-center gap-3">
          <span aria-hidden>🔈</span>

          <label className={`flex-1 text-xs ${theme.muted}`}>
            {labels.volume}

            <input
              aria-label={labels.volume}
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              className="mt-2 w-full accent-current"
            />
          </label>

          <span aria-hidden>🔊</span>
        </div>
      </div>

      <div className="mt-5 flex h-10 items-end justify-center gap-1" role="img" aria-label={labels.visualizer}>
        {levels.map((level, index) => (
          <span
            key={index}
            className={`w-1 rounded-full transition-[height] duration-75 ${theme.accent}`}
            style={{ height: `${Math.max(2, Math.round(level * 40))}px` }}
          />
        ))}
      </div>

      <p className={`mt-2 text-center text-xs ${theme.muted} opacity-70`}>
        HLS · Token renouvelé automatiquement · Reconnexion 3 s
      </p>
      </div>
    </section>
  );
}
