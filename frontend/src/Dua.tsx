import { useCallback, useEffect, useState } from 'react';
import { fetchDuaDaily, fetchDuaRandom } from './api';
import { t } from './i18n';
import type { Settings, Theme } from './settings';
import type { Dua } from './types';
import type { ReactNode } from 'react';

const AR_FONT = "'Amiri','Scheherazade New','Traditional Arabic',serif";

function styledInvocationText(text: string, rules: Settings['invocationRules']): ReactNode[] {
  const markerPattern = /\{[^{}]*\}|\[[^\[\]]*\]|"[^"]*"|«[^»]*»/g;
  const parts: ReactNode[] = [];
  let cursor = 0;
  let index = 0;
  for (const match of text.matchAll(markerPattern)) {
    const value = match[0];
    const start = match.index ?? 0;
    if (start > cursor) parts.push(text.slice(cursor, start));
    const key: keyof Settings['invocationRules'] = value.startsWith('{') ? '{}' : value.startsWith('[') ? '[]' : value.startsWith('«') ? 'french' : 'quotes';
    const style = rules[key] ?? { size: 100, color: '#334155', font: 'serif' };
    parts.push(<span key={`marker-${index++}`} style={{ fontSize: `${style.size}%`, color: style.color, fontFamily: style.font }}>{value}</span>);
    cursor = start + value.length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

export function InvocationScroll({ enabled, direction, speed, children }: { enabled: boolean; direction: 'horizontal' | 'vertical'; speed: number; children: ReactNode }) {
  if (!enabled) return <>{children}</>;
  const duration = `${Math.max(6, Math.min(300, 300 / Math.max(1, speed)))}s`;
  if (direction === 'horizontal') {
    return <div className="overflow-hidden whitespace-nowrap" aria-label="Défilement horizontal"><div className="flex w-max min-w-full animate-invocation-x" style={{ animationDuration: duration }}><div className="w-max min-w-full [&_*]:whitespace-nowrap">{children}</div><div aria-hidden="true" className="w-max min-w-full [&_*]:whitespace-nowrap">{children}</div></div></div>;
  }
  return <div className="h-40 overflow-hidden" aria-label="Défilement vertical"><div className="flex animate-invocation-y flex-col" style={{ animationDuration: duration }}><div className="shrink-0">{children}</div><div aria-hidden="true" className="shrink-0">{children}</div></div></div>;
}

// Invocation du jour (tirage aléatoire parmi 3 sources d'Assabile, stable pour la journée) + bouton « une autre »
export default function DuaCard({ th, day, lang, sources = [], localPriority = false, invocationRules, scrollEnabled = false, scrollDirection = 'vertical', scrollSpeed = 30, changeEnabled = false, changeInterval = 1, changeUnit = 'minutes' }: { th: Theme; day: string; lang: string; sources?: Settings['invocationSources']; localPriority?: boolean; invocationRules: Settings['invocationRules']; scrollEnabled?: boolean; scrollDirection?: 'horizontal' | 'vertical'; scrollSpeed?: number; changeEnabled?: boolean; changeInterval?: number; changeUnit?: 'seconds' | 'minutes' }) {
  const localInvocations = sources.flatMap((source) => {
    if (source.kind !== 'local' || !source.content?.trim()) return [];
    const isPlainText = /\.(txt|md)$/i.test(source.name);
    const texts = isPlainText ? source.content.split(/\r?\n\s*\r?\n/g).map((text) => text.trim()).filter(Boolean) : [source.content.trim()];
    return texts.map((text, index) => ({ id: `${source.id}:${index}`, name: source.name, text }));
  });
  const localSourceIds = localInvocations.map((invocation) => invocation.id).join(',');
  const localInvocationCount = localInvocations.length;
  const [dua, setDua] = useState<Dua | null>(null);
  const [isDaily, setIsDaily] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localIndex, setLocalIndex] = useState(0);

  const load = useCallback(async (random: boolean) => {
    setLoading(true); setError(null);
    try {
      setDua(await (random ? fetchDuaRandom(lang) : fetchDuaDaily(lang)));
      setIsDaily(!random);
    } catch (e) { setError((e as Error).message || t('err.network')); }
    finally { setLoading(false); }
  }, [lang]);

  useEffect(() => { if (!localPriority || localInvocationCount === 0) load(false); }, [day, load, localPriority, localSourceIds]);
  useEffect(() => {
    if (scrollEnabled || !changeEnabled) return;
    const intervalMs = Math.max(1, changeInterval) * (changeUnit === 'minutes' ? 60_000 : 1_000);
    const timer = window.setInterval(() => {
      if (localPriority && localInvocationCount > 1) setLocalIndex((index) => (index + 1) % localInvocationCount);
      else if (!localPriority || localInvocationCount === 0) void load(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [scrollEnabled, changeEnabled, changeInterval, changeUnit, localPriority, localSourceIds, localInvocationCount, load]);

  if (localPriority && localInvocationCount > 0) {
    const invocation = localInvocations[localIndex % localInvocationCount];
    return (
      <section className={`rounded-2xl p-4 shadow-sm ${th.card}`}>
        <h2 className="text-sm font-semibold">🤲 {lang === 'ar' ? 'الأدعية المحلية' : lang === 'en' ? 'Local invocations' : 'Invocations locales'}</h2>
        <article key={invocation.id} className={`mt-3 rounded-xl p-3 ${th.today}`}>
          <h3 className="text-sm font-medium">{invocation.name}</h3>
          <InvocationScroll enabled={scrollEnabled} direction={scrollDirection} speed={scrollSpeed}><pre dir="auto" className={`mt-2 ${scrollDirection === 'horizontal' ? 'whitespace-pre' : 'whitespace-pre-wrap break-words'} text-base leading-relaxed`}>{styledInvocationText(invocation.text, invocationRules)}</pre></InvocationScroll>
        </article>
      </section>
    );
  }

  return (
    <section className={`rounded-2xl p-4 shadow-sm ${th.card}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">🤲 {isDaily ? t('dua.title') : t('dua.titleRandom')}</h2>
        {dua && !loading && <span className={`text-xs ${th.muted}`}>{t('dua.src.' + dua.source)}</span>}
      </div>

      {loading && <p className="mt-3 animate-pulse text-center text-sm">{t('dua.loading')}</p>}
      {error && !loading && (
        <div className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
          <p>{error}</p>
          <button onClick={() => load(!isDaily)} className="mt-2 rounded-lg bg-red-600 px-3 py-1 text-white">{t('common.retry')}</button>
        </div>
      )}

      {dua && !loading && !error && (
        <>
          <InvocationScroll enabled={scrollEnabled} direction={scrollDirection} speed={scrollSpeed}>
          <p dir="rtl" lang="ar" className="mt-3 text-2xl leading-[2.2]" style={{ fontFamily: AR_FONT }}>
            {/* formule à réciter en pleine intensité ; contexte (« le Prophète ﷺ a dit : », suite du récit) atténué */}
            {dua.arabicParts && dua.arabicParts.length > 0
              ? dua.arabicParts.map((p, i) => <span key={i} className={p.rec ? '' : 'opacity-60'}>{styledInvocationText(p.text, invocationRules)}</span>)
              : styledInvocationText(dua.arabic, invocationRules)}
          </p>
          {dua.phonetic && <p dir="ltr" className="mt-2 text-start text-sm italic opacity-80">{styledInvocationText(dua.phonetic, invocationRules)}</p>}
          {dua.translation && (
            <>
              <p dir={lang === 'ar' ? 'rtl' : 'ltr'} className="mt-2 text-start text-sm leading-relaxed">{styledInvocationText(dua.translation, invocationRules)}</p>
              {t('dua.trNote') && <p className="mt-1 text-[11px] opacity-60">{t('dua.trNote')}</p>}
            </>
          )}
          </InvocationScroll>
          {dua.times > 1 && <p className={`mt-2 text-sm font-medium ${th.muted}`}>{t('dua.times', { n: dua.times })}</p>}
          {dua.reference && (
            <p dir="ltr" className="mt-2 text-start text-xs opacity-60">{dua.grade ? `${dua.grade} · ` : ''}{dua.reference}</p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <button onClick={() => load(true)} className={`rounded-lg px-3 py-2 ${th.accent}`}>{t('dua.another')}</button>
            {!isDaily && <button onClick={() => load(false)} className="underline">{t('dua.back')}</button>}
            <a href={dua.url} target="_blank" rel="noopener noreferrer" className={`underline ${th.muted}`}>{t('dua.viewOn')}</a>
          </div>
          <p className="mt-2 text-[11px] opacity-60">{t('dua.source')}</p>
        </>
      )}
      {sources.length > 0 && (
        <details className="mt-4 rounded-xl border border-current/20 p-3">
          <summary className="cursor-pointer text-sm font-semibold">{lang === 'ar' ? 'مصادر الأدعية' : lang === 'en' ? 'Invocation sources' : 'Sources d’invocations'}</summary>
          <div className="mt-2 space-y-2">{sources.map((source) => (
            <details key={source.id} className={`rounded-lg p-2 ${th.today}`}>
              <summary className="cursor-pointer text-sm">{source.name} · {source.status}</summary>
              {source.content && <pre dir="auto" className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-sm">{source.content}</pre>}
            </details>
          ))}</div>
        </details>
      )}
    </section>
  );
}
