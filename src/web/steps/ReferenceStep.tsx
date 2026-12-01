import { useEffect, useState } from 'preact/hooks';
import type { Draft } from '../../wizard/draft.js';
import { OFFICIAL_SOURCES, officialSubclasses, type OfficialSubclass } from '../../wizard/official.js';
import type { Texts } from '../i18n.js';

type Load = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; list: OfficialSubclass[] };

/** Step 2: the builder picks an official subclass as a reference, or none. The wizard suggests nothing by itself. */
export function ReferenceStep({ t, draft, onChange, loadScripts }: { t: Texts; draft: Draft; onChange: (d: Draft) => void; loadScripts: () => Promise<string[]> }) {
  const r = t.reference;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let live = true;
    setLoad({ state: 'loading' });
    loadScripts()
      .then((scripts) => live && setLoad({ state: 'ready', list: officialSubclasses(scripts) }))
      .catch(() => live && setLoad({ state: 'failed' }));
    return () => {
      live = false;
    };
  }, [attempt]);

  const chosen = draft.reference?.key ?? '';
  const choose = (ref: Draft['reference']) => {
    const { reference: _old, ...rest } = draft;
    onChange(ref ? { ...rest, reference: ref } : rest);
  };
  const list = load.state === 'ready' ? load.list : [];
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (s: OfficialSubclass) => {
    const text = `${s.name} ${s.classLabel} ${s.sourceName ?? ''} ${s.source}`.toLowerCase();
    return words.every((w) => text.includes(w));
  };
  // The chosen reference stays visible while searching
  const shown = list.filter((s) => s.key === chosen || matches(s));
  const keptOutsideList = draft.reference && !list.some((s) => s.key === draft.reference!.key) ? draft.reference : null;

  return (
    <section>
      <h1>{r.title}</h1>
      <p class="lead">{r.lead}</p>
      {load.state === 'ready' && (
        <div class="field">
          <label for="reference-search">{r.search}</label>
          <span class="hint" id="reference-search-hint">{r.searchHint}</span>
          <input id="reference-search" type="search" aria-describedby="reference-search-hint" value={search} onInput={(e) => setSearch((e.currentTarget as HTMLInputElement).value)} />
        </div>
      )}
      <fieldset class="choices">
        <legend class="visually-hidden">{r.title}</legend>
        <label class="choice">
          <input type="radio" name="reference" checked={!chosen} onChange={() => choose(undefined)} />
          <span class="choice-name">{r.none}</span>
        </label>
        {keptOutsideList && (
          <label class="choice">
            <input type="radio" name="reference" checked onChange={() => choose(keptOutsideList)} />
            <span class="choice-name">{keptOutsideList.name}</span>
            <span class="choice-source">{r.keptChoice}</span>
          </label>
        )}
        {shown.map((s) => (
          <label class="choice" key={s.key}>
            <input type="radio" name="reference" checked={chosen === s.key} onChange={() => choose({ key: s.key, name: s.name })} />
            <span class="choice-name">{s.name}</span>
            <span class="choice-source">
              {s.classLabel}, {s.sourceName ?? s.source}
            </span>
          </label>
        ))}
        {load.state === 'ready' && !shown.length && <p class="hint">{r.noMatch}</p>}
      </fieldset>
      {load.state === 'loading' && <p class="hint" role="status">{r.loading}</p>}
      {load.state === 'failed' && (
        <p class="error" role="alert">
          {r.failed}{' '}
          <button type="button" onClick={() => setAttempt(attempt + 1)}>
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
