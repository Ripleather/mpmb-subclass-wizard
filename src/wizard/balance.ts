// Balance feedback (decided 1 to 3 December 2026). Unasked and never binding; Claude only speaks when sure.
// - After the builder confirms a feature, Claude judges the level of that feature and every level above it again;
//   lower levels do not change. Feedback whose basis changed has lapsed.
// - Before the download, one check of the whole progression.
// - Per check, first a short call in which Claude picks 6 to 10 published subclasses that compare best, across
//   classes and always with the builder's reference; then the check itself, with their real sheet text.
// - The yardstick is the common middle of published WotC material (2014 rules) at the same level, judged on the
//   whole of what the character can do; Claude names the outliers it leaves out.
import { BalanceFindingSchema, type BalanceCheck, type BalanceFinding } from '../design.js';
import { CLASS_FRAMES } from '../classes.js';
import { fingerprint } from '../approval.js';
import { jsonIn, PART_KEYS, type Ask } from './conversation.js';
import { describeFeature } from './describe.js';
import type { Draft, Feature } from './draft.js';
import type { OfficialSubclass } from './official.js';

export type { BalanceCheck, BalanceFinding };
export type BalanceLang = 'nl' | 'en';

/** Every published book is equally valid material (Niels, 21 December 2026). */
const BOOKS = "Every published book counts the same: the Player's Handbook, Xanathar's Guide to Everything, Tasha's Cauldron of Everything and the others are all good, official material. The book a subclass comes from is never a reason to call it an outlier, to trust it less, or to remark on it; only what the subclass itself does at a level counts.";
const MIN_COMPARE = 6;
const MAX_COMPARE = 10;

const sheetContent = (f: Feature) => {
  const { wizard: _notes, book: _book, ...content } = f;
  return { ...content, description: f.description.filter((l) => l.trim()) };
};
const partsOf = (d: Draft) => Object.fromEntries(PART_KEYS.filter((k) => d[k] !== undefined).map((k) => [k, d[k]]));

/** Everything the character has from the subclass up to a level: when this changes, a check of that level has lapsed. */
export function basisAt(d: Draft, level: number): string {
  return fingerprint({ className: d.className, features: d.features.filter((f) => f.level <= level).map(sheetContent), parts: partsOf(d) });
}
export const basisWhole = (d: Draft) => basisAt(d, 20);

/** The levels with features, from a level on. */
export function levelsFrom(d: Draft, from: number): number[] {
  return [...new Set(d.features.map((f) => f.level))].filter((l) => l >= from).sort((a, b) => a - b);
}

/** The check of a level, when it still holds for the design as it is now. */
export function checkAt(d: Draft, level: number): BalanceCheck | undefined {
  const c = d.balance?.levels?.[String(level)];
  return c && c.basis === basisAt(d, level) ? c : undefined;
}
export function wholeCheck(d: Draft): BalanceCheck | undefined {
  const c = d.balance?.whole;
  return c && c.basis === basisWhole(d) ? c : undefined;
}

function ownLines(d: Draft): string[] {
  const out: string[] = [];
  for (const f of [...d.features].sort((a, b) => a.level - b.level)) {
    out.push(`Level ${f.level}, ${f.name || '(unnamed)'}${f.wizard?.confirmed ? '' : ' (not confirmed by the builder yet)'}:`);
    for (const l of f.description.filter((x) => x.trim())) out.push(`  ${l}`);
    for (const c of f.choices ?? []) out.push(`  Option ${c.name}: ${c.description.join(' / ')}`);
    for (const o of f.extraChoices?.options ?? []) out.push(`  ${f.extraChoices!.name} ${o.name}${o.level ? ` (from level ${o.level})` : ''}: ${o.description.join(' / ')}`);
    let auto: string[] = [];
    try {
      auto = describeFeature(f, 'en');
    } catch {
      /* an unfinished feature: its text is enough */
    }
    for (const a of auto) out.push(`  [the sheet does] ${a}`);
  }
  const parts = partsOf(d);
  if (Object.keys(parts).length) out.push('Other parts of the subclass (JSON from the design):', JSON.stringify(parts, (k, v) => (k === 'book' ? undefined : v)));
  return out;
}

const intro = (d: Draft) => `Class: ${CLASS_FRAMES[d.className].name}. Subclass: ${d.name || '(unnamed)'}.${d.concept?.trim() ? ` Concept: ${d.concept.trim()}` : ''}`;
// The book is left out on purpose: every published book counts the same, and naming it invites remarks about the book.
const label = (s: OfficialSubclass) => `${s.name} (${s.classLabel})`;

/** Step 1 of a check: Claude picks the published subclasses that compare best. */
export function selectPrompt(d: Draft, official: OfficialSubclass[]): string {
  return [
    'A builder designs a homebrew subclass for D&D 5e (2014 rules). You are about to judge its balance against published material. First pick what to compare it with.',
    intro(d),
    'The subclass so far:',
    ...ownLines(d),
    '',
    ...(d.reference ? [`The builder chose ${d.reference.name} as a reference (key "${d.reference.key}"); it is always part of the comparison.`, ''] : []),
    'The published subclasses, one per line as key | name | class:',
    ...official.map((s) => `${s.key} | ${s.name} | ${s.classLabel}`),
    '',
    `Pick ${MIN_COMPARE} to ${MAX_COMPARE} of them that compare best with this subclass in what the character does with it (its role, how it deals damage or helps, what it costs), across classes: do not stay within the ${CLASS_FRAMES[d.className].name}.`,
    'Published subclasses that are well known to be clearly above or below the common middle (such as the Twilight Domain) are outliers: do not pick them, and list the ones that would otherwise have compared well under "outliers".',
    BOOKS,
    '',
    'Answer with JSON only, no other text: {"keys": ["..."], "outliers": ["..."]}',
  ].join('\n');
}

export interface Selection {
  subclasses: OfficialSubclass[];
  outliers: string[];
}

/** The picked subclasses that exist, with the reference always among them; null when the answer is unusable. */
export function parseSelection(text: string, d: Draft, official: OfficialSubclass[]): Selection | null {
  const v = jsonIn(text) as { keys?: unknown; outliers?: unknown } | undefined;
  if (!v || !Array.isArray(v.keys)) return null;
  const byKey = new Map(official.map((s) => [s.key.toLowerCase(), s]));
  const outlierKeys = new Set<string>();
  const outliers: string[] = [];
  for (const o of Array.isArray(v.outliers) ? v.outliers : []) {
    if (typeof o !== 'string' || !o.trim()) continue;
    const s = byKey.get(o.trim().toLowerCase());
    if (s) outlierKeys.add(s.key);
    outliers.push(s ? label(s) : o.trim());
  }
  const picked: OfficialSubclass[] = [];
  const add = (key: string | undefined) => {
    const s = key ? byKey.get(key.trim().toLowerCase()) : undefined;
    if (s && !picked.includes(s)) picked.push(s);
  };
  add(d.reference?.key);
  for (const k of v.keys) if (typeof k === 'string' && !outlierKeys.has(byKey.get(k.trim().toLowerCase())?.key ?? '')) add(k);
  if (picked.length < MIN_COMPARE) return null;
  return { subclasses: picked.slice(0, MAX_COMPARE), outliers };
}

/** Step 2 of a check: the judgement, with the real sheet text of the selection. */
export function judgePrompt(d: Draft, sel: Selection, levels: number[], lang: BalanceLang, whole: boolean): string {
  const cls = CLASS_FRAMES[d.className].name;
  return [
    'A builder designs a homebrew subclass for D&D 5e (2014 rules). Give balance feedback on it. The feedback is unasked and never binding: the builder decides.',
    intro(d),
    'The subclass:',
    ...ownLines(d),
    '',
    'Published subclasses to compare with, with the text the character sheet shows for each feature:',
    ...sel.subclasses.flatMap((s) => [`## ${label(s)}${d.reference?.key === s.key ? ' (the builder\'s reference)' : ''}`, ...s.features.map((f) => `Level ${f.level}, ${f.name}: ${f.perLevel ? '(the sheet composes this text per level; go by the published book)' : f.text.replace(/\n/g, ' / ')}`)]),
    ...(sel.outliers.length ? ['', `Left out as outliers, not part of the yardstick: ${sel.outliers.join('; ')}.`] : []),
    '',
    'How to judge:',
    `- The yardstick is the common middle of published Wizards of the Coast material (2014 rules) at the same level, across classes. Unearthed Arcana does not count. The ${cls} itself is no yardstick: the official classes are uneven among themselves.`,
    `- Judge the whole of what the character can do at a level: the base ${cls} at that level plus every subclass feature up to and including it, and how they work together. Weigh together damage per round, cost (spell slots, uses, short or long rest), conditions, action type, concentration, reliability, scaling, and the breadth of what the character can do besides. Example: Guiding Bolt deals 4d6 and costs a spell slot; Sneak Attack deals less, works every turn, needs advantage or an ally within 5 ft, and the rogue has little else, while the cleric can do much more.`,
    `- ${BOOKS} Do not mention books in the feedback.`,
    '- Weigh exploration, combat and roleplay, not combat alone.',
    '- Give the middle levels extra attention: around level 5 classes make their big leap, and subclass features at levels 6 and 7 come on top of it.',
    '- Report only what is clearly too strong or clearly too weak. Both directions count.',
    '- Only speak when you are sure the judgement is right. When in doubt about a level, leave it out. A level that sits in the common middle gets no finding.',
    '- Each finding rests on a concrete comparison with published material by name, using the sheet text above where it is given, and comes with concrete advice to fix it. Name an outlier when it explains why something that looks comparable is no yardstick.',
    whole
      ? `- Judge the whole progression from level ${levels[0]} to 20: each level as above, and also where the subclass leaps ahead or falls behind over the levels. Give each finding the level where it shows first.`
      : `- Judge these levels only: ${levels.join(', ')}. Lower levels have been judged already.`,
    `- Write "finding", "comparison" and "advice" in ${lang === 'nl' ? 'Dutch' : 'English'}; names of features, subclasses and spells stay as they are.`,
    '',
    'Answer with JSON only, no other text: {"findings": [{"level": 6, "verdict": "strong" or "weak", "finding": "...", "comparison": "...", "advice": "..."}]}; an empty list when nothing is clearly off.',
  ].join('\n');
}

/** The findings that fit, for the levels asked; null when the answer is unusable. */
export function parseFindings(text: string, levels: number[], whole: boolean): BalanceFinding[] | null {
  const v = jsonIn(text) as { findings?: unknown } | undefined;
  if (!v || !Array.isArray(v.findings)) return null;
  const out: BalanceFinding[] = [];
  for (const f of v.findings) {
    const p = BalanceFindingSchema.safeParse(f);
    if (!p.success) return null;
    if (whole ? p.data.level >= levels[0] : levels.includes(p.data.level)) out.push(p.data);
  }
  return out.sort((a, b) => a.level - b.level);
}

export type BalanceOutcome = { ok: true; draft: Draft } | { ok: false };

async function check(d: Draft, official: OfficialSubclass[], ask: Ask, levels: number[], lang: BalanceLang, whole: boolean): Promise<{ sel: Selection; findings: BalanceFinding[] } | null> {
  const sel = parseSelection(await ask(selectPrompt(d, official)), d, official);
  if (!sel) return null;
  const findings = parseFindings(await ask(judgePrompt(d, sel, levels, lang, whole)), levels, whole);
  return findings ? { sel, findings } : null;
}

/**
 * Judges the levels from `from` on, for the design as it is in `d`. The result carries the basis of `d`, so it
 * simply does not show when the design changed while Claude was reading. `onto` is the draft to put the result in.
 */
export async function judgeFrom(d: Draft, from: number, official: OfficialSubclass[], ask: Ask, lang: BalanceLang, onto: () => Draft): Promise<BalanceOutcome> {
  const levels = levelsFrom(d, from);
  if (!levels.length) return { ok: true, draft: onto() };
  const r = await check(d, official, ask, levels, lang, false);
  if (!r) return { ok: false };
  const now = onto();
  const next = { ...(now.balance?.levels ?? {}) };
  for (const l of levels) next[String(l)] = { basis: basisAt(d, l), comparedWith: r.sel.subclasses.map(label), ...(r.sel.outliers.length ? { outliers: r.sel.outliers } : {}), findings: r.findings.filter((f) => f.level === l) };
  return { ok: true, draft: { ...now, balance: { ...now.balance, levels: next } } };
}

/** The check of the whole progression, before the download. */
export async function judgeWhole(d: Draft, official: OfficialSubclass[], ask: Ask, lang: BalanceLang, onto: () => Draft): Promise<BalanceOutcome> {
  const levels = levelsFrom(d, 1);
  if (!levels.length) return { ok: false };
  const r = await check(d, official, ask, levels, lang, true);
  if (!r) return { ok: false };
  const now = onto();
  return { ok: true, draft: { ...now, balance: { ...now.balance, whole: { basis: basisWhole(d), comparedWith: r.sel.subclasses.map(label), ...(r.sel.outliers.length ? { outliers: r.sel.outliers } : {}), findings: r.findings } } } };
}
