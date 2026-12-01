import { CLASS_FRAMES } from '../../classes.js';
import { emptyFeature, type Draft, type Feature } from '../../wizard/draft.js';
import type { Texts } from '../i18n.js';
import { Field } from '../Field.js';

/** Parts of a feature this step does not edit yet; they stay in the design untouched. */
function extras(f: Feature, t: Texts): string[] {
  const e = t.levels.extras;
  return [
    ...(f.spells?.length ? [e.spells] : []),
    ...(f.spellChanges?.length ? [e.spellChanges] : []),
    ...(f.mechanics && Object.keys(f.mechanics).length ? [e.mechanics] : []),
    ...(f.code && Object.keys(f.code).length ? [e.code] : []),
    ...(f.choices?.length ? [e.choices(f.choices.length)] : []),
  ];
}

export function LevelsStep({ t, draft, onChange }: { t: Texts; draft: Draft; onChange: (d: Draft) => void }) {
  const l = t.levels;
  const levels = CLASS_FRAMES[draft.className].subclassFeatureLevels;

  const update = (index: number, f: Feature) => onChange({ ...draft, features: draft.features.map((g, i) => (i === index ? f : g)) });
  const remove = (index: number) => onChange({ ...draft, features: draft.features.filter((_, i) => i !== index) });
  const add = (level: number) => {
    // Keep features in level order; MPMB numbers several features at one level in the order they appear.
    const after = draft.features.reduce((last, f, i) => (f.level <= level ? i : last), -1);
    const features = [...draft.features];
    features.splice(after + 1, 0, emptyFeature(level));
    onChange({ ...draft, features });
  };

  const additions = [
    { title: l.expandedSpells, items: draft.expandedSpells ?? [] },
    { title: l.pacts, items: (draft.pacts ?? []).map((p) => p.name) },
    { title: l.invocations, items: (draft.invocations ?? []).map((v) => v.name) },
    { title: l.newSpells, items: (draft.newSpells ?? []).map((s) => s.name) },
  ].filter((a) => a.items.length);

  return (
    <section>
      <h1>{l.title}</h1>
      <p class="lead">{l.lead}</p>
      <ol class="levels">
        {levels.map((level) => {
          const here = draft.features.map((f, index) => ({ f, index })).filter(({ f }) => f.level === level);
          return (
            <li class="level" key={level}>
              <h2 class="level-mark" aria-label={`${l.level} ${level}`}>
                <span class="level-word">{l.level}</span>
                <span class="level-num">{level}</span>
              </h2>
              <div class="level-body">
                {!here.length && <p class="hint">{l.empty}</p>}
                {here.map(({ f, index }) => {
                  const kept = extras(f, t);
                  return (
                    <div class="feature" key={index}>
                      <Field label={l.featureName}>
                        {(id) => <input id={id} lang="en" value={f.name} onInput={(e) => update(index, { ...f, name: (e.currentTarget as HTMLInputElement).value })} />}
                      </Field>
                      <Field label={l.text} hint={l.textHint}>
                        {(id, hintId) => (
                          <textarea
                            id={id}
                            aria-describedby={hintId}
                            lang="en"
                            rows={5}
                            value={f.description.join('\n')}
                            onInput={(e) => update(index, { ...f, description: (e.currentTarget as HTMLTextAreaElement).value.split('\n') })}
                          />
                        )}
                      </Field>
                      {kept.length > 0 && (
                        <p class="kept">
                          {l.keeps} {kept.join(', ')}
                        </p>
                      )}
                      <button type="button" class="link danger" onClick={() => remove(index)}>
                        {l.remove}
                        {f.name.trim() ? `: ${f.name}` : ''}
                      </button>
                    </div>
                  );
                })}
                <button type="button" onClick={() => add(level)}>
                  {l.add}
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {additions.length > 0 && (
        <section class="additions">
          <h2>{l.additionsTitle}</h2>
          <p class="hint">{l.additionsLead}</p>
          <dl>
            {additions.map((a) => (
              <div key={a.title}>
                <dt>{a.title}</dt>
                <dd>{a.items.join(', ')}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </section>
  );
}
