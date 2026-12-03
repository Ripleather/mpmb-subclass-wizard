import { useEffect, useRef, useState } from 'preact/hooks';
import { assess, feedbackAt, fullyAssessed, levelsFrom, withFeedback } from '../../wizard/balance.js';
import type { Lang } from '../../wizard/describe.js';
import type { Official } from '../useOfficial.js';
import { BalanceNote } from './Balance.js';
import { CLASS_FRAMES } from '../../classes.js';
import { exportScript, type AttackDataState, type Draft, type StepNumber } from '../../wizard/draft.js';
import type { Texts } from '../i18n.js';
import type { Platform } from '../platform.js';

export const ISSUES_URL = 'https://github.com/Ripleather/mpmb-subclass-wizard/issues/new';

export function ExportStep({ t, draft, onGoTo, download, inArtifact = false, attack, retryAttack, lang = 'en', askClaude = null, official = { state: 'loading' }, onChange = () => {} }: {
  t: Texts;
  draft: Draft;
  onGoTo: (s: StepNumber) => void;
  download: Platform['download'];
  inArtifact?: boolean;
  attack: AttackDataState;
  retryAttack: () => void;
  lang?: Lang;
  askClaude?: Platform['askClaude'];
  official?: Official;
  onChange?: (d: Draft) => void;
}) {
  // Before the download: one balance assessment over levels 1 to 20, when not every level has current feedback
  const latest = useRef(draft);
  latest.current = draft;
  const [final, setFinal] = useState<'idle' | 'busy' | 'failed'>('idle');
  const canAssess = !!askClaude && official.state === 'ready' && draft.features.length > 0;
  const runFinal = async () => {
    if (!askClaude || official.state !== 'ready') return;
    setFinal('busy');
    try {
      const reference = draft.reference ? official.list.find((x) => x.key === draft.reference!.key) : undefined;
      const out = await assess(latest.current, 1, official.list, reference, lang, askClaude);
      if (out.kind === 'done') {
        onChange(withFeedback(latest.current, out.feedback));
        setFinal('idle');
      } else setFinal('failed');
    } catch {
      setFinal('failed');
    }
  };
  useEffect(() => {
    if (canAssess && !fullyAssessed(draft)) void runFinal();
  }, [canAssess]);
  const remarks = levelsFrom(draft, 1).map((l) => feedbackAt(draft, l)).filter((f): f is NonNullable<typeof f> => !!f && f.verdict !== 'fine');
  const x = t.export;
  const [done, setDone] = useState<string | null>(null);
  const [failed, setFailed] = useState<'declined' | 'error' | null>(null);
  const result = exportScript(draft, undefined, attack);

  if (!result.ok) {
    const steps = [...new Set(result.problems.map((p) => p.step))];
    return (
      <section>
        <h1>{x.title}</h1>
        <p class="lead">{x.lead}</p>
        <h2>{x.blocked}</h2>
        {steps.map((s) => (
          <div class="problems" key={s}>
            <ul>
              {result.problems
                .filter((p) => p.step === s)
                .map((p, i) => (
                  <li key={i}>{t.problem(p, t.steps)}</li>
                ))}
            </ul>
            <button type="button" onClick={() => onGoTo(s)}>
              {x.goTo(t.steps[s])}
            </button>
            {result.problems.some((p) => p.code === 'examplesUnavailable') && s === 3 && (
              <button type="button" onClick={retryAttack}>
                {x.retryExamples}
              </button>
            )}
          </div>
        ))}
      </section>
    );
  }

  const cls = CLASS_FRAMES[draft.className].name;
  const first = draft.features.find((f) => f.level === Math.min(...draft.features.map((g) => g.level)))!;
  const report = `${ISSUES_URL}?${new URLSearchParams({
    title: `Problem with ${result.fileName}`,
    body: 'Sheet version:\nWhat I did:\nWhat the sheet showed:\n\n(Attach the .js file.)',
  })}`;

  const b = t.levels.balance;
  const balanceBlock = (
    <section class="final-balance" aria-label={b.final}>
      <h2>{b.final}</h2>
      {!canAssess && <p class="hint">{b.finalUnavailable}</p>}
      {canAssess && final === 'busy' && (
        <p class="hint" role="status">
          {b.finalBusy}
        </p>
      )}
      {canAssess && final === 'failed' && (
        <p class="error" role="alert">
          {b.failed}{' '}
          <button type="button" class="link" onClick={runFinal}>
            {b.retry}
          </button>
        </p>
      )}
      {canAssess && final === 'idle' && fullyAssessed(draft) && (remarks.length ? remarks.map((fb) => (
        <div key={fb.level}>
          <h3>{t.levels.level} {fb.level}</h3>
          <BalanceNote t={t} fb={fb} />
        </div>
      )) : <p>{b.finalDone} {b.fine}</p>)}
    </section>
  );

  return (
    <section>
      <h1>{x.title}</h1>
      <p class="lead">{x.lead}</p>
      {balanceBlock}
      <button
        type="button"
        class="primary big"
        onClick={async () => {
          setFailed(null);
          try {
            const r = await download(result.fileName, result.content);
            if ('declined' in r) setFailed('declined');
            else setDone(r.savedAs);
          } catch {
            setFailed('error');
          }
        }}
      >
        {x.download(inArtifact ? result.fileName.replace(/\.js$/, '.txt') : result.fileName)}
      </button>
      {inArtifact && <p class="hint">{x.txtNote}</p>}
      {failed && (
        <p class={failed === 'error' ? 'error' : 'hint'} role="status">
          {failed === 'declined' ? x.declined : x.failed}
        </p>
      )}
      {done && (
        <div class="after" role="status">
          <p>{x.downloaded}</p>
          <ol>
            {x.checklist(draft.name.trim(), cls, first.name.trim(), first.level, 'needsAddOn' in CLASS_FRAMES[draft.className]).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
          <p>
            <a href={report} target="_blank" rel="noreferrer">
              {x.report}
            </a>{' '}
            <span class="hint">{x.reportHint}</span>
          </p>
        </div>
      )}
    </section>
  );
}
