import { CLASS_FRAMES } from '../../classes.js';
import { emptyFeature, type Draft, type Feature } from '../../wizard/draft.js';
import type { Texts } from '../i18n.js';
import { ABILITY_NAMES } from '../../design.js';
import { Field } from '../Field.js';
import type { Official } from '../useOfficial.js';
import type { OfficialFeature } from '../../wizard/official.js';
import { useMemo, useRef, useState } from 'preact/hooks';
import { checkAt, judgeFrom } from '../../wizard/balance.js';
import { BalanceFindings } from './Balance.js';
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
  const l = t.levels;
  // Balance: after the builder confirms a feature, Claude judges that level and every level above it again.
  const latest = useRef(draft);
  latest.current = draft;
  const [judging, setJudging] = useState<number[]>([]);
  const [judgeFailed, setJudgeFailed] = useState<number | null>(null);
  // Removing a feature asks first: its conversation and text go with it
  const [removing, setRemoving] = useState<number | null>(null);
  const judge = async (d: Draft, from: number) => {
    if (!askClaude) return;
    setJudgeFailed(null);
    setJudging((j) => [...j, from]);
    try {
      if (official.state !== 'ready') throw new Error('official content not loaded');
      const out = await judgeFrom(d, from, official.list, askClaude, lang, () => latest.current);
      if (out.ok) onChange(out.draft);
      else setJudgeFailed(from);
    } catch {
      setJudgeFailed(from);
    } finally {
      setJudging((j) => {
        const i = j.indexOf(from);
        return i === -1 ? j : [...j.slice(0, i), ...j.slice(i + 1)];
      });
    }
  };
  const frameLevels = CLASS_FRAMES[draft.className].subclassFeatureLevels;
  // The class's subclass levels, plus any other level the builder put a feature at
  const levels = [...new Set([...frameLevels, ...draft.features.map((f) => f.level)])].sort((a, b) => a - b);
  const otherLevels = Array.from({ length: 21 - frameLevels[0] }, (_, i) => frameLevels[0] + i).filter((n) => !levels.includes(n));
  const reference = draft.reference && official.state === 'ready' ? official.list.find((s) => s.key === draft.reference!.key) : undefined;
  // The reference may come from another class, with features at other levels: each shows at the last level of this class it has reached.
  const referenceAt = (i: number): OfficialFeature[] =>
    (reference?.features ?? []).filter((f) => (i === 0 || f.level >= levels[i]) && (i === levels.length - 1 || f.level < levels[i + 1]));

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
                      <div class="feature-tools">
                        {removing === index ? (
                          <div class="confirm-remove" role="alertdialog" aria-label={l.removeAsk(f.name.trim())}>
                            <span>{l.removeAsk(f.name.trim())}</span>
                            <button type="button" class="danger-solid" onClick={() => { setRemoving(null); remove(index); }}>
                              {l.removeYes}
                            </button>
                            <button type="button" onClick={() => setRemoving(null)}>
                              {l.removeNo}
                            </button>
                          </div>
                        ) : (
                          <button type="button" class="link danger" onClick={() => setRemoving(index)}>
                            {l.remove}
                          </button>
                        )}
                      </div>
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
                          onConfirmed={(d) => judge(d, level)}
                        />
                      )}
                      {kept.length > 0 && (
                        <p class="kept">
                          {l.keeps} {kept.join(', ')}
                        </p>
                      )}
                    </div>
                  );
                })}
                {askClaude && here.length > 0 && (() => {
                  const busy = judging.some((from) => from <= level);
                  const check = checkAt(draft, level);
                  const failed = judgeFailed !== null && judgeFailed <= level;
                  if (!busy && !check && !failed) return null;
                  return (
                    <section class="balance" aria-label={t.balance.titleAt(level)}>
                      <h3>{t.balance.titleAt(level)}</h3>
                      {busy ? (
                        <p class="hint" role="status">{t.balance.judging}</p>
                      ) : check ? (
                        <BalanceFindings t={t} check={check} />
                      ) : (
                        <p class="error" role="alert">
                          {t.balance.failed}{' '}
                          <button type="button" onClick={() => judge(latest.current, judgeFailed!)}>
                            {t.balance.retry}
                          </button>
                        </p>
                      )}
                    </section>
                  );
                })()}
                <button type="button" onClick={() => add(level)}>
                  {l.add}
                </button>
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
        <PartsBlock t={t} lang={lang} draft={draft} reference={reference ? { name: reference.name } : undefined} askClaude={askClaude} onChange={onChange} examples={examples} />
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
