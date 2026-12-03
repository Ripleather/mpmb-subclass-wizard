import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { emptyDraft, loadWork, openScript, saveWork, STEPS, type Draft, type StepNumber } from '../wizard/draft.js';
import { loadOfficialScripts } from '../wizard/official.js';
import { detectLang, TEXTS, type Lang, type Texts } from './i18n.js';
import { SketchStep } from './steps/SketchStep.js';
import { ReferenceStep } from './steps/ReferenceStep.js';
import { LevelsStep } from './steps/LevelsStep.js';
import { ExportStep } from './steps/ExportStep.js';
import { downloadFile } from './download.js';
import type { Platform } from './platform.js';
import { useOfficial } from './useOfficial.js';
import { useAttackData } from './useAttackData.js';
import { sheetData } from '../calc/sheetData.js';

export interface AppProps {
  /** Where work is saved between visits; the browser's localStorage by default. */
  storage?: Storage;
  loadScripts?: () => Promise<string[]>;
  /** The official subclasses ready-made, where the wizard cannot parse the sources itself (in an artifact). */
  loadOfficial?: Platform['loadOfficial'];
  download?: Platform['download'];
  /** Asks Claude on the viewer's own plan; absent outside a Claude artifact. */
  askClaude?: Platform['askClaude'];
  inArtifact?: boolean;
  /** The attack calculator's data; by default read from the sheet's code that loadScripts brings. */
  loadAttackData?: Platform['loadAttackData'];
  lang?: Lang;
}

const browserDownload: Platform['download'] = async (fileName, content) => {
  downloadFile(fileName, content);
  return { savedAs: fileName };
};

type Work = { draft: Draft; step: StepNumber };

export function App({ storage = globalThis.localStorage, loadScripts = loadOfficialScripts, download = browserDownload, askClaude = null, inArtifact = false, loadOfficial, loadAttackData, lang: initialLang }: AppProps) {
  const [lang, setLang] = useState<Lang>(initialLang ?? detectLang());
  const [work, setWork] = useState<Work | null>(null);
  const { official, retry } = useOfficial(loadScripts, loadOfficial ?? undefined);
  const { attack, retryAttack } = useAttackData(loadAttackData ?? (() => loadScripts().then((scripts) => sheetData(scripts))));
  const t = TEXTS[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    // An untouched new draft is not saved, so it does not replace earlier work saved in this browser.
    if (work && JSON.stringify(work.draft) !== JSON.stringify(emptyDraft(work.draft.className))) saveWork(work, storage);
  }, [work]);

  const langToggle = (
    <button type="button" class="link" onClick={() => setLang(lang === 'en' ? 'nl' : 'en')} lang={lang === 'en' ? 'nl' : 'en'}>
      {t.otherLang}
    </button>
  );

  if (!work) return <StartScreen t={t} storage={storage} onOpen={setWork} langToggle={langToggle} />;

  const setDraft = (draft: Draft) => setWork({ ...work, draft });
  const go = (step: StepNumber) => {
    setWork({ ...work, step });
    globalThis.scrollTo?.(0, 0);
  };
  const { step, draft } = work;

  return (
    <div class="shell">
      <header class="bar">
        <div class="brand">
          <span class="brand-name">{t.appName}</span>
          {draft.name.trim() && <span class="brand-work">{draft.name}</span>}
        </div>
        <div class="bar-actions">
          {langToggle}
          <button type="button" class="link" title={t.closeHint} onClick={() => setWork(null)}>
            {t.close}
          </button>
        </div>
      </header>
      <nav aria-label={t.stepNav} class="stepper">
        <ol>
          {STEPS.map((s) => (
            <li key={s}>
              <button type="button" aria-current={s === step ? 'step' : undefined} onClick={() => go(s)}>
                <span class="step-num">{s}</span>
                <span class="step-name">{t.steps[s]}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <main class="page">
        {step === 1 && <SketchStep t={t} draft={draft} onChange={setDraft} />}
        {step === 2 && <ReferenceStep t={t} draft={draft} onChange={setDraft} official={official} retry={retry} />}
        {step === 3 && <LevelsStep t={t} lang={lang} draft={draft} onChange={setDraft} official={official} retry={retry} askClaude={askClaude} attack={attack} />}
        {step === 4 && <ExportStep t={t} draft={draft} onGoTo={go} download={download} inArtifact={inArtifact} attack={attack} retryAttack={retryAttack} lang={lang} askClaude={askClaude} official={official} onChange={setDraft} />}
      </main>
      <footer class="pager">
        {step > 1 ? (
          <button type="button" onClick={() => go((step - 1) as StepNumber)}>
            {t.back}
          </button>
        ) : (
          <span />
        )}
        {step < 4 && (
          <button type="button" class="primary" onClick={() => go((step + 1) as StepNumber)}>
            {t.nextTo(t.steps[(step + 1) as StepNumber])}
          </button>
        )}
      </footer>
    </div>
  );
}

function StartScreen({ t, storage, onOpen, langToggle }: { t: Texts; storage?: Storage; onOpen: (w: Work) => void; langToggle: ComponentChildren }) {
  const saved = loadWork(storage);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    const result = openScript(await file.text());
    if (result.ok) onOpen({ draft: result.draft, step: 1 });
    else setError(result.reason === 'notFromWizard' ? t.notFromWizard : t.damaged);
    if (fileInput.current) fileInput.current.value = '';
  };

  return (
    <div class="shell start">
      <header class="bar">
        <span />
        <div class="bar-actions">{langToggle}</div>
      </header>
      <main class="page">
        <h1 class="title">
          {t.appName}
          <span class="title-for">{t.appFor}</span>
        </h1>
        <p class="lead">{t.startLead}</p>
        <div class="start-actions">
          {saved && (
            <button type="button" class="primary big" onClick={() => onOpen({ draft: saved.draft, step: saved.step })}>
              {t.continueWork(saved.draft.name.trim() || t.untitled)}
              <span class="sub">{t.savedAt(new Date(saved.savedAt).toLocaleString())}</span>
            </button>
          )}
          <button type="button" class={saved ? 'big' : 'primary big'} onClick={() => onOpen({ draft: emptyDraft(), step: 1 })}>
            {t.startNew}
            {saved && <span class="sub">{t.startNewReplaces}</span>}
          </button>
          <label class="button big">
            {t.open}
            <span class="sub">{t.openHint}</span>
            <input ref={fileInput} type="file" accept=".js,.txt,text/javascript,text/plain" class="visually-hidden" onChange={(e) => openFile((e.currentTarget as HTMLInputElement).files?.[0])} />
          </label>
        </div>
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        <p class="hint build">
          {t.version} {__BUILD__}
        </p>
      </main>
    </div>
  );
}
