import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmb } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type AttackExample, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES } from '../src/classes.js';
import { sheetData } from '../src/calc/sheetData.js';
import { ABBR } from '../src/calc/attack.js';
import { checkAttackExamples, damageBonus, type ExampleResult } from '../src/calc/examples.js';

const mpmbDir = process.env.MPMB_DIR!;
const base = sheetData([
  ...['ListsSources.js', 'ListsClasses.js', 'ListsGear.js', 'ListsSpells.js'].map((f) => fs.readFileSync(`${mpmbDir}/_variables/${f}`, 'utf8')),
  fs.readFileSync(process.env.MPMB_WOTC_FILE!, 'utf8'),
]);
const fixture = (n: string) => JSON.parse(fs.readFileSync(new URL(`../examples/${n}.json`, import.meta.url), 'utf8'));

/** The row the real sheet shows for an example, to prove the check looks at what the sheet does. */
function sheetRow(design: SubclassDesign, ex: AttackExample) {
  const sim = createMpmbSim({ mpmbDir, withWotc: true });
  expect(sim.importScript(renderMpmb(design)).ok).toBe(true);
  sim.evaluate(ABBR.map((a) => { const s = ex.scores?.[a] ?? 10; return `Value("${a}", ${s}); Value("${a} Mod", ${Math.floor((s - 10) / 2)});`; }).join(' '));
  expect(sim.applyClass(`${design.name.replace(/^the\s+/i, '')} ${CLASS_FRAMES[design.className].name} ${ex.level}`).error).toBeFalsy();
  for (const c of ex.choices ?? []) {
    const inv = design.invocations?.find((i) => i.name === c);
    const sel = inv ? ['warlock', 'eldritch invocations', inv.name.toLowerCase()] : ['fighter', 'subclassfeature7', c.toLowerCase()];
    expect(sim.chooseClassFeatureOption(sel).error, c).toBeFalsy();
  }
  if (ex.spells) sim.evaluate(`CurrentSpells[${JSON.stringify(design.className)}].selectCa = ${JSON.stringify(ex.spells)};`);
  const s = sim.attack(ex.attack);
  return { description: s.description, toHit: s.toHit, damage: s.damage, damageType: s.damageType, range: s.range, ability: s.modIndex ? ABBR[s.modIndex - 1] : '' };
}
const visible = (r: ExampleResult['after']) => ({ description: r.description, toHit: r.toHit, damage: r.damage, damageType: r.damageType, range: r.range, ability: r.ability });

/** The fighter with own attack code on its 7th-level feature: a necrotic note on longswords and +2 melee damage. */
function fighter(examples: { atkAdd?: AttackExample[]; atkCalc?: AttackExample[] }, atkAdd = 'if (v.baseWeaponName == "longsword") fields.Description += (fields.Description ? "; " : "") + "+1d6 necrotic";') {
  const d = fixture('test-fighter');
  const f = d.features.find((x: any) => x.level === 7);
  f.code = {
    atkAdd: { code: atkAdd, explanation: 'Longswords deal necrotic damage', ...(examples.atkAdd ? { examples: examples.atkAdd } : {}) },
    atkCalc: { code: 'if (v.isMeleeWeapon) output.extraDmg += 2;', explanation: 'Melee weapons deal 2 more damage', ...(examples.atkCalc ? { examples: examples.atkCalc } : {}) },
  };
  return SubclassDesignSchema.parse(d);
}

describe('checking the examples of own attack code', () => {
  it('passes examples that describe what the code does, and the rows are what the sheet shows', () => {
    const design = fighter({
      atkAdd: [
        { attack: 'Longsword', level: 7, scores: { Str: 16 }, expect: { description: '+1d6 necrotic' } },
        { attack: 'Shortbow', level: 7, scores: { Dex: 14 }, expect: { unchanged: true } },
      ],
      atkCalc: [
        { attack: 'Longsword', level: 7, scores: { Str: 16 }, expect: { damageBonusChange: 2, damage: '1d8+5', toHitChange: 0 } },
        { attack: 'Fire Bolt', level: 7, expect: { unchanged: true } },
      ],
    });
    const results = checkAttackExamples(design, base);
    expect(results.map((r) => [r.owner, r.hook, r.example.attack, r.problems])).toEqual([
      ['Fighter Test Feature 7', 'atkAdd', 'Longsword', []],
      ['Fighter Test Feature 7', 'atkAdd', 'Shortbow', []],
      ['Fighter Test Feature 7', 'atkCalc', 'Longsword', []],
      ['Fighter Test Feature 7', 'atkCalc', 'Fire Bolt', []],
    ]);
    for (const r of results) expect(visible(r.after), r.example.attack).toEqual(sheetRow(design, r.example));
  });

  it('says what differs when an example does not match the code', () => {
    const [r] = checkAttackExamples(fighter({ atkCalc: [{ attack: 'Longsword', level: 7, scores: { Str: 16 }, expect: { damageBonusChange: 3, description: 'necrotic', unchanged: true } }] }), base);
    expect(r.ok).toBe(false);
    // the description does contain "necrotic" (from the atkAdd code), so only the other two expectations fail
    expect(r.problems).toEqual(['the row changes, and the example expects no change', 'damage goes from 1d8+3 to 1d8+5, and the example expects +3']);
  });

  it('reports code that fails, and attacks the sheet does not know', () => {
    const results = checkAttackExamples(fighter({ atkAdd: [{ attack: 'Longsword', level: 7, expect: { description: 'x' } }, { attack: 'Test Nothing', level: 7, expect: { unchanged: true } }] }, 'fields.Description += undefinedThing.name;'), base);
    expect(results[0].problems[0]).toMatch(/^the code fails: Fighter Test Feature 7 \(atkAdd\): .*undefinedThing/);
    expect(results[1].problems).toContain('the sheet does not know the attack "Test Nothing"');
  });

  it('checks the code of an invocation the player picked', () => {
    const d = fixture('test-patron');
    const spark = d.invocations.find((i: any) => i.name === 'Test Spark');
    spark.code.atkCalc.examples = [{ attack: 'Eldritch Blast', level: 5, scores: { Cha: 16 }, spells: ['eldritch blast'], choices: ['Test Spark'], expect: { damageBonusChange: 2 } }];
    const design = SubclassDesignSchema.parse(d);
    // the fixture's Test Gift has examples too; this test is about the invocation
    const r = checkAttackExamples(design, base).find((x) => x.owner === 'Test Spark')!;
    expect(r.owner).toBe('Test Spark');
    expect(r.problems).toEqual([]);
    expect(visible(r.after)).toEqual(sheetRow(design, r.example));
  });

  it('reads the fixed part of a damage total', () => {
    expect([damageBonus('1d8+3'), damageBonus('2d6-1'), damageBonus('4'), damageBonus('1d10'), damageBonus('')]).toEqual([3, -1, 4, 0, 0]);
  });

  it('only takes examples for attack code', () => {
    const d = fixture('test-fighter');
    d.features[0].code = { spellAdd: { code: 'return false;', explanation: 'x', examples: [{ attack: 'Fire Bolt', level: 3, expect: { unchanged: true } }] } };
    const r = SubclassDesignSchema.safeParse(d);
    expect(r.success ? [] : r.error.issues.map((i) => i.message)).toContainEqual(expect.stringContaining('only be checked for attack code'));
  });
});
