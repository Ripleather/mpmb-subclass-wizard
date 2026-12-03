// Checks the examples of own attack code: each example's attack row with and without the code, with the attack
// calculator, against what the example expects.
import type { AttackExample, SubclassDesign } from '../design.js';
import { renderMpmb } from '../render/mpmb.js';
import { ABBR, calculateAttack, sheetEnv, abilityMod, type Abbr, type AttackRow } from './attack.js';
import { characterFor } from './character.js';
import { withClassFeatures } from './classFeatures.js';
import { activeCode } from './hooks.js';
import { sheetData, type SheetData } from './sheetData.js';

/** What differs from an example's expectation; the wizard words it in the builder's language. */
export type ExampleIssue =
  | { kind: 'codeFails'; error: string }
  | { kind: 'unknownAttack'; attack: string }
  | { kind: 'changes' }
  | { kind: 'description'; actual: string; expected: string }
  | { kind: 'toHitChange'; before: string; after: string; expected: number }
  | { kind: 'damageBonusChange'; before: string; after: string; expected: number }
  | { kind: 'damage' | 'damageType' | 'range' | 'ability'; actual: string; expected: string };

const sign = (n: number) => `${n >= 0 ? '+' : ''}${n}`;
/** An issue in English. */
export function issueText(i: ExampleIssue): string {
  switch (i.kind) {
    case 'codeFails': return `the code fails: ${i.error}`;
    case 'unknownAttack': return `the sheet does not know the attack "${i.attack}"`;
    case 'changes': return 'the row changes, and the example expects no change';
    case 'description': return `the description reads "${i.actual}", without "${i.expected}"`;
    case 'toHitChange': return `to hit goes from ${i.before} to ${i.after}, and the example expects ${sign(i.expected)}`;
    case 'damageBonusChange': return `damage goes from ${i.before || 'nothing'} to ${i.after || 'nothing'}, and the example expects ${sign(i.expected)}`;
    case 'damage': return `damage reads ${i.actual || 'nothing'}, and the example expects ${i.expected}`;
    case 'damageType': return `the damage type is ${i.actual || 'empty'}, and the example expects ${i.expected}`;
    case 'range': return `the range is ${i.actual || 'empty'}, and the example expects ${i.expected}`;
    case 'ability': return `the attack uses ${i.actual || 'no ability'}, and the example expects ${i.expected}`;
  }
}

export interface ExampleResult {
  /** The feature or option the code belongs to. */
  owner: string;
  hook: 'atkAdd' | 'atkCalc';
  example: AttackExample;
  ok: boolean;
  /** What differs from the expectation, in English words (issues holds the same, to word it in another language). */
  problems: string[];
  issues: ExampleIssue[];
  before: AttackRow;
  after: AttackRow;
}

type Hook = 'atkAdd' | 'atkCalc';
interface CodeOwner {
  owner: string;
  hook: Hook;
  /** Empty when the code has no examples. */
  examples: AttackExample[];
  /** The design without this code. */
  without: () => SubclassDesign;
}

/** Every piece of own attack code in the design, with its examples (none when it has none). */
function codeOwners(design: SubclassDesign): CodeOwner[] {
  const out: CodeOwner[] = [];
  const copy = () => JSON.parse(JSON.stringify(design)) as SubclassDesign;
  design.features.forEach((f, i) => {
    for (const hook of ['atkAdd', 'atkCalc'] as const) {
      if (f.code?.[hook]) out.push({ owner: f.name, hook, examples: f.code[hook]!.examples ?? [], without: () => { const d = copy(); delete d.features[i].code![hook]; return d; } });
      f.choices?.forEach((c, j) => {
        if (c.code?.[hook]) out.push({ owner: `${f.name}: ${c.name}`, hook, examples: c.code[hook]!.examples ?? [], without: () => { const d = copy(); delete d.features[i].choices![j].code![hook]; return d; } });
      });
      f.extraChoices?.options.forEach((c, j) => {
        if (c.code?.[hook]) out.push({ owner: `${f.name}: ${c.name}`, hook, examples: c.code[hook]!.examples ?? [], without: () => { const d = copy(); delete d.features[i].extraChoices!.options[j].code![hook]; return d; } });
      });
    }
  });
  for (const [list, key] of [['pacts', design.pacts], ['invocations', design.invocations]] as const) {
    (key ?? []).forEach((x, i) => {
      for (const hook of ['atkAdd', 'atkCalc'] as const) {
        if (x.code?.[hook]) out.push({ owner: x.name, hook, examples: x.code[hook]!.examples ?? [], without: () => { const d = copy() as any; delete d[list][i].code[hook]; return d; } });
      }
    });
  }
  return out;
}

/** The fixed part of a damage total, e.g. 3 for "1d8+3" and 4 for "4". */
export function damageBonus(damage: string): number {
  const rest = damage.replace(/\d*d\d+/gi, '').replace(/\s/g, '');
  const terms = rest.match(/[+-]?\d+/g) ?? [];
  return terms.reduce((n, t) => n + Number(t), 0);
}
const toHitNumber = (t: string) => Number(t.replace(/^DC\s*/i, '').replace('+', '')) || 0;

function rowFor(design: SubclassDesign, ex: AttackExample, base: SheetData): AttackRow {
  const script = renderMpmb(design);
  const own = sheetData([script]);
  const data: SheetData = {
    weapons: { ...base.weapons, ...own.weapons },
    classWeapons: base.classWeapons,
    spells: { ...base.spells, ...own.spells },
    sourceDates: { ...base.sourceDates, ...own.sourceDates },
  };
  const scores = Object.fromEntries(ABBR.map((a) => [a, ex.scores?.[a] ?? 10])) as Record<Abbr, number>;
  const ch = characterFor(design, ex.level, scores, data, ex.spells ?? []);
  const code = activeCode(script, ex.level, ex.choices ?? [], sheetEnv(ch, data, data.weapons));
  const mod = (i: number) => (i >= 1 && i <= 6 ? abilityMod(scores[ABBR[i - 1]]) : 0);
  const row = calculateAttack(ex.attack, ch, data, withClassFeatures(design.className, ex.level, mod, code.hooks), code.weapons);
  return { ...row, errors: [...code.errors, ...row.errors] };
}

/** Checks every example of the design's own attack code. base is the data of the sheet and its WotC content. */
export function checkAttackExamples(design: SubclassDesign, base: SheetData): ExampleResult[] {
  const results: ExampleResult[] = [];
  for (const o of codeOwners(design)) {
    for (const ex of o.examples) {
      const after = rowFor(design, ex, base);
      const before = rowFor(o.without(), ex, base);
      const e = ex.expect;
      const issues: ExampleIssue[] = after.errors.map((error) => ({ kind: 'codeFails' as const, error }));
      if (!after.recognized) issues.push({ kind: 'unknownAttack', attack: ex.attack });
      const same = (k: keyof AttackRow) => JSON.stringify(after[k]) === JSON.stringify(before[k]);
      if (e.unchanged && !(['description', 'toHit', 'damage', 'damageType', 'range', 'ability'] as const).every(same)) issues.push({ kind: 'changes' });
      if (e.description && !after.description.includes(e.description)) issues.push({ kind: 'description', actual: after.description, expected: e.description });
      if (e.toHitChange !== undefined && toHitNumber(after.toHit) - toHitNumber(before.toHit) !== e.toHitChange) issues.push({ kind: 'toHitChange', before: before.toHit, after: after.toHit, expected: e.toHitChange });
      if (e.damageBonusChange !== undefined && damageBonus(after.damage) - damageBonus(before.damage) !== e.damageBonusChange) issues.push({ kind: 'damageBonusChange', before: before.damage, after: after.damage, expected: e.damageBonusChange });
      if (e.damage && after.damage !== e.damage) issues.push({ kind: 'damage', actual: after.damage, expected: e.damage });
      if (e.damageType && after.damageType.toLowerCase() !== e.damageType.toLowerCase()) issues.push({ kind: 'damageType', actual: after.damageType, expected: e.damageType });
      if (e.range && after.range !== e.range) issues.push({ kind: 'range', actual: after.range, expected: e.range });
      if (e.ability && after.ability !== e.ability) issues.push({ kind: 'ability', actual: after.ability, expected: e.ability });
      const problems = issues.map(issueText);
      results.push({ owner: o.owner, hook: o.hook, example: ex, ok: issues.length === 0, problems, issues, before, after });
    }
  }
  return results;
}

/** Own attack code without examples: it cannot be checked, so it stops the download. */
export function attackCodeWithoutExamples(design: SubclassDesign): { owner: string; hook: Hook }[] {
  return codeOwners(design).filter((o) => !o.examples.length).map(({ owner, hook }) => ({ owner, hook }));
}

/** The design has own attack code (with or without examples). */
export const hasAttackCode = (design: SubclassDesign) => codeOwners(design).length > 0;
