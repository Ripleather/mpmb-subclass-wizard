import { useState } from 'preact/hooks';
import type { Draft } from '../../wizard/draft.js';
import { OFFICIAL_SOURCES, type OfficialSubclass } from '../../wizard/official.js';
import type { Texts } from '../i18n.js';
import type { Official } from '../useOfficial.js';

/** How many hits the search shows at once; typing more narrows it down. */
const MAX_HITS = 8;

/** Step 2: the builder picks an official subclass as a reference, or none. The wizard suggests nothing by itself. */
export function ReferenceStep({ t, draft, onChange, official: load, retry }: { t: Texts; draft: Draft; onChange: (d: Draft) => void; official: Official; retry: () => void }) {
  const r = t.reference;
  const [search, setSearch] = useState('');
  const [changing, setChanging] = useState(false);

  const choose = (ref: Draft['reference']) => {
    const { reference: _old, ...rest } = draft;
    onChange(ref ? { ...rest, reference: ref } : rest);
    setSearch('');
    setChanging(false);
  };
  const list = load.state === 'ready' ? load.list : [];
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length
    ? list.filter((s) => {
        const text = `${s.name} ${s.classLabel} ${s.sourceName ?? ''} ${s.source}`.toLowerCase();
        return words.every((w) => text.includes(w));
      })
    : [];
  const chosen = draft.reference ? (list.find((s) => s.key === draft.reference!.key) ?? draft.reference) : null;
  const detail = (s: OfficialSubclass | NonNullable<Draft['reference']>) => ('classLabel' in s ? `${s.classLabel}, ${s.sourceName ?? s.source}` : '');

  return (
    <section>
      <h1>{r.title}</h1>
      <p class="lead">{r.lead}</p>

      {chosen && !changing ? (
        <div class="chosen">
          <p class="chosen-label">{r.chosen}</p>
          <p class="choice-name">{chosen.name}</p>
          {detail(chosen) && <p class="choice-source">{detail(chosen)}</p>}
          <div class="chosen-actions">
            <button type="button" onClick={() => setChanging(true)}>
              {r.change}
            </button>
            <button type="button" class="link" onClick={() => choose(undefined)}>
              {r.remove}
            </button>
          </div>
        </div>
      ) : (
        <>
          {!chosen && <p class="hint">{r.noneChosen}</p>}
          {load.state === 'ready' && (
            <div class="field">
              <label for="reference-search">{r.search}</label>
              <span class="hint" id="reference-search-hint">{r.searchHint}</span>
              <input id="reference-search" type="search" autocomplete="off" aria-describedby="reference-search-hint" aria-controls="reference-hits" value={search} onInput={(e) => setSearch((e.currentTarget as HTMLInputElement).value)} />
            </div>
          )}
          {words.length > 0 && (
            <div id="reference-hits" class="hits">
              <ul aria-label={r.hits}>
                {hits.slice(0, MAX_HITS).map((s) => (
                  <li key={s.key}>
                    <button type="button" class="hit" onClick={() => choose({ key: s.key, name: s.name })}>
                      <span class="choice-name">{s.name}</span>
                      <span class="choice-source">{detail(s)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {hits.length > MAX_HITS && <p class="hint">{r.more(hits.length - MAX_HITS)}</p>}
              {!hits.length && <p class="hint">{r.noMatch}</p>}
            </div>
          )}
          {changing && (
            <button type="button" class="link" onClick={() => setChanging(false)}>
              {r.keep}
            </button>
          )}
        </>
      )}

      {load.state === 'loading' && <p class="hint" role="status">{r.loading}</p>}
      {load.state === 'failed' && (
        <p class="error" role="alert">
          {r.failed}{' '}
          <button type="button" onClick={retry}>
            {r.retry}
          </button>
        </p>
      )}
      <p class="hint sources">
        {r.sources}{' '}
        <a href={OFFICIAL_SOURCES.sheet.page} target="_blank" rel="noreferrer">
          {OFFICIAL_SOURCES.sheet.label}
        </a>
        {', '}
        <a href={OFFICIAL_SOURCES.wotc.page} target="_blank" rel="noreferrer">
          {OFFICIAL_SOURCES.wotc.label}
        </a>
      </p>
    </section>
  );
}
