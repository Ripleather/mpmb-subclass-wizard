import { CLASS_FRAMES, type ClassKey } from '../../classes.js';
import type { Draft } from '../../wizard/draft.js';
import type { Texts } from '../i18n.js';
import { Field } from '../Field.js';

export function SketchStep({ t, draft, onChange }: { t: Texts; draft: Draft; onChange: (d: Draft) => void }) {
  const s = t.sketch;
  return (
    <section>
      <h1>{s.title}</h1>
      <p class="lead">{s.lead}</p>
      <Field label={s.className}>
        {(id) => (
          <select id={id} value={draft.className} onChange={(e) => onChange({ ...draft, className: (e.currentTarget as HTMLSelectElement).value as ClassKey })}>
            {(Object.keys(CLASS_FRAMES) as ClassKey[]).map((k) => (
              <option key={k} value={k}>
                {CLASS_FRAMES[k].name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {'needsAddOn' in CLASS_FRAMES[draft.className] && <p class="hint">{s.addOnClass(CLASS_FRAMES[draft.className].name)}</p>}
      <Field label={s.name} hint={s.nameHint}>
        {(id, hintId) => (
          <input id={id} aria-describedby={hintId} lang="en" value={draft.name} onInput={(e) => onChange({ ...draft, name: (e.currentTarget as HTMLInputElement).value })} />
        )}
      </Field>
      <Field label={s.concept} hint={s.conceptHint}>
        {(id, hintId) => (
          <textarea id={id} aria-describedby={hintId} rows={7} value={draft.concept ?? ''} onInput={(e) => onChange({ ...draft, concept: (e.currentTarget as HTMLTextAreaElement).value })} />
        )}
      </Field>
      <h2>{s.sourceTitle}</h2>
      <p class="hint">{s.sourceLead}</p>
      <div class="row">
        <Field label={s.sourceName} hint={s.sourceNameHint} grow>
          {(id, hintId) => (
            <input id={id} aria-describedby={hintId} lang="en" value={draft.source.name} onInput={(e) => onChange({ ...draft, source: { ...draft.source, name: (e.currentTarget as HTMLInputElement).value } })} />
          )}
        </Field>
        <Field label={s.abbreviation} hint={s.abbreviationHint}>
          {(id, hintId) => (
            <input id={id} aria-describedby={hintId} class="short" maxLength={12} spellcheck={false} value={draft.source.abbreviation} onInput={(e) => onChange({ ...draft, source: { ...draft.source, abbreviation: (e.currentTarget as HTMLInputElement).value } })} />
          )}
        </Field>
      </div>
    </section>
  );
}
