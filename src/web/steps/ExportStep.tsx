import { useState } from 'preact/hooks';
import { CLASS_FRAMES } from '../../classes.js';
import { exportScript, type AttackDataState, type Draft, type StepNumber } from '../../wizard/draft.js';
import type { Texts } from '../i18n.js';
import type { Platform } from '../platform.js';

export const ISSUES_URL = 'https://github.com/Ripleather/mpmb-subclass-wizard/issues/new';

export function ExportStep({ t, draft, onGoTo, download, inArtifact = false, attack, retryAttack }: { t: Texts; draft: Draft; onGoTo: (s: StepNumber) => void; download: Platform['download']; inArtifact?: boolean; attack: AttackDataState; retryAttack: () => void }) {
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

  return (
    <section>
      <h1>{x.title}</h1>
      <p class="lead">{x.lead}</p>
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
