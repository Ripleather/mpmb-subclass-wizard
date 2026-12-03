// The wizard's working copy of a design: what the builder has filled in so far, complete or not.
// Export turns it into an MPMB script; opening a script turns it back into a draft.
import { SubclassDesignSchema, type SubclassDesign } from '../design.js';
import { CLASS_FRAMES, type ClassKey } from '../classes.js';
import { readDesign, renderMpmb, DESIGN_MARKER } from '../render/mpmb.js';
import { attackCodeWithoutExamples, checkAttackExamples, hasAttackCode } from '../calc/examples.js';
import type { SheetData } from '../calc/sheetData.js';

/** Same shape as a design, but fields may still be empty or missing. */
export type Draft = SubclassDesign;
export type Feature = Draft['features'][number];
export type StepNumber = 1 | 2 | 3 | 4;

export const STEPS: StepNumber[] = [1, 2, 3, 4];

export function emptyDraft(className: ClassKey = 'warlock'): Draft {
  return { schemaVersion: 1, edition: '2014', className, name: '', concept: '', source: { name: '', abbreviation: '' }, features: [] };
}

export function emptyFeature(level: number): Feature {
  return { name: '', level, description: [] };
}

/** Something that stops the export, and the step where the builder fixes it. */
export type Problem =
  | { step: StepNumber; code: 'nameMissing' | 'sourceNameMissing' | 'abbreviationMissing' | 'abbreviationInvalid' | 'noFeatures' }
  | { step: StepNumber; code: 'featureNameMissing'; level: number; position: number }
  | { step: StepNumber; code: 'featureTextMissing'; level: number; feature: string }
  | { step: StepNumber; code: 'other'; where: string; message: string }
  | { step: StepNumber; code: 'examplesLoading' | 'examplesUnavailable' }
  | { step: StepNumber; code: 'attackCodeUnchecked'; owner: string; hook: string }
  | { step: StepNumber; code: 'exampleFails'; owner: string; attack: string; level: number };

/** The attack calculator's data, which the check of own attack code needs. */
export type AttackDataState = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; data: SheetData };

/** Own attack code must have examples, and each must match what the code does (decided 2 December 2026). */
export function codeProblems(design: SubclassDesign, attack: AttackDataState): Problem[] {
  if (!hasAttackCode(design)) return [];
  if (attack.state === 'loading') return [{ step: 3, code: 'examplesLoading' }];
  if (attack.state === 'failed') return [{ step: 3, code: 'examplesUnavailable' }];
  return [
    ...attackCodeWithoutExamples(design).map((o): Problem => ({ step: 3, code: 'attackCodeUnchecked', owner: o.owner, hook: o.hook })),
    ...checkAttackExamples(design, attack.data).filter((r) => !r.ok).map((r): Problem => ({ step: 3, code: 'exampleFails', owner: r.owner, attack: r.example.attack, level: r.example.level })),
  ];
}

const STEP_OF_FIELD: Record<string, StepNumber> = {
  schemaVersion: 1, edition: 1, className: 1, name: 1, concept: 1, source: 1,
  reference: 2,
  features: 3, spellcasting: 3, expandedSpells: 3, pacts: 3, invocations: 3, newSpells: 3, companionTemplates: 3,
};

/** The draft as it goes into the file: blank lines dropped, an empty concept left out. */
export function cleanDraft(draft: Draft): Draft {
  const { concept, ...rest } = draft;
  return {
    ...rest,
    ...(concept?.trim() ? { concept } : {}),
    features: draft.features.map((f) => ({ ...f, description: f.description.filter((l) => l.trim()) })),
  };
}

/** Everything that still stops the export, in step order. */
export function problems(draft: Draft): Problem[] {
  const d = cleanDraft(draft);
  const out: Problem[] = [];
  if (!d.name.trim()) out.push({ step: 1, code: 'nameMissing' });
  if (!d.source.name.trim()) out.push({ step: 1, code: 'sourceNameMissing' });
  if (!d.source.abbreviation.trim()) out.push({ step: 1, code: 'abbreviationMissing' });
  else if (!/^[A-Za-z0-9:]{1,12}$/.test(d.source.abbreviation.trim())) out.push({ step: 1, code: 'abbreviationInvalid' });
  if (!d.features.length) out.push({ step: 3, code: 'noFeatures' });
  const levels = [...new Set([...CLASS_FRAMES[d.className].subclassFeatureLevels, ...d.features.map((f) => f.level)])].sort((a, b) => a - b);
  for (const level of levels) {
    d.features
      .filter((f) => f.level === level)
      .forEach((f, position) => {
        if (!f.name.trim()) out.push({ step: 3, code: 'featureNameMissing', level, position: position + 1 });
        if (!f.description.length) out.push({ step: 3, code: 'featureTextMissing', level, feature: f.name.trim() });
      });
  }
  // Anything else the generator refuses, e.g. in parts this version of the wizard does not edit yet.
  const covered = (path: (string | number)[]) =>
    ['name', 'source'].includes(String(path[0])) ||
    (path[0] === 'features' && (path.length === 1 || path[2] === 'name' || path[2] === 'description'));
  const parsed = SubclassDesignSchema.safeParse(d);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      if (covered(issue.path)) continue;
      out.push({ step: STEP_OF_FIELD[String(issue.path[0])] ?? 3, code: 'other', where: issue.path.join(' › '), message: issue.message });
    }
  }
  return out.sort((a, b) => a.step - b.step);
}

export type ExportResult = { ok: true; fileName: string; content: string } | { ok: false; problems: Problem[] };

/** The MPMB script for the draft, with the design inside it so the wizard can reopen the file. */
export function exportScript(draft: Draft, today = new Date(), attack?: AttackDataState): ExportResult {
  const found = problems(draft);
  if (found.length) return { ok: false, problems: found };
  const design = SubclassDesignSchema.parse(cleanDraft(draft));
  const code = attack ? codeProblems(design, attack) : [];
  if (code.length) return { ok: false, problems: code };
  const fileName = `${CLASS_FRAMES[design.className].name} - ${design.name}.js`.replace(/[\\/:*?"<>|]/g, '_');
  return { ok: true, fileName, content: renderMpmb(design, today) };
}

export type OpenResult = { ok: true; draft: Draft } | { ok: false; reason: 'notFromWizard' | 'damaged'; detail?: string };

/** Reads a script the wizard exported earlier. */
export function openScript(text: string): OpenResult {
  if (!text.includes(`/* ${DESIGN_MARKER}`)) return { ok: false, reason: 'notFromWizard' };
  try {
    const design = readDesign(text.replace(/\r\n?/g, '\n'));
    if (!design) return { ok: false, reason: 'damaged' };
    return { ok: true, draft: { concept: '', ...design } };
  } catch (e) {
    return { ok: false, reason: 'damaged', detail: (e as Error).message };
  }
}

/** Saving in the browser, so the builder can pick up where they left off. Best effort: storage may be unavailable. */
const STORAGE_KEY = 'mpmb-subclass-wizard:draft';

export interface SavedWork {
  draft: Draft;
  step: StepNumber;
  savedAt: string;
}

export function saveWork(work: Omit<SavedWork, 'savedAt'>, storage: Storage | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify({ ...work, savedAt: new Date().toISOString() }));
  } catch {
    /* storage full or blocked: the exported file remains the way to keep work */
  }
}

export function loadWork(storage: Storage | undefined = globalThis.localStorage): SavedWork | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as SavedWork;
    if (!saved?.draft || saved.draft.schemaVersion !== 1 || !(saved.draft.className in CLASS_FRAMES)) return null;
    return { ...saved, step: STEPS.includes(saved.step) ? saved.step : 1 };
  } catch {
    return null;
  }
}

export function clearWork(storage: Storage | undefined = globalThis.localStorage): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    /* nothing to clear */
  }
}
