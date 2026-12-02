import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmb } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type SpellEffect, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES, type ClassKey } from '../src/classes.js';

const mpmbDir = process.env.MPMB_DIR!;
const fixtureName = (c: ClassKey) => (c === 'warlock' ? 'test-patron' : `test-${c}`);

/** A plain test subclass of a class: the fixture's features without mechanics, plus spell effects on features. */
function mimic(className: ClassKey, effects: Record<number, SpellEffect[]>, code?: object): SubclassDesign {
  const base = JSON.parse(fs.readFileSync(new URL(`../examples/${fixtureName(className)}.json`, import.meta.url), 'utf8'));
  const features = base.features.map((f: any) => ({ name: f.name, level: f.level, description: f.description }));
  for (const [lvl, list] of Object.entries(effects)) {
    const level = Number(lvl);
    if (!features.some((f: any) => f.level === level)) features.push({ name: `Mimic Feature ${level}`, level, description: ['Changes spells'] });
    const f = features.find((x: any) => x.level === level);
    f.mechanics = { spellEffects: list };
    if (code) f.code = code;
  }
  return SubclassDesignSchema.parse({ ...base, name: 'Mimic', pacts: undefined, invocations: undefined, companionTemplates: undefined, spells: undefined, spellcasting: undefined, features });
}

const scores = 'Value("Str", 10); Value("Dex", 14); Value("Con", 12); Value("Int", 16); Value("Wis", 16); Value("Cha", 16); Value("Str Mod", 0); Value("Dex Mod", 2); Value("Con Mod", 1); Value("Int Mod", 3); Value("Wis Mod", 3); Value("Cha Mod", 3);';

/** A spell as the spell sheet shows it for a caster, with a subclass at a level, after choosing feature options. */
function spellWith(sub: string, level: number, spell: string, caster: string, design?: SubclassDesign, options: string[][] = []) {
  const sim = createMpmbSim({ mpmbDir, withWotc: true });
  if (design) expect(sim.importScript(renderMpmb(design))).toEqual({ ok: true, alerts: [], console: [] });
  sim.evaluate(scores);
  const r = sim.applyClass(`${sub} ${level}`);
  expect([r.error, ...r.alerts, ...r.console].filter(Boolean), `${sub} ${level}`).toEqual([]);
  for (const o of options) expect(sim.chooseClassFeatureOption(o).error, o.join(' > ')).toBeFalsy();
  const s = sim.spell(spell, caster);
  return { description: s.description, time: s.time, range: s.range, duration: s.duration, components: s.components };
}

const cases: { feature: string; official: string; className: ClassKey; level: number; spells: [string, string][]; effects: SpellEffect[]; options?: string[][] }[] = [
  {
    feature: 'Elemental Affinity (fire)', official: 'Draconic Bloodline', className: 'sorcerer', level: 6, options: [['sorcerer', 'subclassfeature6', 'fire']],
    spells: [['burning hands', 'sorcerer'], ['fireball', 'sorcerer'], ['lightning bolt', 'sorcerer']],
    effects: [{ spells: 'all spells', damage: { add: { abilityModifier: 'Cha' }, types: ['Fire'], oneRollOnly: true } }],
  },
  {
    feature: 'Radiant Soul', official: 'Celestial', className: 'warlock', level: 6,
    spells: [['burning hands', 'warlock'], ['guiding bolt', 'warlock'], ['eldritch blast', 'warlock']],
    effects: [{ spells: 'all spells', damage: { add: { abilityModifier: 'Cha' }, types: ['Fire', 'Radiant'], oneRollOnly: true } }],
  },
  {
    feature: 'Empowered Evocation', official: 'Evocation', className: 'wizard', level: 10,
    spells: [['fireball', 'wizard'], ['magic missile', 'wizard'], ['chill touch', 'wizard']],
    effects: [{ spells: 'all spells', classSpellsOnly: true, schools: ['Evoc'], damage: { add: { abilityModifier: 'Int' }, oneRollOnly: true } }],
  },
  {
    feature: 'Potent Spellcasting', official: 'Light Domain', className: 'cleric', level: 8, options: [['cleric', 'subclassfeature8', '[original] potent spellcasting']],
    spells: [['sacred flame', 'cleric'], ['toll the dead', 'cleric'], ['guiding bolt', 'cleric']],
    effects: [{ spells: 'cantrips', classSpellsOnly: true, damage: { add: { abilityModifier: 'Wis' } } }],
  },
  {
    feature: 'Alchemical Savant', official: 'Alchemist', className: 'artificer', level: 5,
    spells: [['fire bolt', 'artificer'], ['cure wounds', 'artificer'], ['shocking grasp', 'artificer']],
    effects: [{
      spells: 'all spells', classSpellsOnly: true,
      damage: { add: { abilityModifier: 'Int', atLeast: 1 }, types: ['Acid', 'Fire', 'Necrotic', 'Poison'], oneRollOnly: true, diceRollsOnly: true },
      healing: { add: { abilityModifier: 'Int', atLeast: 1 }, oneRollOnly: true, diceRollsOnly: true },
    }],
  },
  {
    feature: 'Arcane Firearm', official: 'Artillerist', className: 'artificer', level: 5,
    spells: [['fire bolt', 'artificer'], ['thunderwave', 'artificer'], ['cure wounds', 'artificer']],
    effects: [{ spells: 'all spells', classSpellsOnly: true, damage: { add: '1d8', oneRollOnly: true, diceRollsOnly: true } }],
  },
  {
    feature: 'Embodiment of the Law', official: 'Order Domain', className: 'cleric', level: 6,
    spells: [['command', 'cleric'], ['hold person', 'cleric'], ['bless', 'cleric']],
    effects: [{ spells: 'all spells', classSpellsOnly: true, schools: ['Ench'], castingTime: { from: '1 a', to: '1a/bns' } }],
  },
];

describe('spell effects rebuild official subclass features exactly', () => {
  for (const c of cases) {
    it(`${c.feature} (${c.official})`, () => {
      const cls = CLASS_FRAMES[c.className].name;
      const design = mimic(c.className, { [c.level]: c.effects });
      const plain = mimic(c.className, {});
      let changedSome = false;
      for (const [spell, caster] of c.spells) {
        const official = spellWith(`${c.official} ${cls}`, c.level, spell, caster, undefined, c.options);
        expect(spellWith(`Mimic ${cls}`, c.level, spell, caster, design), spell).toEqual(official);
        if (JSON.stringify(spellWith(`Mimic ${cls}`, c.level, spell, caster, plain)) !== JSON.stringify(official)) changedSome = true;
      }
      // and the effect does something: without it, at least one of the spells looks different
      expect(changedSome).toBe(true);
    });
  }
});

describe('spell effects that no official feature above shows', () => {
  const at = (d: SubclassDesign, level: number, spell: string, caster = 'wizard') => spellWith('Mimic Wizard', level, spell, caster, d);

  it('maximizes healing dice, sets the range and adds a note, only for named spells', () => {
    const d = mimic('wizard', { 2: [{ spells: 'all spells', named: ['cure wounds', 'misty step'], healing: { maximize: true }, range: '60 ft', note: 'Test note' }] });
    const plain = mimic('wizard', {});
    const life = at(d, 2, 'cure wounds');
    expect(at(plain, 2, 'cure wounds').description).toMatch(/1d8/);
    expect(life.description).not.toMatch(/1d8/);
    expect(life.description).toMatch(/; Test note$/);
    expect(life.range).toBe('60 ft');
    expect(at(d, 2, 'misty step').range).toBe('60 ft');
    expect(at(d, 2, 'shield')).toEqual(at(plain, 2, 'shield'));
  });

  it('marks the spell as changed when generated and own code for spellAdd run together', () => {
    const d = mimic('wizard', { 2: [{ spells: 'cantrips', note: 'Generated' }] }, {
      spellAdd: { code: 'if (spellKey === "fire bolt") { spellObj.description += "; Own"; return true; }', explanation: 'Own code' },
    });
    expect(at(d, 2, 'fire bolt').description).toMatch(/; Generated; Own$/);
    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    sim.importScript(renderMpmb(d));
    sim.applyClass('Mimic Wizard 2');
    const s = sim.spell('fire bolt', 'wizard');
    expect(Object.keys(s.changesObj ?? {}).filter((k) => k.includes('Wizard Test Feature 2')), JSON.stringify(s.changesObj)).toHaveLength(1);
  });
});

describe('design checks for spell effects', () => {
  const check = (e: object) => {
    const r = SubclassDesignSchema.safeParse({ ...mimic('wizard', {}), features: [{ name: 'X', level: 2, description: ['x'], mechanics: { spellEffects: [e] } }] });
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };
  it('needs an effect', () => expect(check({ spells: 'cantrips' })).toContainEqual(expect.stringContaining('changes something')));
  it('needs damage to add or maximize', () => expect(check({ spells: 'cantrips', damage: { oneRollOnly: true } })).toContainEqual(expect.stringContaining('adds something')));
  it('takes dice in the form 1d8', () => expect(check({ spells: 'cantrips', damage: { add: 'eight' } })).toContainEqual(expect.stringContaining('dice such as')));
});
