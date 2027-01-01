import { useEffect, useMemo, useState } from 'react';
import { isRtl, t } from './i18n';
import type { Theme } from './settings';

const WARSH_DATA_URL = `${import.meta.env.BASE_URL}quran/warsh.json`;
type RangeKind = 'surah' | 'juz' | 'hizb' | 'quarter' | 'page';
interface WarshSurah { number: number; name_ar: string; name_en: string; has_basmalah: boolean; first_ayah: number; ayah_count: number; }
interface WarshMarkType { side: 'before' | 'after'; sign: string; }
interface WarshData {
  mushaf: { key: string };
  words: string[];
  surahs: WarshSurah[];
  surah_starts: number[];
  ayah_starts: number[];
  page_starts: number[];
  juz_starts: number[];
  hizb_starts: number[];
  thumn_starts: number[];
  marks: [number, number][];
  mark_types: WarshMarkType[];
}
interface WordMark { sign: string; side: 'before' | 'after'; }
interface VerseChunk { key: string; globalAyah: number | null; words: string[]; marks: WordMark[][]; basmalah: boolean; }
interface WarshBookmark { ayah: number; surah: number; verse: number; }

const loadWarshBookmarks = (): WarshBookmark[] => {
  try {
    const saved = JSON.parse(localStorage.getItem('quran.warsh.bookmarks') ?? 'null') as unknown;
    if (Array.isArray(saved)) return saved.filter((item): item is WarshBookmark => Boolean(item && Number.isInteger(item.ayah) && Number.isInteger(item.surah) && Number.isInteger(item.verse)));
    const old = JSON.parse(localStorage.getItem('quran.warsh.bookmark') ?? 'null') as WarshBookmark | null;
    if (old && Number.isInteger(old.ayah) && Number.isInteger(old.surah) && Number.isInteger(old.verse)) {
      localStorage.setItem('quran.warsh.bookmarks', JSON.stringify([old]));
      return [old];
    }
  } catch { /* Ignore malformed saved bookmarks. */ }
  return [];
};

const loadStoredNumber = (key: string, fallback: number, min: number, max: number) => {
  const value = Number(localStorage.getItem(key));
  return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
};

const rangeStarts = (data: WarshData, kind: RangeKind): number[] => {
  if (kind === 'surah') return data.surah_starts;
  if (kind === 'juz') return data.juz_starts;
  if (kind === 'hizb') return data.hizb_starts;
  if (kind === 'page') return data.page_starts;
  return data.thumn_starts.filter((_, index) => index % 2 === 0);
};

const upperBound = (values: number[], target: number) => {
  let low = 0; let high = values.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (values[middle] <= target) low = middle + 1; else high = middle;
  }
  return low;
};

const normalizeSearchText = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ـ/g, '')
  .trim()
  .toLocaleLowerCase();

function buildChunks(data: WarshData, start: number, end: number): VerseChunk[] {
  const chunks: VerseChunk[] = [];
  const starts = data.ayah_starts;
  const firstAyah = upperBound(starts, start) - 1;
  const addChunk = (key: string, globalAyah: number | null, wordStart: number, wordEnd: number, basmalah = false) => {
    const marksByWord = new Map<number, WordMark[]>();
    for (const [position, markIndex] of data.marks) {
      if (position < wordStart) continue;
      if (position >= wordEnd) break;
      const type = data.mark_types[markIndex];
      const list = marksByWord.get(position) ?? [];
      list.push({ sign: type.sign, side: type.side });
      marksByWord.set(position, list);
    }
    const words: string[] = [];
    const marks: WordMark[][] = [];
    for (let position = wordStart; position < wordEnd; position += 1) {
      words.push(data.words[position]);
      marks.push(marksByWord.get(position) ?? []);
    }
    if (words.length) chunks.push({ key, globalAyah, words, marks, basmalah });
  };

  // The source stores Al-Fatiha's opening basmalah as the four unnumbered words before ayah 1.
  if (start === 0 && starts.length && starts[0] > 0) addChunk('opening-basmalah', null, 0, Math.min(starts[0], end), true);

  for (let ayahIndex = Math.max(0, firstAyah); ayahIndex < starts.length; ayahIndex += 1) {
    const ayahStart = starts[ayahIndex];
    if (ayahStart >= end) break;
    const ayahEnd = starts[ayahIndex + 1] ?? data.words.length;
    const chunkStart = Math.max(start, ayahStart);
    const chunkEnd = Math.min(end, ayahEnd);
    if (chunkStart >= chunkEnd) continue;

    const surahIndex = Math.max(0, upperBound(data.surahs.map((surah) => surah.first_ayah), ayahIndex) - 1);
    const surah = data.surahs[surahIndex];
    const startsSurah = ayahIndex === surah.first_ayah && chunkStart === ayahStart && ayahStart === data.surah_starts[surah.number - 1];
    if (startsSurah && surah.has_basmalah && surah.number !== 1 && surah.number !== 9) {
      addChunk(`basmalah-${surah.number}`, null, 0, Math.min(data.ayah_starts[0], end), true);
    }
    addChunk(`ayah-${ayahIndex}`, ayahIndex, chunkStart, chunkEnd);
  }
  return chunks;
}

export default function WarshReader({ th }: { th: Theme }) {
  const [data, setData] = useState<WarshData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<RangeKind>(() => {
    const stored = localStorage.getItem('quran.warsh.kind');
    return stored === 'surah' || stored === 'juz' || stored === 'hizb' || stored === 'quarter' || stored === 'page' ? stored : 'page';
  });
  const [index, setIndex] = useState(() => loadStoredNumber('quran.warsh.index', 1, 1, 604));
  const [fontSize, setFontSize] = useState(() => loadStoredNumber('quran.warsh.fontSize', 34, 24, 56));
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [bookmarks, setBookmarks] = useState<WarshBookmark[]>(loadWarshBookmarks);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const rtl = isRtl();
  const darkTheme = th.page.includes('bg-slate-900') || th.page.includes('bg-[#2a1c13]');
  const field = `w-full min-w-0 rounded-lg border p-2 text-sm ${darkTheme ? 'border-white/20 bg-slate-900/60 text-inherit placeholder:text-white/50' : 'border-slate-300 bg-white text-slate-800'}`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(WARSH_DATA_URL, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json() as Promise<WarshData>; })
      .then((json) => {
        if (json.mushaf?.key !== 'warsh' || !Array.isArray(json.words) || !Array.isArray(json.thumn_starts)) throw new Error('Invalid Warsh dataset');
        setData(json);
      })
      .catch((cause: Error) => { if (cause.name !== 'AbortError') setError(cause.message); });
    return () => controller.abort();
  }, []);

  const starts = data ? rangeStarts(data, kind) : [];
  const safeIndex = Math.min(index, Math.max(1, starts.length));
  const start = starts[safeIndex - 1] ?? 0;
  const end = starts[safeIndex] ?? data?.words.length ?? 0;
  const chunks = useMemo(() => data ? buildChunks(data, start, end) : [], [data, start, end]);
  const searchResults = useMemo(() => {
    if (!data || !searchQuery.trim()) return [];
    const needle = normalizeSearchText(searchQuery).split(/\s+/).filter(Boolean);
    if (!needle.length) return [];
    const normalizedWords = data.words.map(normalizeSearchText);
    const matches: { ayah: number; surah: number; verse: number; word: number }[] = [];
    for (let word = 0; word <= normalizedWords.length - needle.length && matches.length < 20; word += 1) {
      if (needle.every((part, offset) => normalizedWords[word + offset].includes(part))) {
        const ayah = Math.max(0, upperBound(data.ayah_starts, word) - 1);
        const surahIndex = Math.max(0, upperBound(data.surahs.map((item) => item.first_ayah), ayah) - 1);
        const surah = data.surahs[surahIndex];
        matches.push({ ayah, surah: surah.number, verse: ayah - surah.first_ayah + 1, word });
      }
    }
    return matches;
  }, [data, searchQuery]);

  const setRangeKind = (value: RangeKind) => {
    setKind(value);
    setIndex(1);
    localStorage.setItem('quran.warsh.kind', value);
    localStorage.setItem('quran.warsh.index', '1');
  };
  const setRangeIndex = (value: number) => {
    setIndex(value);
    localStorage.setItem('quran.warsh.index', String(value));
  };
  const updateFontSize = (value: number) => {
    setFontSize(value);
    localStorage.setItem('quran.warsh.fontSize', String(value));
  };

  const goToWord = (word: number) => {
    const rangeIndex = upperBound(starts, word);
    if (rangeIndex > 0) setRangeIndex(rangeIndex);
  };
  const addBookmark = () => {
    if (!data) return;
    const currentAyah = Math.max(0, upperBound(data.ayah_starts, start) - 1);
    const surahIndex = Math.max(0, upperBound(data.surahs.map((item) => item.first_ayah), currentAyah) - 1);
    const surah = data.surahs[surahIndex];
    const next = { ayah: currentAyah, surah: surah.number, verse: currentAyah - surah.first_ayah + 1 };
    setBookmarks((current) => {
      const updated = current.some((item) => item.ayah === next.ayah) ? current : [...current, next];
      localStorage.setItem('quran.warsh.bookmarks', JSON.stringify(updated));
      return updated;
    });
  };
  const removeBookmark = (ayah: number) => {
    setBookmarks((current) => {
      const updated = current.filter((item) => item.ayah !== ayah);
      localStorage.setItem('quran.warsh.bookmarks', JSON.stringify(updated));
      return updated;
    });
  };
  const goToBookmark = (bookmark: WarshBookmark) => {
    if (!data) return;
    goToWord(data.ayah_starts[bookmark.ayah] ?? 0);
    setBookmarksOpen(false);
  };

  const selectedSurahIndex = data ? Math.max(0, upperBound(data.surah_starts, start) - 1) : 0;
  const selectedSurah = data?.surahs[selectedSurahIndex];
  const itemCount = starts.length;
  const itemLabel = kind === 'surah'
    ? (selectedSurah ? `${selectedSurah.number}. ${rtl ? selectedSurah.name_ar : selectedSurah.name_en}` : '')
    : kind === 'quarter'
      ? `${t('q.warshQuarter')} ${index} · ${t('q.warshJuz')} ${Math.floor((index - 1) / 8) + 1}`
      : `${t(kind === 'juz' ? 'q.warshJuz' : kind === 'hizb' ? 'q.warshHizb' : 'q.warshPage')} ${index}`;

  return (
    <section className={`space-y-3 rounded-2xl p-3 shadow-sm sm:p-4 ${th.card}`}>
      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <label className="min-w-0 space-y-1 text-sm font-medium">
          <span>{t('q.warshBrowseBy')}</span>
          <select className={field} value={kind} onChange={(event) => setRangeKind(event.target.value as RangeKind)}>
            <option value="surah">{t('q.warshSurah')}</option>
            <option value="juz">{t('q.warshJuz')}</option>
            <option value="hizb">{t('q.warshHizb')}</option>
            <option value="quarter">{t('q.warshQuarter')}</option>
            <option value="page">{t('q.warshPage')}</option>
          </select>
        </label>
        <label className="min-w-0 space-y-1 text-sm font-medium">
          <span>{t('q.warshChooseItem')}</span>
          <select className={field} value={safeIndex} onChange={(event) => setRangeIndex(Number(event.target.value))} disabled={!data}>
            {Array.from({ length: itemCount }, (_, optionIndex) => {
              const number = optionIndex + 1;
              const optionStart = starts[optionIndex] ?? 0;
              const surahIndex = data ? Math.max(0, upperBound(data.surah_starts, optionStart) - 1) : 0;
              const surah = data?.surahs[surahIndex];
              const label = kind === 'surah'
                ? `${surah?.number ?? number}. ${rtl ? surah?.name_ar ?? '' : surah?.name_en ?? ''}`
                : kind === 'quarter'
                  ? `${t('q.warshJuz')} ${Math.floor(optionIndex / 8) + 1} · ${t('q.warshQuarter')} ${(optionIndex % 8) + 1} (${number})`
                  : `${t(kind === 'juz' ? 'q.warshJuz' : kind === 'hizb' ? 'q.warshHizb' : 'q.warshPage')} ${number}${surah ? ` · ${rtl ? surah.name_ar : surah.name_en}` : ''}`;
              return <option key={number} value={number}>{label}</option>;
            })}
          </select>
        </label>
      </div>

      <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-medium">{t('q.warshFontSize')}</span>
        <input type="range" min={24} max={56} value={fontSize} onChange={(event) => updateFontSize(Number(event.target.value))} aria-label={t('q.warshFontSize')} />
        <span className="tabular-nums">{fontSize}px</span>
      </label>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setSearchOpen((open) => !open)} aria-expanded={searchOpen} className={`rounded-lg px-3 py-2 text-sm ${th.accent}`}>{t('q.warshSearch')}</button>
        <button type="button" onClick={() => setBookmarksOpen((open) => !open)} aria-expanded={bookmarksOpen} className={`rounded-lg px-3 py-2 text-sm ${th.accent}`}>{t('q.warshBookmarks', { count: bookmarks.length })}</button>
      </div>
      {bookmarksOpen && <div className={`space-y-2 rounded-xl border p-3 ${darkTheme ? 'border-white/15 bg-black/10' : 'border-black/10 bg-black/[0.02]'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t('q.warshBookmarks', { count: bookmarks.length })}</h3>
          <button type="button" onClick={addBookmark} disabled={!data} className={`rounded-lg px-3 py-2 text-sm ${th.accent} disabled:opacity-50`}>{t('q.warshAddBookmark')}</button>
        </div>
        {bookmarks.length === 0 ? <p className="py-2 text-sm opacity-70">{t('q.warshNoBookmarks')}</p> : <ul className="max-h-64 space-y-1 overflow-y-auto">
          {bookmarks.map((bookmark) => {
            const surah = data?.surahs[bookmark.surah - 1];
            return <li key={bookmark.ayah} className={`flex items-center gap-2 rounded-lg px-2 py-1 ${darkTheme ? 'hover:bg-white/10' : 'hover:bg-black/5'}`}>
              <button type="button" onClick={() => goToBookmark(bookmark)} disabled={!data} className="min-w-0 flex-1 px-1 py-2 text-start text-sm disabled:opacity-50">
                {t('q.warshResultLocation', { surah: rtl ? surah?.name_ar ?? '' : surah?.name_en ?? '', verse: bookmark.verse })}
              </button>
              <button type="button" onClick={() => removeBookmark(bookmark.ayah)} className={`rounded-md px-2 py-1 text-sm ${darkTheme ? 'text-rose-200 hover:bg-rose-400/15' : 'text-rose-700 hover:bg-rose-100'}`} aria-label={t('q.warshRemoveBookmark', { surah: rtl ? surah?.name_ar ?? '' : surah?.name_en ?? '', verse: bookmark.verse })}>{t('q.warshRemove')}</button>
            </li>;
          })}
        </ul>}
      </div>}
      {searchOpen && <div className={`space-y-2 rounded-xl border p-3 ${darkTheme ? 'border-white/15 bg-black/10' : 'border-black/10 bg-black/[0.02]'}`}>
        <label className="block space-y-1 text-sm font-medium">
          <span>{t('q.warshSearchLabel')}</span>
          <input className={field} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder={t('q.warshSearchPlaceholder')} />
        </label>
        {searchQuery.trim() && <div className="max-h-64 space-y-1 overflow-y-auto" aria-live="polite">
          {searchResults.length === 0 ? <p className="py-2 text-sm opacity-70">{t('q.warshNoResults')}</p> : searchResults.map((result) => {
            const surah = data?.surahs[result.surah - 1];
            return <button type="button" key={`${result.ayah}-${result.word}`} onClick={() => { goToWord(result.word); setSearchOpen(false); }} className={`block w-full rounded-lg px-3 py-2 text-start text-sm ${darkTheme ? 'hover:bg-white/10' : 'hover:bg-black/5'}`}>
              {t('q.warshResultLocation', { surah: rtl ? surah?.name_ar ?? '' : surah?.name_en ?? '', verse: result.verse })}
              <span className="ms-2 opacity-70" dir="rtl">{data?.words.slice(result.word, result.word + normalizeSearchText(searchQuery).split(/\s+/).filter(Boolean).length).join(' ')}</span>
            </button>;
          })}
        </div>}
      </div>}

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{t('q.warshLoadError', { error })}</p>}
      {!data && !error && <p className="animate-pulse py-8 text-center text-sm opacity-70">{t('q.warshLoading')}</p>}
      {data && (
        <article className={`rounded-xl border px-3 py-4 shadow-inner sm:px-5 ${darkTheme ? (th.page.includes('bg-[#2a1c13]') ? 'border-[#72552d] bg-[#2a1c13] text-[#fff8e9]' : 'border-slate-600 bg-slate-900 text-slate-100') : 'border-black/10 bg-white text-slate-900'}`}>
          <header className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3 text-sm">
            <h2 className="font-semibold">{itemLabel}</h2>
            <span className="opacity-60">{t('q.warshItemPosition', { index: safeIndex, total: itemCount })}</span>
          </header>
          <div dir="rtl" lang="ar" className="warsh-text text-right leading-[2.25]" style={{ fontSize: `${fontSize}px` }}>
            {chunks.map((chunk) => {
              if (chunk.basmalah) {
                return <span key={chunk.key} className="me-1 inline">{chunk.words.map((word, wordIndex) => <span key={`${chunk.key}-${wordIndex}`}>{chunk.marks[wordIndex]?.filter((mark) => mark.side === 'before').map((mark, markIndex) => <span key={`b-${markIndex}`}>{mark.sign} </span>)}{word}{chunk.marks[wordIndex]?.filter((mark) => mark.side === 'after').map((mark, markIndex) => <span key={`a-${markIndex}`}>{mark.sign}</span>)}{' '}</span>)}</span>;
              }
              const surah = data.surahs[Math.max(0, upperBound(data.surahs.map((item) => item.first_ayah), chunk.globalAyah ?? 0) - 1)];
              const ayahNumber = chunk.globalAyah === null || !surah ? null : chunk.globalAyah - surah.first_ayah + 1;
              return (
                <span key={chunk.key} className="inline">
                  {chunk.words.map((word, wordIndex) => (
                    <span key={`${chunk.key}-${wordIndex}`}>
                      {chunk.marks[wordIndex]?.filter((mark) => mark.side === 'before').map((mark, markIndex) => <span key={`b-${markIndex}`}>{mark.sign} </span>)}
                      {word}
                      {chunk.marks[wordIndex]?.filter((mark) => mark.side === 'after').map((mark, markIndex) => <span key={`a-${markIndex}`}>{mark.sign}</span>)}{' '}
                    </span>
                  ))}
                  {ayahNumber !== null && <span className={`mx-1 inline-flex min-w-[1.8em] items-center justify-center rounded-full border px-1 text-[0.55em] leading-[1.8] ${darkTheme ? 'border-amber-300/70 text-amber-200' : 'border-amber-500/70 text-amber-800'}`}>{ayahNumber}</span>}
                  {' '}
                </span>
              );
            })}
          </div>
        </article>
      )}

      <p className="text-center text-xs opacity-60">{t('q.warshCredit')}</p>
    </section>
  );
}
