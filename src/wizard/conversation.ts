// The conversation per feature (step 3), in two phases (decided 3 December 2026):
// 1. talk: a short instruction; Claude asks about the rules and the intent until nothing is open.
// 2. convert: one call with the full design schema; Claude turns the conversation into the feature (and the
//    subclass parts it needs). The result is checked against the schema; on errors Claude gets them back, and
//    when Claude still misses something it asks, and the conversation goes on.
import { SubclassDesignSchema, type FeatureWizard, type SubclassDesign } from '../design.js';
import { CLASS_FRAMES } from '../classes.js';
import { cleanDraft, type Draft, type Feature } from './draft.js';
import schemaSource from '../design.ts?raw';

export type Turn = FeatureWizard['turns'][number];
export type Ask = (prompt: string) => Promise<string>;

/** What Claude gets to know about the subclass and the feature, besides the conversation. */
export interface FeatureContext {
  draft: Draft;
  /** The feature's position in draft.features. */
  index: number;
  /** The reference subclass's features at this level, as the sheet shows them; empty without a reference. */
  reference?: { name: string; features: { name: string; level: number; text: string }[] };
}

/** The subclass-level parts a feature can bring along. */
export const PART_KEYS = ['expandedSpells', 'spellcasting', 'pacts', 'invocations', 'newSpells', 'companionTemplates'] as const;
export type Parts = Partial<Pick<SubclassDesign, (typeof PART_KEYS)[number]>>;

const clsName = (d: Draft) => CLASS_FRAMES[d.className].name;

export function subclassLine(d: Draft): string {
  return `Class: ${clsName(d)}. Subclass: ${d.name || '(unnamed)'}.${d.concept?.trim() ? ` Concept: ${d.concept.trim()}` : ''}`;
}

/** The subclass's features, one line each, for context. */
export function featureLines(d: Draft, skip = -1): string[] {
  return d.features.filter((_, i) => i !== skip).map((o) => `- Level ${o.level}, ${o.name || '(unnamed)'}: ${o.description.filter((l) => l.trim()).join(' / ') || '(no text yet)'}`);
}

function contextLines(c: FeatureContext): string[] {
  const d = c.draft;
  const f = d.features[c.index];
  const others = d.features
    .filter((_, i) => i !== c.index)
    .map((o) => `- Level ${o.level}, ${o.name || '(unnamed)'}: ${o.description.filter((l) => l.trim()).join(' / ') || '(no text yet)'}`);
  return [
    `Class: ${clsName(d)}. Subclass: ${d.name || '(unnamed)'}.${d.concept?.trim() ? ` Concept: ${d.concept.trim()}` : ''}`,
    `The feature under discussion: level ${f.level}, "${f.name || '(unnamed)'}".`,
    ...(others.length ? ['Other features of this subclass so far:', ...others] : []),
    ...(c.reference
      ? [`The builder chose ${c.reference.name} as a reference. Its features up to this level:`, ...c.reference.features.map((r) => `- Level ${r.level}, ${r.name}: ${r.text || '(text composed per level on the sheet)'}`)]
      : []),
  ];
}

export function transcript(turns: Turn[]): string[] {
  return turns.map((t) => `${t.role === 'builder' ? 'Builder' : 'Claude'}: ${t.text}`);
}

/** Phase 1: the next turn of the conversation. */
export function talkPrompt(c: FeatureContext, turns: Turn[]): string {
  return [
    'You help someone design a homebrew subclass for D&D 5e (2014 rules), for MPMB\'s Character Record Sheet. The builder decides everything.',
    ...contextLines(c),
    '',
    'The conversation about this feature so far:',
    '<<<',
    ...transcript(turns),
    '>>>',
    '',
    'Your part in this conversation:',
    '- Find out exactly what the feature does under the 2014 rules. Ask about what the rules need and the builder left open, such as the action it takes, range, area, targets, duration, concentration, saving throw (ability and DC), attack roll, damage (dice and type), uses and when they come back, and how it grows with level.',
    '- When something does not work under the rules or contradicts another feature, say so and give concrete advice to fix it. Leave balance out: the review screen covers it.',
    '- Add no ideas of your own beyond fixing such problems, unless the builder asks for them.',
    '- Ask one question at a time, in the language the builder writes in.',
    '- When nothing is open, sum up in two or three sentences, in the builder\'s language, what the feature does, and mark the conversation ready.',
    '',
    'Answer with JSON only, no other text: {"reply": "...", "ready": false}',
  ].join('\n');
}

export interface TalkAnswer {
  reply: string;
  ready: boolean;
}

export const jsonIn = (text: string): unknown => {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
};

export function parseTalk(text: string): TalkAnswer | null {
  const v = jsonIn(text) as Partial<TalkAnswer> | undefined;
  if (!v || typeof v.reply !== 'string' || !v.reply.trim()) return null;
  return { reply: v.reply.trim(), ready: v.ready === true };
}

/** The schema as Claude reads it: the source of the design schema, without the import lines. */
export const SCHEMA_TEXT = schemaSource.replace(/^import .*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

/** Phase 2: turn the conversation into the feature and the parts it needs. */
export function convertPrompt(c: FeatureContext, turns: Turn[], previous?: { answer: string; problems: string[] }): string {
  const f = c.draft.features[c.index];
  const current = { ...f, wizard: undefined };
  const parts = Object.fromEntries(PART_KEYS.filter((k) => c.draft[k] !== undefined).map((k) => [k, c.draft[k]]));
  return [
    'You turn a conversation about one feature of a homebrew D&D 5e (2014) subclass into the design the wizard generates an MPMB script from.',
    ...contextLines(c),
    '',
    'The conversation:',
    '<<<',
    ...transcript(turns),
    '>>>',
    '',
    'The feature as it is now (JSON):',
    JSON.stringify(current),
    ...(Object.keys(parts).length ? ['The subclass parts so far (JSON):', JSON.stringify(parts)] : []),
    '',
    'The design schema (TypeScript with zod; the comments explain each field and when to use it):',
    '<<<',
    SCHEMA_TEXT,
    '>>>',
    '',
    'Produce the feature as JSON that fits FeatureSchema:',
    `- name "${f.name}" and level ${f.level} stay as they are; leave out "wizard".`,
    '- description: the sheet lines in English, first person ("I can ..."), short, one rule per line, the way MPMB\'s own features read. Keep exactly the mechanics of the conversation.',
    '- Use the ready-made fields (mechanics with its attack and spell effects, items, creatures, choices, spells, and so on) for everything the sheet can automate. Use own code only where no ready-made field fits; for attack code (atkAdd, atkCalc) add examples that show what it does.',
    '- What the feature needs at subclass level (new spells, pacts, invocations, companion templates, expanded spell list, spellcasting) goes in "parts", with the full content of each part you add or change; parts with the same name replace the ones there.',
    '- If something the schema needs is still unknown, do not guess: ask it in "questions", in the builder\'s language, and set "feature" to null.',
    ...(previous
      ? ['', 'Your previous answer did not fit the schema:', previous.answer, 'These are the problems:', ...previous.problems.map((p) => `- ${p}`), 'Answer again with the whole corrected JSON.']
      : []),
    '',
    'Answer with JSON only, no other text: {"feature": {...} or null, "parts": {...}, "questions": []}',
  ].join('\n');
}

export type ConvertOutcome =
  | { kind: 'done'; draft: Draft; feature: Feature; partsChanged: (typeof PART_KEYS)[number][]; parts: Parts }
  | { kind: 'questions'; questions: string[] }
  | { kind: 'failed'; problems: string[] };

/** Merges a part list: an entry with the same name replaces the one there, new entries are added. */
export function mergeByName<T extends { name: string }>(old: T[] | undefined, add: T[]): T[] {
  const out = [...(old ?? [])];
  for (const a of add) {
    const i = out.findIndex((o) => o.name.toLowerCase() === a.name.toLowerCase());
    if (i === -1) out.push(a);
    else out[i] = a;
  }
  return out;
}

/** The draft with the converted feature and its parts in place; the feature keeps its conversation. */
export function applyConversion(c: FeatureContext, feature: Feature, parts: Parts): Draft {
  const d = c.draft;
  const wizard = d.features[c.index].wizard;
  const next: Draft = { ...d, features: d.features.map((f, i) => (i === c.index ? { ...feature, wizard: { turns: wizard?.turns ?? [], convertedText: feature.description, confirmed: false } } : f)) };
  if (parts.expandedSpells) next.expandedSpells = parts.expandedSpells;
  if (parts.spellcasting) next.spellcasting = parts.spellcasting;
  if (parts.pacts) next.pacts = mergeByName(d.pacts, parts.pacts);
  if (parts.invocations) next.invocations = mergeByName(d.invocations, parts.invocations);
  if (parts.newSpells) next.newSpells = mergeByName(d.newSpells, parts.newSpells);
  if (parts.companionTemplates) next.companionTemplates = mergeByName(d.companionTemplates, parts.companionTemplates);
  return next;
}

/** The schema's problems with this feature and the parts; problems elsewhere in an unfinished draft do not count. */
export function conversionProblems(draft: Draft, index: number): string[] {
  const parsed = SubclassDesignSchema.safeParse(cleanDraft(draft));
  if (parsed.success) return [];
  const ours = (path: (string | number)[]) => (path[0] === 'features' && path[1] === index) || (PART_KEYS as readonly string[]).includes(String(path[0]));
  return parsed.error.issues.filter((i) => ours(i.path)).map((i) => `${i.path.join('.')}: ${i.message}`);
}

/**
 * Phase 2 with its checks: asks for the conversion, checks it against the schema and gives Claude the problems
 * back, at most `tries` times in all.
 */
export async function convert(c: FeatureContext, turns: Turn[], ask: Ask, tries = 3): Promise<ConvertOutcome> {
  let previous: { answer: string; problems: string[] } | undefined;
  for (let n = 0; n < tries; n++) {
    const answer = await ask(convertPrompt(c, turns, previous));
    const v = jsonIn(answer) as { feature?: unknown; parts?: unknown; questions?: unknown } | undefined;
    if (!v) {
      previous = { answer: answer.slice(0, 4000), problems: ['the answer is not the JSON asked for'] };
      continue;
    }
    const questions = Array.isArray(v.questions) ? v.questions.filter((q): q is string => typeof q === 'string' && !!q.trim()).map((q) => q.trim()) : [];
    if (!v.feature) {
      if (questions.length) return { kind: 'questions', questions };
      previous = { answer: answer.slice(0, 4000), problems: ['"feature" is missing, and there are no questions'] };
      continue;
    }
    const parts: Parts = {};
    if (v.parts && typeof v.parts === 'object') for (const k of PART_KEYS) if ((v.parts as Record<string, unknown>)[k] !== undefined) (parts as Record<string, unknown>)[k] = (v.parts as Record<string, unknown>)[k];
    const f = c.draft.features[c.index];
    const feature = { ...(v.feature as Feature), name: f.name, level: f.level };
    const draft = applyConversion(c, feature, parts);
    const problems = conversionProblems(draft, c.index);
    if (!problems.length) {
      const parsed = SubclassDesignSchema.safeParse(cleanDraft(draft));
      // Take the schema's own reading of the feature (defaults filled in) when the whole draft already passes
      const checked = parsed.success ? { ...draft, features: draft.features.map((x, i) => (i === c.index ? { ...parsed.data.features[i], wizard: x.wizard } : x)) } : draft;
      return { kind: 'done', draft: checked, feature: checked.features[c.index], partsChanged: PART_KEYS.filter((k) => parts[k] !== undefined), parts };
    }
    previous = { answer: JSON.stringify({ feature: v.feature, parts: v.parts }).slice(0, 12000), problems };
  }
  return { kind: 'failed', problems: previous?.problems ?? [] };
}

/** After the builder edited sheet lines: does the text still say what the sheet does? */
export function checkPromptFor(intro: string[], description: string[], automation: unknown, turns: Turn[]): string {
  return [
    'A builder of a homebrew D&D 5e (2014) subclass edited the sheet text of a part of it. Compare the text with what the sheet automates for it.',
    ...intro,
    '',
    'The sheet text now:',
    ...description,
    '',
    'What the sheet automates (JSON from the design schema):',
    JSON.stringify(automation),
    '',
    'List each place where the text and the automation disagree (a number, die, range, duration, use, recovery, action, damage type, condition and so on), in the language of the conversation below. Wording and style do not count.',
    'The conversation, for the language:',
    ...transcript(turns.slice(-2)),
    '',
    'Answer with JSON only, no other text: {"differences": ["..."]}; an empty list when they agree.',
  ].join('\n');
}

export function checkTextPrompt(c: FeatureContext): string {
  const { wizard, description, ...automation } = c.draft.features[c.index];
  return checkPromptFor(contextLines(c), description, automation, wizard?.turns ?? []);
}

export function parseCheck(text: string): string[] | null {
  const v = jsonIn(text) as { differences?: unknown } | undefined;
  if (!v || !Array.isArray(v.differences)) return null;
  return v.differences.filter((d): d is string => typeof d === 'string' && !!d.trim()).map((d) => d.trim());
}

/** The builder edited the sheet lines since the last conversion. */
export const textEdited = (f: Feature) => !!f.wizard?.convertedText && JSON.stringify(f.description.filter((l) => l.trim())) !== JSON.stringify(f.wizard.convertedText);
