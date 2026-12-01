import { useState } from 'preact/hooks';
import type { Draft } from '../../wizard/draft.js';
import { OFFICIAL_SOURCES, type OfficialSubclass } from '../../wizard/official.js';
import type { Texts } from '../i18n.js';
import type { Official } from '../useOfficial.js';

/** Step 2: the builder picks an official subclass as a reference, or none. The wizard suggests nothing by itself. */
export function ReferenceStep({ t, draft, onChange, official: load, retry }: { t: Texts; draft: Draft; onChange: (d: Draft) => void; official: Official; retry: () => void }) {
  const r = t.reference;
  const [search, setSearch] = useState('');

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
