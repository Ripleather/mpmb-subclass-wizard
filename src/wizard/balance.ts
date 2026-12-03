// Balance feedback (decided 1 and 3 December 2026). Unasked and never binding; Claude only says something when it is
// sure. The measure is the middle of published WotC material (2014) at the same level, across all classes, judged on
// what the character can do at that level as a whole. Per assessment, Claude first picks 6 to 10 comparable published
// subclasses (always with the builder's reference) and then gets their real sheet text.
// When the builder confirms a feature, its level and every level above it are assessed again; one assessment over
// levels 1 to 20 comes before the download.
import { CLASS_FRAMES } from '../classes.js';
import type { OfficialSubclass } from './official.js';
import { jsonIn, subclassLine } from './conversation.js';
import type { Lang } from './describe.js';
import type { Draft } from './draft.js';
import type { Ask } from './conversation.js';


/** The feedback for one class level, and what it was based on, so it goes when that changes. */
export type LevelFeedback = NonNullable<Draft['wizardBalance']>[number];

const LANG_NAME: Record<Lang, string> = { nl: 'Dutch', en: 'English' };

/** The levels that are assessed from a level on: those where the subclass has a feature. */
export function levelsFrom(d: Draft, from: number): number[] {
  return [...new Set(d.features.map((f) => f.level))].filter((l) => l >= from).sort((a, b) => a - b);
}

/** What the subclass gives up to a level, as text: the basis of an assessment, and its fingerprint. */
export function basisUpTo(d: Draft, level: number): string {
  const lines: string[] = [];
  for (const f of [...d.features].filter((x) => x.level <= level).sort((a, b) => a.level - b.level)) {
    const { wizard, ...rest } = f;
    void wizard;
    lines.push(`Level ${f.level}, ${f.name}: ${f.description.filter((l) => l.trim()).join(' / ')}`, `  automation: ${JSON.stringify({ ...rest, name: undefined, level: undefined, description: undefined })}`);
  }
  const parts = { expandedSpells: d.expandedSpells, spellcasting: d.spellcasting, pacts: d.pacts, invocations: d.invocations, newSpells: d.newSpells, companionTemplates: d.companionTemplates };
  lines.push(`Subclass parts: ${JSON.stringify(parts)}`);
  return lines.join('\n');
}

/** A short fingerprint of a text (53-bit, cyrb53), so the design need not carry the whole basis. */
export function fingerprint(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const basisOf = (d: Draft, level: number) => fingerprint(basisUpTo(d, level));

/** Feedback whose basis no longer matches the design is out of date and is not shown. */
export const isCurrent = (d: Draft, fb: LevelFeedback) => basisOf(d, fb.level) === fb.basis;

const subclassLabel = (s: OfficialSubclass) => `${s.classLabel}: ${s.name} (${s.source})`;

/** Step 1: pick comparable published subclasses. */
export function selectPrompt(d: Draft, levels: number[], official: OfficialSubclass[], reference?: OfficialSubclass): string {
  return [
    'You help judge the balance of a homebrew D&D 5e (2014) subclass against published WotC material.',
    subclassLine(d),
    `Levels to judge: ${levels.join(', ')}.`,
    'What the subclass gives (sheet text and automation):',
    basisUpTo(d, 20),
    '',
    'Published subclasses available for comparison:',
    ...official.map(subclassLabel),
    '',
    `Pick 6 to 10 of them that compare best with this subclass at these levels: similar role, kind of power or resources, across classes, not only the same class.${reference ? ` Always include the builder's reference: ${subclassLabel(reference)}.` : ''}`,
    'Answer with JSON only, no other text: {"subclasses": ["<exactly as listed>", ...]}',
  ].join('\n');
}

export function parseSelection(text: string, official: OfficialSubclass[], reference?: OfficialSubclass): OfficialSubclass[] {
  const v = jsonIn(text) as { subclasses?: unknown } | undefined;
  const names = Array.isArray(v?.subclasses) ? (v!.subclasses as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  const picked = official.filter((s) => names.includes(subclassLabel(s)));
  if (reference && !picked.some((s) => s.key === reference.key)) picked.unshift(reference);
  return picked.slice(0, 11);
}

/** Step 2: assess the levels with the real sheet text of the selection. */
export function assessPrompt(d: Draft, levels: number[], selection: OfficialSubclass[], lang: Lang): string {
  const cls = CLASS_FRAMES[d.className].name;
  return [
    'You judge the balance of a homebrew D&D 5e (2014) subclass. Your feedback is unasked and never binding: the builder decides.',
    subclassLine(d),
    '',
    'What the subclass gives (sheet text and what the sheet automates):',
    basisUpTo(d, 20),
    '',
    'The published subclasses to compare with, as the sheet shows their features:',
    ...selection.flatMap((s) => [subclassLabel(s), ...s.features.map((f) => `  Level ${f.level}, ${f.name}: ${f.perLevel ? '(text composed per level on the sheet; use what you know of it)' : f.text.replace(/\n/g, ' / ')}`)]),
    '',
    `Judge each of these class levels: ${levels.join(', ')}. At each level, judge what a ${cls} with this subclass can do as a whole: the class's own features plus all subclass features up to that level, and how they work together.`,
    '- Weigh together: damage per round, cost (spell slots, uses, short or long rest), conditions, action type, concentration, reliability, scaling, and the breadth of what the character can do otherwise.',
    '- The measure is the usual middle of published WotC material (2014 rules) at the same level, across classes; Unearthed Arcana does not count. Classes differ from each other, so compare the whole character, not the class alone. Name an outlier as such (like Twilight Domain) when you compare with one.',
    '- The middle levels deserve extra attention: around level 5 classes make their big jump, and subclass features at level 6 and 7 come on top of that.',
    '- Report clearly too strong and clearly too weak, each with a concrete comparison with published material and concrete advice. Otherwise the verdict is "fine".',
    '- Only say something when you are sure it is right. When you are not sure, the verdict is "fine".',
    `- Write feedback, comparisons and advice in ${LANG_NAME[lang]}.`,
    '',
    'Answer with JSON only, no other text: {"levels": [{"level": 6, "verdict": "too strong" | "too weak" | "fine", "feedback": "...", "comparisons": ["..."], "advice": "..."}]}',
  ].join('\n');
}

export function parseAssessment(text: string, levels: number[], d: Draft): LevelFeedback[] | null {
  const v = jsonIn(text) as { levels?: unknown } | undefined;
  if (!v || !Array.isArray(v.levels)) return null;
  const out: LevelFeedback[] = [];
  for (const x of v.levels as Record<string, unknown>[]) {
    const level = Number(x.level);
    const verdict = x.verdict === 'too strong' || x.verdict === 'too weak' ? x.verdict : 'fine';
    if (!levels.includes(level) || out.some((o) => o.level === level)) continue;
    out.push({
      level,
      verdict,
      feedback: verdict === 'fine' ? '' : String(x.feedback ?? '').trim(),
      comparisons: verdict === 'fine' || !Array.isArray(x.comparisons) ? [] : (x.comparisons as unknown[]).map(String).filter((c) => c.trim()),
      advice: verdict === 'fine' ? '' : String(x.advice ?? '').trim(),
      basis: basisOf(d, level),
    });
  }
  // a level Claude left out counts as fine: there was nothing it was sure of
  for (const level of levels) if (!out.some((o) => o.level === level)) out.push({ level, verdict: 'fine', feedback: '', comparisons: [], advice: '', basis: basisOf(d, level) });
  return out.sort((a, b) => a.level - b.level);
}

export type AssessOutcome = { kind: 'done'; feedback: LevelFeedback[]; selection: string[] } | { kind: 'failed' };

/** One assessment: selection, then the judgement of the levels from `from` on. */
export async function assess(d: Draft, from: number, official: OfficialSubclass[], reference: OfficialSubclass | undefined, lang: Lang, ask: Ask): Promise<AssessOutcome> {
  const levels = levelsFrom(d, from);
  if (!levels.length) return { kind: 'done', feedback: [], selection: [] };
  const selection = parseSelection(await ask(selectPrompt(d, levels, official, reference)), official, reference);
  if (!selection.length) return { kind: 'failed' };
  const feedback = parseAssessment(await ask(assessPrompt(d, levels, selection, lang)), levels, d);
  return feedback ? { kind: 'done', feedback, selection: selection.map(subclassLabel) } : { kind: 'failed' };
}

/** The draft with new feedback for these levels; feedback for other levels stays. */
export function withFeedback(d: Draft, feedback: LevelFeedback[]): Draft {
  const keep = (d.wizardBalance ?? []).filter((f) => !feedback.some((n) => n.level === f.level));
  return { ...d, wizardBalance: [...keep, ...feedback].sort((a, b) => a.level - b.level) };
}

/** The current feedback for a level, if any. */
export function feedbackAt(d: Draft, level: number): LevelFeedback | undefined {
  const fb = d.wizardBalance?.find((f) => f.level === level);
  return fb && isCurrent(d, fb) ? fb : undefined;
}

/** All levels with a feature have current feedback: the check over levels 1 to 20 is done for this design. */
export const fullyAssessed = (d: Draft) => levelsFrom(d, 1).every((l) => !!feedbackAt(d, l));

