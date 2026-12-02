import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmb } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES, CLASS_KEYS } from '../src/classes.js';
import { sheetData } from '../src/calc/sheetData.js';
import { calculateAttack, sheetEnv, ABBR, type Abbr } from '../src/calc/attack.js';
import { activeCode } from '../src/calc/hooks.js';
import { characterFor } from '../src/calc/character.js';
import { withClassFeatures } from '../src/calc/classFeatures.js';

const mpmbDir = process.env.MPMB_DIR!;
const wotcFile = process.env.MPMB_WOTC_FILE!;
const sheetFiles = ['ListsSources.js', 'ListsClasses.js', 'ListsGear.js', 'ListsSpells.js'].map((f) => fs.readFileSync(`${mpmbDir}/_variables/${f}`, 'utf8'));
const wotc = fs.readFileSync(wotcFile, 'utf8');
const fixture = (k: string): SubclassDesign => SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL(`../examples/test-${k === 'warlock' ? 'patron' : k}.json`, import.meta.url), 'utf8')));

/** Two characters: one stronger than nimble with a modest casting ability, one the other way round. */
const SCORE_SETS: Record<Abbr, number>[] = [
  { Str: 14, Dex: 16, Con: 12, Int: 15, Wis: 13, Cha: 17 },
  { Str: 18, Dex: 12, Con: 14, Int: 8, Wis: 10, Cha: 11 },
];
const setScores = (scores: Record<Abbr, number>) => ABBR.map((a) => `Value("${a}", ${scores[a]}); Value("${a} Mod", ${Math.floor((scores[a] - 10) / 2)});`).join(' ');
const cantrips = ['fire bolt', 'eldritch blast', 'sacred flame', 'poison spray', 'shocking grasp'];

/** Attacks a player might enter: weapons of each kind, magic and off-hand weapons, cantrips, and names features look for. */
const ATTACKS = [
  'Longsword', 'Dagger', 'Rapier', 'Greataxe', 'Shortbow', 'Light Crossbow', 'Javelin', 'Unarmed Strike', 'Off-hand Shortsword', '+1 Longsword', 'Mace',
  'Fire Bolt', 'Eldritch Blast', 'Sacred Flame', 'Poison Spray', 'Shocking Grasp',
  'Test Gift Mace', 'Rage Greataxe', 'Test Flame Unarmed Strike', 'Hexblade Mace', 'Test Hex Bolt', 'Test Claws', 'Test Talons',
];

function compare(design: SubclassDesign, level: number, scores: Record<Abbr, number>, choices: string[][] = []) {
  const script = renderMpmb(design);
  const data = sheetData([...sheetFiles, wotc, script]);
  const sim = createMpmbSim({ mpmbDir, withWotc: true });
  expect(sim.importScript(script).ok).toBe(true);
  sim.evaluate(setScores(scores));
  const cls = CLASS_FRAMES[design.className].name;
  const r = sim.applyClass(`${design.name.replace(/^the\s+/i, '')} ${cls} ${level}`);
  expect(r.error).toBeFalsy();
  for (const c of choices) expect(sim.chooseClassFeatureOption(c).error).toBeFalsy();
  // the class's caster has chosen these cantrips, as a player does in the spell selection
  sim.evaluate(`if (CurrentSpells[${JSON.stringify(design.className)}]) CurrentSpells[${JSON.stringify(design.className)}].selectCa = ${JSON.stringify(cantrips)};`);
  const ch = characterFor(design, level, scores, data, cantrips);
  const env = sheetEnv(ch, data, data.weapons);
  const code = activeCode(script, level, choices.map((c) => c[c.length - 1]), env);
  expect(code.errors).toEqual([]);
  const hooks = withClassFeatures(design.className, level, (i) => (i >= 1 && i <= 6 ? Math.floor((scores[ABBR[i - 1]] - 10) / 2) : 0), code.hooks);
  const mismatches: unknown[] = [];
  for (const attack of ATTACKS) {
    sim.attack(''); // an empty row first: an attack the sheet does not know leaves the row as it was
    const s = sim.attack(attack);
    const sheet = { description: s.description, toHit: s.toHit, damage: s.damage, damageType: s.damageType, range: s.range, ability: s.modIndex ? ABBR[s.modIndex - 1] : '' };
    const c = calculateAttack(attack, ch, data, hooks, code.weapons);
    expect(c.errors, attack).toEqual([]);
    const ours = { description: c.description, toHit: c.toHit, damage: c.damage, damageType: c.damageType, range: c.range, ability: c.ability };
    if (JSON.stringify(ours) !== JSON.stringify(sheet)) mismatches.push({ attack, sheet, ours });
  }
  if (process.env.CALC_DUMP && mismatches.length) fs.appendFileSync(process.env.CALC_DUMP, JSON.stringify({ design: design.name, level, scores, mismatches }) + '\n');
  return mismatches;
}

describe('the attack calculator gives what the sheet shows', () => {
  for (const k of CLASS_KEYS) {
    const design = fixture(k);
    const levels = [...new Set([CLASS_FRAMES[k].subclassFeatureLevels[0], 7, 11, 20])];
    it(`${design.name} (${k}) at levels ${levels.join(', ')}`, () => {
      for (const scores of SCORE_SETS) for (const level of levels) expect(compare(design, level, scores), `level ${level}, ${JSON.stringify(scores)}`).toEqual([]);
    });
  }

  it('runs the code of the options the player picked', () => {
    const base = fixture('fighter');
    const design = SubclassDesignSchema.parse({
      ...base,
      features: base.features.map((f) => (f.level !== 3 ? f : {
        ...f,
        choices: [
          { name: 'Test Style A', description: ['Notes a style'], mechanics: { attackEffects: [{ attacks: 'weapons', note: 'Style A' }] } },
          { name: 'Test Style B', description: ['Hits more often'], mechanics: { attackEffects: [{ attacks: 'melee weapons', toHit: 2, damage: perLevel }] } },
        ],
      })),
    });
    for (const level of [3, 12]) expect(compare(design, level, SCORE_SETS[0], [['fighter', 'subclassfeature3', 'test style b']]), `level ${level}`).toEqual([]);
  });
});

const perLevel = Array.from({ length: 20 }, (_, i) => (i < 9 ? 1 : 2));
