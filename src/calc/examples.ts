// Checks the examples of own attack code: each example's attack row with and without the code, with the attack
// calculator, against what the example expects.
import type { AttackExample, SubclassDesign } from '../design.js';
import { renderMpmb } from '../render/mpmb.js';
import { ABBR, calculateAttack, sheetEnv, abilityMod, type Abbr, type AttackRow } from './attack.js';
import { characterFor } from './character.js';
import { withClassFeatures } from './classFeatures.js';
import { activeCode } from './hooks.js';
import { sheetData, type SheetData } from './sheetData.js';

export interface ExampleResult {
  /** The feature or option the code belongs to. */
  owner: string;
  hook: 'atkAdd' | 'atkCalc';
  example: AttackExample;
  ok: boolean;
  /** What differs from the expectation, in words. */
  problems: string[];
  before: AttackRow;
  after: AttackRow;
}

type Hook = 'atkAdd' | 'atkCalc';
interface CodeOwner {
  owner: string;
  hook: Hook;
  examples: AttackExample[];
  /** The design without this code. */
  without: () => SubclassDesign;
}

/** Every piece of own attack code in the design that has examples. */
function codeOwners(design: SubclassDesign): CodeOwner[] {
  const out: CodeOwner[] = [];
  const copy = () => JSON.parse(JSON.stringify(design)) as SubclassDesign;
  design.features.forEach((f, i) => {
    for (const hook of ['atkAdd', 'atkCalc'] as const) {
      if (f.code?.[hook]?.examples) out.push({ owner: f.name, hook, examples: f.code[hook]!.examples!, without: () => { const d = copy(); delete d.features[i].code![hook]; return d; } });
      f.choices?.forEach((c, j) => {
        if (c.code?.[hook]?.examples) out.push({ owner: `${f.name}: ${c.name}`, hook, examples: c.code[hook]!.examples!, without: () => { const d = copy(); delete d.features[i].choices![j].code![hook]; return d; } });
      });
      f.extraChoices?.options.forEach((c, j) => {
        if (c.code?.[hook]?.examples) out.push({ owner: `${f.name}: ${c.name}`, hook, examples: c.code[hook]!.examples!, without: () => { const d = copy(); delete d.features[i].extraChoices!.options[j].code![hook]; return d; } });
      });
    }
  });
  for (const [list, key] of [['pacts', design.pacts], ['invocations', design.invocations]] as const) {
    (key ?? []).forEach((x, i) => {
      for (const hook of ['atkAdd', 'atkCalc'] as const) {
        if (x.code?.[hook]?.examples) out.push({ owner: x.name, hook, examples: x.code[hook]!.examples!, without: () => { const d = copy() as any; delete d[list][i].code[hook]; return d; } });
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
      const problems: string[] = [...after.errors.map((x) => `the code fails: ${x}`)];
      if (!after.recognized) problems.push(`the sheet does not know the attack "${ex.attack}"`);
      const same = (k: keyof AttackRow) => JSON.stringify(after[k]) === JSON.stringify(before[k]);
      if (e.unchanged && !(['description', 'toHit', 'damage', 'damageType', 'range', 'ability'] as const).every(same)) problems.push('the row changes, and the example expects no change');
      if (e.description && !after.description.includes(e.description)) problems.push(`the description reads "${after.description}", without "${e.description}"`);
      if (e.toHitChange !== undefined && toHitNumber(after.toHit) - toHitNumber(before.toHit) !== e.toHitChange) problems.push(`to hit goes from ${before.toHit} to ${after.toHit}, and the example expects ${e.toHitChange >= 0 ? '+' : ''}${e.toHitChange}`);
      if (e.damageBonusChange !== undefined && damageBonus(after.damage) - damageBonus(before.damage) !== e.damageBonusChange) problems.push(`damage goes from ${before.damage || 'nothing'} to ${after.damage || 'nothing'}, and the example expects ${e.damageBonusChange >= 0 ? '+' : ''}${e.damageBonusChange}`);
      if (e.damage && after.damage !== e.damage) problems.push(`damage reads ${after.damage || 'nothing'}, and the example expects ${e.damage}`);
      if (e.damageType && after.damageType.toLowerCase() !== e.damageType.toLowerCase()) problems.push(`the damage type is ${after.damageType || 'empty'}, and the example expects ${e.damageType}`);
      if (e.range && after.range !== e.range) problems.push(`the range is ${after.range || 'empty'}, and the example expects ${e.range}`);
      if (e.ability && after.ability !== e.ability) problems.push(`the attack uses ${after.ability || 'no ability'}, and the example expects ${e.ability}`);
      results.push({ owner: o.owner, hook: o.hook, example: ex, ok: problems.length === 0, problems, before, after });
    }
  }
  return results;
}
