// The subclass parts that are not a feature (decided 3 December 2026): a feature's conversation makes what that
// feature needs, and a separate block in step 3 holds the parts, each with a conversation of its own, in the same two
// phases as a feature. The block keeps track of which feature a part came from, so nothing arises twice.
import { CLASS_FRAMES, type ClassFrame } from '../classes.js';
import type { FeatureWizard } from '../design.js';
import type { Draft } from './draft.js';
import { conversionProblems, featureLines, jsonIn, mergeByName, SCHEMA_TEXT, subclassLine, transcript, type Ask, type Turn } from './conversation.js';

export type PartKind = 'expandedSpells' | 'spellcasting' | 'pacts' | 'invocations' | 'newSpells' | 'companionTemplates';
export type ListKind = 'pacts' | 'invocations' | 'newSpells' | 'companionTemplates';
export const LIST_KINDS: ListKind[] = ['pacts', 'invocations', 'newSpells', 'companionTemplates'];
export const isList = (k: PartKind): k is ListKind => (LIST_KINDS as PartKind[]).includes(k);
export type PartWizard = FeatureWizard & { origin?: string };

/** The parts a subclass of this class can have. */
export function partKindsFor(className: Draft['className']): PartKind[] {
  const frame: ClassFrame = CLASS_FRAMES[className];
  return [
    ...(frame.spellcaster ? (['expandedSpells'] as const) : (['spellcasting'] as const)),
    ...(className === 'warlock' ? (['pacts', 'invocations'] as const) : []),
    'newSpells',
    'companionTemplates',
  ];
}

/** The key of a part's notes: the kind, and for a list the item's name in lowercase. */
export const partKey = (kind: PartKind, name?: string) => (isList(kind) && name ? `${kind}:${name.toLowerCase()}` : kind);

export function partValue(d: Draft, kind: PartKind, name?: string): unknown {
  if (!isList(kind)) return d[kind];
  return name ? (d[kind] as { name: string }[] | undefined)?.find((x) => x.name.toLowerCase() === name.toLowerCase()) : undefined;
}

export const partNotes = (d: Draft, kind: PartKind, name?: string): PartWizard | undefined => d.wizardParts?.[partKey(kind, name)];

export function withPartNotes(d: Draft, key: string, notes: PartWizard | undefined): Draft {
  const all = { ...(d.wizardParts ?? {}) };
  if (notes) all[key] = notes;
  else delete all[key];
  return { ...d, wizardParts: all };
}

/** What a part is, in the prompts. */
const WHAT: Record<PartKind, string> = {
  expandedSpells: "the subclass's expanded spell list (spells added to the class's list, like a patron's or domain's spells)",
  spellcasting: 'spellcasting for this subclass of a class without spellcasting of its own',
  pacts: 'a new pact boon',
  invocations: 'a new eldritch invocation',
  newSpells: 'a new spell that is in no book yet',
  companionTemplates: 'companion rules the player applies to a creature of their choice',
};

function contextLines(d: Draft, kind: PartKind, name: string | undefined, reference?: { name: string }): string[] {
  const notes = partNotes(d, kind, name);
  return [
    subclassLine(d),
    `The part under discussion: ${WHAT[kind]}${name ? `, now named "${name}"` : ' (new)'}.`,
    ...(notes?.origin ? [`It came from the conversation about the feature "${notes.origin}".`] : []),
    ...(d.features.length ? ['The features of this subclass:', ...featureLines(d)] : []),
    ...(reference ? [`The builder chose ${reference.name} as a reference subclass.`] : []),
  ];
}

/** Phase 1 for a part: the next turn of its conversation. */
export function talkPartPrompt(d: Draft, kind: PartKind, name: string | undefined, turns: Turn[], reference?: { name: string }): string {
  return [
    "You help someone design a homebrew subclass for D&D 5e (2014 rules), for MPMB's Character Record Sheet. The builder decides everything.",
    ...contextLines(d, kind, name, reference),
    ...(partValue(d, kind, name) !== undefined ? ['As it is now (JSON):', JSON.stringify(partValue(d, kind, name))] : []),
    '',
    'The conversation about this part so far:',
    '<<<',
    ...transcript(turns),
    '>>>',
    '',
    'Your part in this conversation:',
    '- Find out exactly what the builder wants under the 2014 rules, and ask about what the rules need and the builder left open.',
    '- When something does not work under the rules or contradicts a feature, say so and give concrete advice to fix it. Leave balance out.',
    '- Add no ideas of your own beyond fixing such problems, unless the builder asks for them.',
    '- Ask one question at a time, in the language the builder writes in.',
    "- When nothing is open, sum up in two or three sentences, in the builder's language, what you will set up, and mark the conversation ready.",
    '',
    'Answer with JSON only, no other text: {"reply": "...", "ready": false}',
  ].join('\n');
}

const SHAPE: Record<PartKind, string> = {
  expandedSpells: 'an array of spell names as the sheet knows them (lowercase), as in expandedSpells',
  spellcasting: 'an object that fits SpellcastingSchema',
  pacts: 'one object that fits PactSchema',
  invocations: 'one object that fits InvocationSchema',
  newSpells: 'one object that fits NewSpellSchema',
  companionTemplates: 'one object that fits CompanionTemplateSchema',
};

/** Phase 2 for a part: turn the conversation into the part. */
export function convertPartPrompt(d: Draft, kind: PartKind, name: string | undefined, turns: Turn[], previous?: { answer: string; problems: string[] }): string {
  return [
    'You turn a conversation about one part of a homebrew D&D 5e (2014) subclass into the design the wizard generates an MPMB script from.',
    ...contextLines(d, kind, name),
    '',
    'The conversation:',
    '<<<',
    ...transcript(turns),
    '>>>',
    ...(partValue(d, kind, name) !== undefined ? ['', 'The part as it is now (JSON):', JSON.stringify(partValue(d, kind, name))] : []),
    '',
    'The design schema (TypeScript with zod; the comments explain each field and when to use it):',
    '<<<',
    SCHEMA_TEXT,
    '>>>',
    '',
    `Produce the part as ${SHAPE[kind]}:`,
    '- Sheet text in English, the way MPMB\'s own content reads. Keep exactly the mechanics of the conversation.',
    '- Use the ready-made fields for everything the sheet can automate; own code only where none fits, with examples for attack code (atkAdd, atkCalc).',
    '- If something the schema needs is still unknown, do not guess: ask it in "questions", in the builder\'s language, and set "part" to null.',
    ...(previous ? ['', 'Your previous answer did not fit the schema:', previous.answer, 'These are the problems:', ...previous.problems.map((p) => `- ${p}`), 'Answer again with the whole corrected JSON.'] : []),
    '',
    'Answer with JSON only, no other text: {"part": ... or null, "questions": []}',
  ].join('\n');
}

export type PartOutcome = { kind: 'done'; draft: Draft; name?: string } | { kind: 'questions'; questions: string[] } | { kind: 'failed'; problems: string[] };

/** The draft with the converted part in place; for a list, a renamed item replaces the one it was. */
export function applyPart(d: Draft, kind: PartKind, name: string | undefined, value: unknown): { draft: Draft; name?: string } {
  if (!isList(kind)) return { draft: { ...d, [kind]: value } as Draft, name: undefined };
  const item = value as { name: string };
  let list = ((d[kind] as { name: string }[] | undefined) ?? []).filter((x) => !name || x.name.toLowerCase() !== name.toLowerCase() || x.name.toLowerCase() === item.name.toLowerCase());
  list = mergeByName(list, [item]);
  let next = { ...d, [kind]: list } as Draft;
  // a renamed item takes its notes along
  if (name && name.toLowerCase() !== item.name.toLowerCase()) {
    const notes = partNotes(d, kind, name);
    next = withPartNotes(withPartNotes(next, partKey(kind, name), undefined), partKey(kind, item.name), notes);
  }
  return { draft: next, name: item.name };
}

/** Phase 2 with its checks, as for a feature: at most `tries` calls. */
export async function convertPart(d: Draft, kind: PartKind, name: string | undefined, turns: Turn[], ask: Ask, tries = 3): Promise<PartOutcome> {
  let previous: { answer: string; problems: string[] } | undefined;
  for (let n = 0; n < tries; n++) {
    const answer = await ask(convertPartPrompt(d, kind, name, turns, previous));
    const v = jsonIn(answer) as { part?: unknown; questions?: unknown } | undefined;
    if (!v) {
      previous = { answer: answer.slice(0, 4000), problems: ['the answer is not the JSON asked for'] };
      continue;
    }
    const questions = Array.isArray(v.questions) ? v.questions.filter((q): q is string => typeof q === 'string' && !!q.trim()).map((q) => q.trim()) : [];
    const bad = !v.part || (isList(kind) && (typeof v.part !== 'object' || typeof (v.part as { name?: unknown }).name !== 'string'));
    if (bad) {
      if (questions.length && !v.part) return { kind: 'questions', questions };
      previous = { answer: answer.slice(0, 4000), problems: [isList(kind) ? '"part" must be one object with a name' : '"part" is missing, and there are no questions'] };
      continue;
    }
    const applied = applyPart(d, kind, name, v.part);
    // only the problems of this part (for a list, of this item) count
    const at = isList(kind) ? `${kind}.${((applied.draft[kind] as { name: string }[]) ?? []).findIndex((x) => x.name === applied.name)}` : kind;
    const problems = conversionProblems(applied.draft, -1).filter((p) => p.startsWith(`${at}.`) || p.startsWith(`${at}:`));
    if (!problems.length) {
      const key = partKey(kind, applied.name);
      const old = partNotes(applied.draft, kind, applied.name);
      const text = descriptionOf(applied.draft, kind, applied.name);
      return { kind: 'done', draft: withPartNotes(applied.draft, key, { ...old, turns, convertedText: text, confirmed: false }), name: applied.name };
    }
    previous = { answer: JSON.stringify(v.part).slice(0, 12000), problems };
  }
  return { kind: 'failed', problems: previous?.problems ?? [] };
}

/** The sheet lines of a part the builder can edit directly (pacts and invocations); undefined for the others. */
export function descriptionOf(d: Draft, kind: PartKind, name?: string): string[] | undefined {
  if (kind !== 'pacts' && kind !== 'invocations') return undefined;
  return (partValue(d, kind, name) as { description?: string[] } | undefined)?.description;
}

/** Records which feature the parts from its conversation came from, keeping a part's own notes. */
export function recordOrigin(d: Draft, featureName: string, parts: Partial<Record<PartKind, unknown>>): Draft {
  let next = d;
  for (const kind of Object.keys(parts) as PartKind[]) {
    const v = parts[kind];
    const names = isList(kind) ? ((v as { name: string }[]) ?? []).map((x) => x.name) : [undefined];
    for (const n of names) {
      const key = partKey(kind, n);
      const old = next.wizardParts?.[key];
      next = withPartNotes(next, key, { turns: old?.turns ?? [], ...old, origin: old?.origin ?? featureName });
    }
  }
  return next;
}
