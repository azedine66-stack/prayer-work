import { useEffect, useRef, useState } from 'react';
import { fetchAudio, fetchReciters, fetchSurah, fetchSurahs, searchQuran } from './api';
import { getLang, isRtl, t } from './i18n';
import type { Theme } from './settings';
import type { Ayah, SearchResponse, SurahAudio, SurahContent, SurahInfo } from './types';
import WarshReader from './WarshReader';

const AR_FONT = "'Amiri','Scheherazade New','Traditional Arabic',serif";
const TRANSLATIONS = [
  { id: 'fr.hamidullah', label: 'Français (Hamidullah)' },
  { id: 'en.sahih', label: 'English (Sahih International)' },
];

interface ReciterOption { id: string; nameEn: string; nameAr: string; type: string; }
const RECITERS: ReciterOption[] = [   // liste de secours, remplacée par celle de l'API
  { id: 'ar.alafasy', nameEn: 'Mishary Alafasy', nameAr: 'مشاري العفاسي', type: 'versebyverse' },
  { id: 'ar.husary', nameEn: 'Mahmoud Al-Husary', nameAr: 'محمود خليل الحصري', type: 'versebyverse' },
  { id: 'ar.abdulsamad', nameEn: 'Abdul Basit Abdul Samad', nameAr: 'عبد الباسط عبد الصمد', type: 'versebyverse' },
  { id: 'ar.mahermuaiqly', nameEn: 'Maher Al Muaiqly', nameAr: 'ماهر المعيقلي', type: 'versebyverse' },
];

interface Prefs { surah: number; font: number; showTr: boolean; tr: string; reciter: string; }
interface Bookmark { surah: number; ayah: number; name: string; nameAr?: string; snippet: string; ts: number; }
type Mode = 'read' | 'search' | 'bookmarks';
type Target = { surah: number; ayah: number } | null;

const DEFAULT_PREFS: Prefs = { surah: 1, font: 30, showTr: true, tr: TRANSLATIONS[0].id, reciter: RECITERS[0].id };
const loadPrefs = (): Prefs => {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem('quran') ?? '{}') }; } catch { return DEFAULT_PREFS; }
};
const loadBookmarks = (): Bookmark[] => {
  try { return JSON.parse(localStorage.getItem('quran.bookmarks') ?? '[]'); } catch { return []; }
};

// Nom de sourate selon la langue de l'interface (arabe : nom arabe ; sinon nom latin)
const surahName = (nameEn: string, nameAr: string) => (getLang() === 'ar' && nameAr ? nameAr : nameEn);

// Libellé d'un récitateur : arabe seul en interface arabe, « Nom — الاسم » sinon
const reciterLabel = (r: ReciterOption) => {
  const base = getLang() === 'ar' ? (r.nameAr || r.nameEn) : (r.nameAr ? `${r.nameEn} — ${r.nameAr}` : r.nameEn);
  const v = /-(\d+)$/.exec(r.id)?.[1];            // ar.alafasy-2 -> « version 2 »
  return v ? `${base} (${t('q.version', { n: v })})` : base;
};

export default function QuranReader({ th, active = true, reciter, translation, autoPlay = false, repeat = false, onPreferencesChange }: { th: Theme; active?: boolean; reciter: string; translation: string; autoPlay?: boolean; repeat?: boolean; onPreferencesChange?: (p: { reciter?: string; translation?: string }) => void }) {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [mode, setMode] = useState<Mode>('read');
  const [warshBook, setWarshBook] = useState(() => localStorage.getItem('quran.bookMode') === 'warsh');
  const [surahs, setSurahs] = useState<SurahInfo[]>([]);
  const [content, setContent] = useState<SurahContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [reciters, setReciters] = useState<ReciterOption[]>(RECITERS);
  const [audio, setAudio] = useState<SurahAudio | null>(null);
  const [playing, setPlaying] = useState<number | null>(null); // index du verset en lecture
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioMsg, setAudioMsg] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(loadBookmarks);
  const [target, setTarget] = useState<Target>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const targetRef = useRef<Target>(null);
  targetRef.current = target;
  const verseUrls = audio?.mode === 'verse' ? audio.ayahUrls : [];   // un fichier par verset
  const surahUrl = audio?.mode === 'surah' ? audio.surahUrl : null;    // un seul fichier pour la sourate
  const rtl = isRtl();

  const selectBookMode = (warsh: boolean) => {
    setWarshBook(warsh);
    localStorage.setItem('quran.bookMode', warsh ? 'warsh' : 'standard');
    if (warsh) {
      audioRef.current?.pause();
      setPlaying(null);
    }
  };

  const upd = (p: Partial<Prefs>) => setPrefs((old) => {
    const n = { ...old, ...p };
    localStorage.setItem('quran', JSON.stringify(n));
    if (p.reciter) onPreferencesChange?.({ reciter: p.reciter });
    if (p.tr) onPreferencesChange?.({ translation: p.tr });
    return n;
  });

  // Sync the settings panel with the reader's own controls and persisted Quran preferences.
  useEffect(() => {
    const next: Partial<Prefs> = {};
    if (reciter && reciter !== prefs.reciter) next.reciter = reciter;
    if (translation && translation !== prefs.tr) next.tr = translation;
    if (Object.keys(next).length) upd(next);
    // upd is intentionally omitted: only external preference changes trigger this sync.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reciter, translation]);

  useEffect(() => { fetchSurahs().then(setSurahs).catch(() => {}); }, [retry]);

  // Liste des récitateurs fournie par l'API ; si le récitateur mémorisé n'existe plus, on revient à un choix valide
  useEffect(() => {
    fetchReciters().then((list) => {
      const opts: ReciterOption[] = list.map((r) => ({ id: r.id, nameEn: r.nameEn, nameAr: r.nameAr, type: r.type }));
      if (opts.length === 0) return;
      setReciters(opts);
      setPrefs((old) => {
        if (opts.some((o) => o.id === old.reciter)) return old;
        const n = { ...old, reciter: (opts.find((o) => o.id === 'ar.alafasy') ?? opts[0]).id };
        localStorage.setItem('quran', JSON.stringify(n));
        return n;
      });
    }).catch(() => {});
  }, []);

  // Texte de la sourate
  useEffect(() => {
    const c = new AbortController();
    setLoading(true); setError(null);
    fetchSurah(prefs.surah, prefs.tr, c.signal)
      .then((d) => { setContent(d); if (!targetRef.current) window.scrollTo({ top: 0 }); })
      .catch((e: Error) => e.name !== 'AbortError' && setError(e.message))
      .finally(() => setLoading(false));
    return () => c.abort();
  }, [prefs.surah, prefs.tr, retry]);

  // Audio de la sourate (échec silencieux : le texte reste lisible)
  useEffect(() => {
    const c = new AbortController();
    audioRef.current?.pause();
    setPlaying(null); setAudio(null); setAudioMsg(null);
    fetchAudio(prefs.surah, prefs.reciter, c.signal).then(setAudio)
      .catch((e: Error) => e.name !== 'AbortError' && setAudioMsg(t('q.audioUnavailable', { msg: e.message })));
    return () => c.abort();
  }, [prefs.surah, prefs.reciter]);

  useEffect(() => {
    if (active && autoPlay && audio?.mode === 'verse' && content) setPlaying(0);
  }, [active, autoPlay, audio, content?.number]);

  // Lecture du verset courant
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (playing === null) { a.pause(); return; }
    const url = verseUrls[playing];
    if (!url) { setPlaying(null); return; }
    setAudioMsg(null);
    a.src = url;
    a.play().catch(() => { setAudioMsg(t('q.audioBlocked')); setPlaying(null); });
    document.getElementById(`v-${prefs.surah}-${playing + 1}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // Aller à un verset demandé (recherche / signets)
  useEffect(() => {
    if (!content || !target || target.surah !== content.number) return;
    requestAnimationFrame(() =>
      document.getElementById(`v-${target.surah}-${target.ayah}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    setFlash(target.ayah);
    setTimeout(() => setFlash(null), 2500);
    setTarget(null);
  }, [content, target]);

  const go = (n: number) => { if (n >= 1 && n <= 114) { setTarget(null); upd({ surah: n }); } };
  const openVerse = (surah: number, ayah: number) => { setTarget({ surah, ayah }); upd({ surah }); setMode('read'); };

  const togglePause = () => { const a = audioRef.current; if (a) { if (a.paused) a.play(); else a.pause(); } };
  const playVerse = (i: number) => (playing === i ? togglePause() : setPlaying(i));

  const isBookmarked = (n: number) => !!content && bookmarks.some((b) => b.surah === content.number && b.ayah === n);
  const saveBookmarks = (next: Bookmark[]) => { setBookmarks(next); localStorage.setItem('quran.bookmarks', JSON.stringify(next)); };
  const toggleBookmark = (a: Ayah) => {
    if (!content) return;
    saveBookmarks(isBookmarked(a.number)
      ? bookmarks.filter((b) => !(b.surah === content.number && b.ayah === a.number))
      : [{ surah: content.number, ayah: a.number, name: content.nameEn, nameAr: content.nameAr, snippet: (a.translation || a.ar).slice(0, 90), ts: Date.now() }, ...bookmarks]);
  };

  const field = 'rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-800';
  const highlighted = (i: number, n: number) => (playing === i || flash === n) ? `rounded-xl ring-2 ${th.ring}` : '';
  const trDir = prefs.tr.startsWith('ar.') ? 'rtl' : 'ltr';

  return (
    <section className="mt-4 space-y-4">
      <audio
        ref={audioRef}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setPlaying((p) => p !== null && content ? (p + 1 < content.ayahs.length ? p + 1 : repeat ? 0 : null) : null)}
        onError={() => { setAudioMsg(t('q.verseAudioFail')); setPlaying(null); }}
      />

      <div className="grid grid-cols-1 gap-2 text-sm font-medium sm:grid-cols-2">
        <button type="button" aria-pressed={!warshBook} onClick={() => selectBookMode(false)} className={`rounded-xl px-3 py-2 shadow-sm ${!warshBook ? th.accent : th.card}`}>{t('q.modeStandard')}</button>
        <button type="button" aria-pressed={warshBook} onClick={() => selectBookMode(true)} className={`rounded-xl px-3 py-2 shadow-sm ${warshBook ? th.accent : th.card}`}>{t('q.modeWarsh')}</button>
      </div>

      {warshBook ? (
        <WarshReader th={th} />
      ) : <>
      <div className="grid grid-cols-3 gap-2 text-sm font-medium">
        {([['read', t('q.read')], ['search', t('q.search')], ['bookmarks', t('q.bookmarks', { n: bookmarks.length })]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setMode(k)} className={`rounded-xl py-2 shadow-sm ${mode === k ? th.accent : th.card}`}>{l}</button>
        ))}
      </div>

      {mode === 'read' && (
        <>
          <div className={`space-y-3 rounded-2xl p-3 shadow-sm ${th.card}`}>
            <div className="flex items-center gap-2">
              <button onClick={() => go(prefs.surah - 1)} disabled={prefs.surah <= 1} className={`rounded-lg px-3 py-2 ${th.accent} disabled:opacity-40`} aria-label={t('q.prevSurah')}>{rtl ? '›' : '‹'}</button>
              <select className={`${field} min-w-0 flex-1`} value={prefs.surah} onChange={(e) => go(Number(e.target.value))}>
                {surahs.length === 0 && <option value={prefs.surah}>{t('q.surahN', { n: prefs.surah })}</option>}
                {surahs.map((s) => <option key={s.number} value={s.number}>{s.number}. {rtl ? s.nameAr : `${s.nameEn} — ${s.nameAr}`}</option>)}
              </select>
              <button onClick={() => go(prefs.surah + 1)} disabled={prefs.surah >= 114} className={`rounded-lg px-3 py-2 ${th.accent} disabled:opacity-40`} aria-label={t('q.nextSurah')}>{rtl ? '‹' : '›'}</button>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={prefs.showTr} onChange={(e) => upd({ showTr: e.target.checked })} /> {t('q.translation')}</label>
              <select className={`${field} min-w-0 max-w-full`} value={prefs.tr} onChange={(e) => upd({ tr: e.target.value })} disabled={!prefs.showTr}>
                {TRANSLATIONS.map((tr) => <option key={tr.id} value={tr.id}>{tr.label}</option>)}
              </select>
              <label className="flex items-center gap-2">{t('q.size')}
                <input type="range" min={22} max={52} value={prefs.font} onChange={(e) => upd({ font: Number(e.target.value) })} />
              </label>
            </div>
            <div className="grid min-w-0 grid-cols-1 items-center gap-2 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
              <select className={`${field} min-w-0 w-full max-w-full truncate`} value={prefs.reciter} onChange={(e) => upd({ reciter: e.target.value })} aria-label={t('q.reciter')}>
                <optgroup label={t('q.grpVerse')}>
                  {reciters.filter((r) => r.type !== 'surahbysurah').map((r) => <option key={r.id} value={r.id}>🎧 {reciterLabel(r)}</option>)}
                </optgroup>
                {reciters.some((r) => r.type === 'surahbysurah') && (
                  <optgroup label={t('q.grpSurah')}>
                    {reciters.filter((r) => r.type === 'surahbysurah').map((r) => <option key={r.id} value={r.id}>🎧 {reciterLabel(r)}</option>)}
                  </optgroup>
                )}
              </select>
              {!surahUrl && (
                <button onClick={() => setPlaying(0)} disabled={verseUrls.length === 0} className={`rounded-lg px-3 py-2 ${th.accent} disabled:opacity-40`}>{t('q.playSurah')}</button>
              )}
              {audioMsg && <span className="text-red-600 sm:col-span-2">{audioMsg}</span>}
            </div>
            {surahUrl && (
              <div className="space-y-1">
                <audio key={surahUrl} controls preload="none" src={surahUrl} autoPlay={active && autoPlay} loop={repeat} className="w-full" />
                <p className="text-xs opacity-60">{t('q.surahOnlyNote')}</p>
              </div>
            )}
          </div>

          {loading && <div className={`animate-pulse rounded-2xl p-8 text-center ${th.card}`}>{t('q.loading')}</div>}
          {error && !loading && (
            <div className="rounded-2xl bg-red-50 p-4 text-red-800">
              <p>{error}</p>
              <button onClick={() => setRetry((r) => r + 1)} className="mt-2 rounded-lg bg-red-600 px-3 py-1 text-white">{t('common.retry')}</button>
            </div>
          )}

          {content && !loading && !error && (
            <article className={`rounded-2xl p-4 shadow-sm sm:p-6 ${th.card}`}>
              <header className="mb-4 text-center">
                <h2 dir="rtl" lang="ar" className="text-3xl" style={{ fontFamily: AR_FONT }}>{content.nameAr}</h2>
                <p className={`text-sm font-medium ${th.muted}`}>
                  {[
                    ...(rtl ? [] : [content.nameEn, content.meaning]),
                    content.revelation === 'Meccan' ? t('q.meccan') : t('q.medinan'),
                    t('q.versesCount', { n: content.ayahs.length }),
                  ].join(' · ')}
                </p>
                {content.bismillah && (
                  <p dir="rtl" lang="ar" className="mt-4 text-3xl" style={{ fontFamily: AR_FONT }}>بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</p>
                )}
              </header>
              <ol className="divide-y divide-black/10">
                {content.ayahs.map((a, i) => (
                  <li key={a.number} id={`v-${content.number}-${a.number}`} className={`px-2 py-4 transition ${highlighted(i, a.number)}`}>
                    <div className="mb-1 flex items-center gap-2 text-lg">
                      <button onClick={() => playVerse(i)} disabled={verseUrls.length === 0} aria-label={t('q.playVerse')} className="disabled:opacity-30">
                        {playing === i && isPlaying ? '⏸' : '▶️'}
                      </button>
                      <button onClick={() => toggleBookmark(a)} aria-label={t('q.bookmarkAria')}>{isBookmarked(a.number) ? '★' : '☆'}</button>
                      <span dir="ltr" className={`text-xs ${th.muted}`}>{content.number}:{a.number}</span>
                    </div>
                    <p dir="rtl" lang="ar" className="leading-[2.2]" style={{ fontSize: prefs.font, fontFamily: AR_FONT }}>
                      {a.ar} <span className={`mx-1 inline-block rounded-full px-2 text-sm ${th.accent}`} style={{ fontFamily: 'inherit' }}>{a.number}</span>
                    </p>
                    {prefs.showTr && <p dir={trDir} className="mt-2 text-start text-sm leading-relaxed opacity-80 sm:text-base">{a.number}. {a.translation}</p>}
                  </li>
                ))}
              </ol>
            </article>
          )}
        </>
      )}

      {mode === 'search' && <SearchView th={th} tr={prefs.tr} onOpen={openVerse} />}
      {mode === 'bookmarks' && (
        <BookmarksView th={th} items={bookmarks} onOpen={openVerse}
          onRemove={(b) => saveBookmarks(bookmarks.filter((x) => !(x.surah === b.surah && x.ayah === b.ayah)))} />
      )}

      {playing !== null && content && (
        <div dir="ltr" className={`fixed inset-x-0 bottom-0 z-10 flex items-center justify-center gap-4 p-3 text-lg shadow-lg ${th.accent}`}>
          <button onClick={() => setPlaying(Math.max(0, playing - 1))} aria-label={t('q.prevVerse')}>⏮</button>
          <button onClick={togglePause} aria-label={t('q.playPause')}>{isPlaying ? '⏸' : '▶'}</button>
          <button onClick={() => setPlaying(playing + 1 < content.ayahs.length ? playing + 1 : null)} aria-label={t('q.nextVerse')}>⏭</button>
          <span dir={rtl ? 'rtl' : 'ltr'} className="text-sm">
            {t('q.verseOf', { name: surahName(content.nameEn, content.nameAr), i: playing + 1, n: content.ayahs.length })}
          </span>
          <button onClick={() => setPlaying(null)} aria-label={t('q.stop')}>■</button>
        </div>
      )}
      </>}

      <p className="text-center text-xs opacity-60">{t('q.credit')}</p>
    </section>
  );
}

function SearchView({ th, tr, onOpen }: { th: Theme; tr: string; onOpen: (surah: number, ayah: number) => void }) {
  const [q, setQ] = useState('');
  const [scope, setScope] = useState('all');
  const [res, setRes] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = 'rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-800';

  const run = async () => {
    if (q.trim().length < 2) { setError(t('q.minChars')); return; }
    setLoading(true); setError(null);
    try { setRes(await searchQuran(q.trim(), tr, scope)); }
    catch (e) { setError((e as Error).message); setRes(null); }
    finally { setLoading(false); }
  };

  return (
    <div className="space-y-3">
      <div className={`space-y-3 rounded-2xl p-3 shadow-sm ${th.card}`}>
        <div className="flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()}
                 placeholder={t('q.searchPlaceholder')} className={`${field} min-w-0 flex-1`} />
          <button onClick={run} disabled={loading} className={`rounded-lg px-4 py-2 ${th.accent} disabled:opacity-50`}>{t('q.searchBtn')}</button>
        </div>
        <select className={field} value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">{t('q.scopeAll')}</option>
          <option value="ar">{t('q.scopeAr')}</option>
          <option value="tr">{t('q.scopeTr')}</option>
        </select>
        <p className="text-xs opacity-60">{t('q.searchHint')}</p>
      </div>

      {loading && <div className={`animate-pulse rounded-2xl p-6 text-center ${th.card}`}>{t('q.searching')}</div>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
      {res && !loading && (
        <>
          <p className="text-sm">
            {res.total === 0 ? t('q.noResult') : t('q.results', { n: res.total }) + (res.total > res.hits.length ? t('q.firstShown', { n: res.hits.length }) : '')}
          </p>
          <ul className="space-y-2">
            {res.hits.map((h) => (
              <li key={`${h.surah}:${h.ayah}`}>
                <button onClick={() => onOpen(h.surah, h.ayah)} className={`w-full rounded-2xl p-3 text-start shadow-sm ${th.card}`}>
                  <p className={`text-xs font-medium ${th.muted}`}>{surahName(h.surahNameEn, h.surahNameAr)} {h.surah}:{h.ayah}</p>
                  <p dir="rtl" lang="ar" className="mt-1 text-xl leading-loose" style={{ fontFamily: AR_FONT }}>{h.ar}</p>
                  <p dir="auto" className="mt-1 text-start text-sm opacity-80">{h.translation}</p>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function BookmarksView({ th, items, onOpen, onRemove }: {
  th: Theme; items: Bookmark[]; onOpen: (surah: number, ayah: number) => void; onRemove: (b: Bookmark) => void;
}) {
  if (items.length === 0) {
    return <p className={`rounded-2xl p-6 text-center text-sm ${th.card}`}>{t('q.noBookmarks')}</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map((b) => (
        <li key={`${b.surah}:${b.ayah}`} className={`flex items-start gap-2 rounded-2xl p-3 shadow-sm ${th.card}`}>
          <button onClick={() => onOpen(b.surah, b.ayah)} className="min-w-0 flex-1 text-start">
            <p className={`text-sm font-medium ${th.muted}`}>{surahName(b.name, b.nameAr ?? '')} {b.surah}:{b.ayah}</p>
            <p dir="auto" className="truncate text-sm opacity-80">{b.snippet}</p>
          </button>
          <button onClick={() => onRemove(b)} aria-label={t('q.removeBookmark')} className="px-2 text-lg">✕</button>
        </li>
      ))}
    </ul>
  );
}
