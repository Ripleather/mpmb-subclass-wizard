import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmb } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type AttackEffect, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES, type ClassKey } from '../src/classes.js';

const mpmbDir = process.env.MPMB_DIR!;
const fixtureName = (c: ClassKey) => (c === 'warlock' ? 'test-patron' : `test-${c}`);

/** A plain test subclass of a class: the fixture's features without mechanics, plus attack effects on features. */
function mimic(className: ClassKey, effects: Record<number, AttackEffect[]>): SubclassDesign {
  const base = JSON.parse(fs.readFileSync(new URL(`../examples/${fixtureName(className)}.json`, import.meta.url), 'utf8'));
  const levels = new Set<number>(base.features.map((f: any) => f.level));
  const features = base.features.map((f: any) => ({ name: f.name, level: f.level, description: f.description }));
  for (const [lvl, list] of Object.entries(effects)) {
    const level = Number(lvl);
    if (!levels.has(level)) features.push({ name: `Mimic Feature ${level}`, level, description: ['Changes attacks'] });
    features.find((f: any) => f.level === level).mechanics = { attackEffects: list };
  }
  return SubclassDesignSchema.parse({ ...base, name: 'Mimic', pacts: undefined, invocations: undefined, companionTemplates: undefined, spells: undefined, spellcasting: undefined, features });
}

const scores = 'Value("Str", 10); Value("Dex", 14); Value("Con", 12); Value("Int", 16); Value("Wis", 12); Value("Cha", 16); Value("Str Mod", 0); Value("Dex Mod", 2); Value("Con Mod", 1); Value("Int Mod", 3); Value("Wis Mod", 1); Value("Cha Mod", 3);';

/** What the sheet shows for an attack with a subclass at a level, after choosing feature options. */
function attackWith(sub: string, level: number, attack: string, design?: SubclassDesign, setup = '') {
  const sim = createMpmbSim({ mpmbDir, withWotc: true });
  if (design) expect(sim.importScript(renderMpmb(design))).toEqual({ ok: true, alerts: [], console: [] });
  sim.evaluate(scores);
  const r = sim.applyClass(`${sub} ${level}`);
  expect([r.error, ...r.alerts, ...r.console].filter(Boolean), `${sub} ${level}`).toEqual([]);
  if (setup) sim.evaluate(setup);
  const a = sim.attack(attack);
  expect([a.error, ...a.alerts, ...a.console].filter(Boolean), attack).toEqual([]);
  const { description, damage, toHit, damageType, range, mod } = a;
  // The official Potent Cantrip drops the space after a comma ("Con save,success"); that is the only difference allowed
  return { description: description.replace(/\s+/g, ' ').replace(/,(?=\S)/g, ', '), damage, toHit, damageType, range, mod };
}

const perLevel = <T,>(f: (lvl: number) => T): T[] => Array.from({ length: 20 }, (_, i) => f(i + 1));

/**
 * Each official subclass feature below is rebuilt as attack effects on a plain test subclass of the same class; the
 * attack must look the same on the sheet as with the official subclass, at each level given.
 */
const cases: { feature: string; official: string; className: ClassKey; levels: number[]; attack: string; effects: Record<number, AttackEffect[]>; setup?: string }[] = [
  {
    feature: 'Improved and Superior Critical', official: 'Champion', className: 'fighter', levels: [3, 14, 15], attack: 'Longsword',
    effects: { 3: [{ attacks: 'weapons', critRange: 19 }], 15: [{ attacks: 'weapons', critRange: 18 }] },
  },
  {
    feature: 'Aura of Hate', official: 'Oathbreaker', className: 'paladin', levels: [7], attack: 'Longsword',
    effects: { 7: [{ attacks: 'melee weapons', note: 'Cha mod added to damage', damage: { abilityModifier: 'Cha' } }] },
  },
  {
    feature: 'Radiant Soul', official: 'the Celestial', className: 'warlock', levels: [6], attack: 'Fire Bolt',
    effects: { 6: [{ attacks: 'spells', damageTypes: ['Fire', 'Radiant'], damage: { abilityModifier: 'Cha' } }] },
  },
  {
    feature: 'Hex Warrior', official: 'the Hexblade', className: 'warlock', levels: [1], attack: 'Hexblade Mace',
    effects: { 1: [{ attacks: 'weapons', nameContains: ['hexblade'], notTwoHanded: true, ability: { use: 'Cha', onlyIfHigher: true } }] },
  },
  {
    feature: 'Sacred Weapon', official: 'Oath of Devotion', className: 'paladin', levels: [3], attack: 'Sacred Weapon Longsword',
    effects: { 3: [{ attacks: 'weapons', nameContains: ['sacred weapon'], toHit: { abilityModifier: 'Cha' } }] },
  },
  {
    feature: 'Unwavering Mark', official: 'Cavalier', className: 'fighter', levels: [3, 10], attack: 'Marked Longsword',
    effects: { 3: [{ attacks: 'melee weapons', nameContains: ['unwavering mark', 'marked'], damage: perLevel((l) => Math.floor(l / 2)) }] },
  },
  {
    feature: 'Dreadful Strikes', official: 'Fey Wanderer', className: 'ranger', levels: [3, 11], attack: 'Longsword',
    effects: { 3: [{ attacks: 'weapons', note: perLevel((l) => `Once per turn per target +1d${l < 11 ? 4 : 6} psychic damage`) }] },
  },
  {
    feature: 'Potent Cantrip', official: 'School of Evocation', className: 'wizard', levels: [6], attack: 'Poison Spray',
    effects: { 6: [{ attacks: 'cantrips', saveHalfDamage: true }] },
  },
  {
    feature: 'Empowered Evocation', official: 'School of Evocation', className: 'wizard', levels: [10], attack: 'Fire Bolt',
    effects: { 10: [{ attacks: 'spells', classSpellsOnly: true, schools: ['Evoc'], damage: { abilityModifier: 'Int' } }] },
    // the wizard has chosen the cantrip, so the sheet knows it is a wizard spell
    setup: 'CurrentSpells.wizard.selectCa = ["fire bolt"];',
  },
  {
    feature: 'Symbiotic Entity', official: 'Circle of Spores', className: 'druid', levels: [2], attack: 'Symbiotic Club',
    effects: { 2: [{ attacks: 'melee weapons', nameContains: ['spore', 'symbiotic'], note: '+1d6 necrotic damage' }] },
  },
  {
    feature: 'Song of Victory', official: 'Bladesinging', className: 'wizard', levels: [14], attack: 'Blade Song Rapier',
    effects: { 14: [{ attacks: 'melee weapons', nameContains: ['blade song'], damage: { abilityModifier: 'Int', atLeast: 1 } }] },
  },
];

describe('attack effects rebuild official subclass features exactly', () => {
  for (const c of cases) {
    it(`${c.feature} (${c.official})`, () => {
      const design = mimic(c.className, c.effects);
      const cls = CLASS_FRAMES[c.className].name;
      for (const level of c.levels) {
        const official = attackWith(`${c.official.replace(/^the /, '')} ${cls}`, level, c.attack, undefined, c.setup);
        const ours = attackWith(`Mimic ${cls}`, level, c.attack, design, c.setup);
        expect(ours, `level ${level}`).toEqual(official);
        // and the effect does something: without it, the attack looks different
        expect(attackWith(`Mimic ${cls}`, level, c.attack, mimic(c.className, {}), c.setup), `level ${level} without the effect`).not.toEqual(official);
      }
    });
  }
});

describe('attack effects that no official feature above shows', () => {
  const fighter = (effects: AttackEffect[], code?: object) => {
    const d = mimic('fighter', { 3: effects });
    if (code) d.features.find((f) => f.level === 3)!.code = code as any;
    return d;
  };
  const at = (d: SubclassDesign, level: number, attack: string) => attackWith('Mimic Fighter', level, attack, d);

  it('changes the damage die per level, the damage type and the range', () => {
    const d = fighter([{ attacks: 'unarmed strike', damageDie: perLevel((l) => (l < 10 ? '1d6' : '1d10')), damageType: 'Fire', range: 'Melee (15 ft reach)' }]);
    expect(at(d, 3, 'Unarmed Strike')).toMatchObject({ damage: '1d6', damageType: 'Fire', range: 'Melee (15 ft reach)' });
    expect(at(d, 10, 'Unarmed Strike')).toMatchObject({ damage: '1d10' });
    expect(at(d, 10, 'Longsword')).toMatchObject({ damage: '1d8', damageType: 'Slashing', range: 'Melee' });
  });

  it('makes weapons count as magical, once, and only magic weapons when asked', () => {
    const d = fighter([{ attacks: 'weapons', countsAsMagical: true }, { attacks: 'weapons', countsAsMagical: true, note: 'Magic only', magicWeaponsOnly: true }]);
    expect(at(d, 3, 'Longsword').description).toBe('Versatile (1d10); Counts as magical');
    expect(at(d, 3, 'Longsword +1').description).toBe('Versatile (1d10); Magic only');
  });

  it('limits an effect to named weapons, and adds a fixed bonus or one that grows per level', () => {
    const d = fighter([
      { attacks: 'weapons', weapons: ['longsword'], toHit: 1 },
      { attacks: 'weapons', weapons: ['longsword'], damage: perLevel((l) => (l < 10 ? 1 : 2)) },
    ]);
    // Str 10: a longsword is +2 to hit and 1d8 damage at level 3, with a proficiency bonus of +4 from level 9
    expect(at(d, 3, 'Longsword')).toMatchObject({ toHit: '+3', damage: '1d8+1' });
    expect(at(d, 10, 'Longsword')).toMatchObject({ toHit: '+5', damage: '1d8+2' });
    expect(at(d, 3, 'Shortsword')).toMatchObject({ toHit: '+4', damage: '1d6+2' });
  });

  it('adds the ability modifier to off-hand damage only', () => {
    const d = fighter([{ attacks: 'weapons', offHand: 'only', abilityModToDamage: true }]);
    expect(at(d, 3, 'Off-hand Shortsword').damage).toBe('1d6+2');
    expect(at(mimic('fighter', {}), 3, 'Off-hand Shortsword').damage).toBe('1d6');
  });

  it('makes an attack use another ability, also when it is lower', () => {
    const d = fighter([{ attacks: 'melee weapons', ability: { use: 'Int', onlyIfHigher: false } }, { attacks: 'ranged weapons', ability: { use: 'Str', onlyIfHigher: true } }]);
    expect(at(d, 3, 'Longsword')).toMatchObject({ toHit: '+5', damage: '1d8+3' });
    expect(at(d, 3, 'Longbow')).toMatchObject({ toHit: '+4', damage: '1d8+2' });
  });

  it('runs the generated code and own code for the same hook side by side', () => {
    const d = fighter([{ attacks: 'weapons', note: 'Test effect note' }], {
      atkAdd: { code: 'if (v.isWeapon) fields.Description += (fields.Description ? "; " : "") + "Own code note";', explanation: 'Own code' },
    });
    expect(at(d, 3, 'Longsword').description).toBe('Versatile (1d10); Test effect note; Own code note');
    expect(renderMpmb(d)).toContain('"Fighter Test Feature 3: weapons: the note \\"Test effect note\\". Own code"');
  });
});

describe('design checks for attack effects', () => {
  const check = (a: object) => {
    const r = SubclassDesignSchema.safeParse(mimic('fighter', {}) && { ...mimic('fighter', {}), features: [{ name: 'X', level: 3, description: ['x'], mechanics: { attackEffects: [a] } }] });
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };
  it('needs an effect', () => expect(check({ attacks: 'weapons' })).toContainEqual(expect.stringContaining('changes something')));
  it('keeps spell conditions to spells', () => expect(check({ attacks: 'melee weapons', schools: ['Evoc'], damage: 1 })).toContainEqual(expect.stringContaining('only applies to spells')));
  it('keeps weapon conditions to weapons', () => expect(check({ attacks: 'cantrips', critRange: 19 })).toContainEqual(expect.stringContaining('only applies to weapons')));
});
