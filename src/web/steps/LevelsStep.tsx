import { CLASS_FRAMES } from '../../classes.js';
import { emptyFeature, type Draft, type Feature } from '../../wizard/draft.js';
import type { Texts } from '../i18n.js';
import { ABILITY_NAMES } from '../../design.js';
import { Field } from '../Field.js';
import type { Official } from '../useOfficial.js';
import type { OfficialFeature } from '../../wizard/official.js';
import { useMemo, useRef, useState } from 'preact/hooks';
import { assess, feedbackAt, withFeedback } from '../../wizard/balance.js';
import { BalanceNote } from './Balance.js';
import { FeatureConversation } from './FeatureConversation.js';
import { examplesFor, examplesOf } from '../../wizard/examplesView.js';
import type { AttackDataState } from '../../wizard/draft.js';
import { PartsBlock } from './PartsBlock.js';
import type { Lang } from '../../wizard/describe.js';
import type { Platform } from '../platform.js';

/** Parts of a feature this step does not edit yet; they stay in the design untouched. */
function extras(f: Feature, t: Texts): string[] {
  const e = t.levels.extras;
  return [
    ...(f.spells?.length ? [e.spells] : []),
    ...(f.spellChoices?.length ? [e.spellChoices] : []),
    ...(f.additional ? [e.additional] : []),
    ...(f.spellChanges?.length ? [e.spellChanges] : []),
    ...(f.mechanics && Object.keys(f.mechanics).length ? [e.mechanics] : []),
    ...(f.code && Object.keys(f.code).length ? [e.code] : []),
    ...(f.choices?.length ? [e.choices(f.choices.length)] : []),
    ...(f.extraChoices ? [e.extraChoices(f.extraChoices.options.length, f.extraChoices.name)] : []),
    ...(f.creatures?.length ? [e.creatures(f.creatures.length)] : []),
    ...(f.wildShapePage ? [e.wildShape] : []),
    ...(f.items ? [e.items] : []),
  ];
}

export function LevelsStep({ t, lang = 'en', draft, onChange, official, retry, askClaude = null, attack = { state: 'loading' } }: { t: Texts; lang?: Lang; draft: Draft; onChange: (d: Draft) => void; official: Official; retry: () => void; askClaude?: Platform['askClaude']; attack?: AttackDataState }) {
  // the checks of own attack code, once per change of the draft
  const examples = useMemo(() => examplesFor(draft, attack), [draft, attack]);
  const latest = useRef(draft);
  latest.current = draft;
  const [balance, setBalance] = useState<{ busy: number | null; failed: number | null }>({ busy: null, failed: null });
  const l = t.levels;
  const frameLevels = CLASS_FRAMES[draft.className].subclassFeatureLevels;
  // The class's subclass levels, plus any other level the builder put a feature at
  const levels = [...new Set([...frameLevels, ...draft.features.map((f) => f.level)])].sort((a, b) => a - b);
  const otherLevels = Array.from({ length: 21 - frameLevels[0] }, (_, i) => frameLevels[0] + i).filter((n) => !levels.includes(n));
  const reference = draft.reference && official.state === 'ready' ? official.list.find((s) => s.key === draft.reference!.key) : undefined;
  // The reference may come from another class, with features at other levels: each shows at the last level of this class it has reached.
  const referenceAt = (i: number): OfficialFeature[] =>
    (reference?.features ?? []).filter((f) => (i === 0 || f.level >= levels[i]) && (i === levels.length - 1 || f.level < levels[i + 1]));

  // Balance: after a confirmation, the level and every level above it are assessed again (never binding)
  const runBalance = async (d: Draft, from: number) => {
    if (!askClaude || official.state !== 'ready') return;
    setBalance({ busy: from, failed: null });
    try {
      const out = await assess(d, from, official.list, reference, lang, askClaude);
      if (out.kind === 'done') {
        onChange(withFeedback(latest.current, out.feedback));
        setBalance({ busy: null, failed: null });
      } else setBalance({ busy: null, failed: from });
    } catch {
      setBalance({ busy: null, failed: from });
    }
  };

  const update = (index: number, f: Feature) => onChange({ ...draft, features: draft.features.map((g, i) => (i === index ? f : g)) });
  const remove = (index: number) => onChange({ ...draft, features: draft.features.filter((_, i) => i !== index) });
  const add = (level: number) => {
    // Keep features in level order; MPMB numbers several features at one level in the order they appear.
    const after = draft.features.reduce((last, f, i) => (f.level <= level ? i : last), -1);
    const features = [...draft.features];
    features.splice(after + 1, 0, emptyFeature(level));
    onChange({ ...draft, features });
  };

  const sc = draft.spellcasting;
  const additions = [
    { title: l.spellcasting, items: sc ? [ABILITY_NAMES[sc.ability], ...(sc.list.classes ?? [])] : [] },
    { title: l.expandedSpells, items: draft.expandedSpells ?? [] },
    { title: l.pacts, items: (draft.pacts ?? []).map((p) => p.name) },
    { title: l.invocations, items: (draft.invocations ?? []).map((v) => v.name) },
    { title: l.newSpells, items: (draft.newSpells ?? []).map((s) => s.name) },
    { title: l.companionTemplates, items: (draft.companionTemplates ?? []).map((t) => t.name) },
  ].filter((a) => a.items.length);

  return (
    <section>
      <h1>{l.title}</h1>
      <p class="lead">{askClaude ? l.leadClaude : l.lead}</p>
      {balance.busy !== null && (
        <p class="hint" role="status">
          {l.balance.busy(balance.busy)}
        </p>
      )}
      {balance.failed !== null && (
        <p class="error" role="alert">
          {l.balance.failed}{' '}
          <button type="button" class="link" onClick={() => runBalance(latest.current, balance.failed!)}>
            {l.balance.retry}
          </button>
        </p>
      )}
      {draft.reference && official.state === 'loading' && <p class="hint" role="status">{l.refLoading}</p>}
      {draft.reference && official.state === 'failed' && (
        <p class="error" role="alert">
          {l.refFailed}{' '}
          <button type="button" onClick={retry}>
            {t.reference.retry}
          </button>
        </p>
      )}
      {draft.reference && official.state === 'ready' && !reference && <p class="hint">{l.refMissing(draft.reference.name)}</p>}
      <ol class="levels">
        {levels.map((level, i) => {
          const here = draft.features.map((f, index) => ({ f, index })).filter(({ f }) => f.level === level);
          return (
            <li class="level" key={level}>
              <h2 class="level-mark" aria-label={`${l.level} ${level}`}>
                <span class="level-word">{l.level}</span>
                <span class="level-num">{level}</span>
              </h2>
              <div class="level-body">
                {reference && (
                  <section class="ref" aria-label={l.refLabel(reference.name)}>
                    <h3 class="ref-title">{l.refLabel(reference.name)}</h3>
                    {referenceAt(i).length ? (
                      referenceAt(i).map((f) => (
                        <div class="ref-feature" key={`${f.level}-${f.name}`}>
                          <p class="ref-name">
                            {f.name} <span class="ref-level">{l.refLevel(f.level)}</span>
                          </p>
                          {f.perLevel ? <p class="hint">{l.refPerLevel}</p> : <p class="ref-text" lang="en">{f.text}</p>}
                        </div>
                      ))
                    ) : (
                      <p class="hint">{l.refNone}</p>
                    )}
                  </section>
                )}
                {!here.length && <p class="hint">{l.empty}</p>}
                {here.map(({ f, index }) => {
                  const kept = extras(f, t);
                  return (
                    <div class="feature" key={index}>
                      <Field label={l.featureName}>
                        {(id) => <input id={id} lang="en" value={f.name} onInput={(e) => update(index, { ...f, name: (e.currentTarget as HTMLInputElement).value })} />}
                      </Field>
                      {/* Without Claude, or for a feature written before the conversation existed, the sheet text is edited here */}
                      {(!askClaude || (!f.wizard?.convertedText && f.description.some((x) => x.trim()))) && (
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
                      )}
                      {askClaude && (
                        <FeatureConversation
                          t={t}
                          lang={lang}
                          draft={draft}
                          index={index}
                          reference={reference ? { name: reference.name, features: reference.features.filter((r) => r.level <= level) } : undefined}
                          askClaude={askClaude}
                          onChange={onChange}
                          examples={examplesOf(examples, f.name)}
                          onConfirmed={(d, lvl) => runBalance(d, lvl)}
                        />
                      )}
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
                <BalanceNote t={t} fb={feedbackAt(draft, level)} />
              </div>
            </li>
          );
        })}
      </ol>
      {otherLevels.length > 0 && (
        <Field label={l.otherLevel} hint={l.otherLevelHint}>
          {(id, hintId) => (
            <select
              id={id}
              aria-describedby={hintId}
              class="short"
              value=""
              onChange={(e) => {
                const n = Number((e.currentTarget as HTMLSelectElement).value);
                if (n) add(n);
              }}
            >
              <option value="">{l.level} …</option>
              {otherLevels.map((n) => (
                <option key={n} value={n}>
                  {l.level} {n}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {askClaude && (
        <PartsBlock t={t} lang={lang} draft={draft} reference={reference ? { name: reference.name } : undefined} askClaude={askClaude} onChange={onChange} examples={examples} onConfirmed={(d) => runBalance(d, 1)} />
      )}
      {!askClaude && additions.length > 0 && (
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
