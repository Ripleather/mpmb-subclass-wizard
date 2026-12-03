// The results of the checks of own attack code, for the review screens.
import { SubclassDesignSchema } from '../design.js';
import { attackCodeWithoutExamples, checkAttackExamples, hasAttackCode, type ExampleResult } from '../calc/examples.js';
import { cleanDraft, type AttackDataState, type Draft } from './draft.js';

export type ExamplesView = { state: 'ready'; results: ExampleResult[]; unchecked: { owner: string; hook: string }[] } | { state: 'loading' } | { state: 'failed' } | { state: 'error'; message: string };

/** Checks every example in the draft; null when it has no own attack code. */
export function examplesFor(draft: Draft, attack: AttackDataState): ExamplesView | null {
  const parsed = SubclassDesignSchema.safeParse(cleanDraft(draft));
  // an unfinished draft is checked as it is, as far as it goes
  const design = parsed.success ? parsed.data : cleanDraft(draft);
  try {
    if (!hasAttackCode(design)) return null;
    if (attack.state !== 'ready') return attack;
    return { state: 'ready', results: checkAttackExamples(design, attack.data), unchecked: attackCodeWithoutExamples(design) };
  } catch (e) {
    return { state: 'error', message: (e as Error).message };
  }
}

/** The part of the results that belongs to a feature (with its options) or a part, by its name. */
export function examplesOf(view: ExamplesView | null, name: string): ExamplesView | null {
  if (!view || view.state !== 'ready') return view;
  const ours = (owner: string) => owner === name || owner.startsWith(`${name}: `);
  const results = view.results.filter((r) => ours(r.owner));
  const unchecked = view.unchecked.filter((u) => ours(u.owner));
  return results.length || unchecked.length ? { state: 'ready', results, unchecked } : null;
}
