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

  useEffect(() => {
    let live = true;
    setLoad({ state: 'loading' });
    loadScripts()
      .then((scripts) => live && setLoad({ state: 'ready', list: officialSubclasses(scripts, draft.className) }))
      .catch(() => live && setLoad({ state: 'failed' }));
    return () => {
      live = false;
    };
  }, [draft.className, attempt]);

  const chosen = draft.reference?.key ?? '';
  const choose = (ref: Draft['reference']) => {
    const { reference: _old, ...rest } = draft;
    onChange(ref ? { ...rest, reference: ref } : rest);
  };
  const list = load.state === 'ready' ? load.list : [];
  const keptOutsideList = draft.reference && !list.some((s) => s.key === draft.reference!.key) ? draft.reference : null;

  return (
    <section>
      <h1>{r.title}</h1>
      <p class="lead">{r.lead}</p>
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
        {list.map((s) => (
          <label class="choice" key={s.key}>
            <input type="radio" name="reference" checked={chosen === s.key} onChange={() => choose({ key: s.key, name: s.name })} />
            <span class="choice-name">{s.name}</span>
            <span class="choice-source">{s.sourceName ?? s.source}</span>
          </label>
        ))}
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
