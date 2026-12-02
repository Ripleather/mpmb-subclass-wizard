import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmbV13 } from '../src/render/mpmb-v13.js';
import { type Creature, SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES, classFrame, type ClassKey } from '../src/classes.js';
import { creatureProblems, evalMod, profBonus } from './sheet-checks.js';
import { companionRuleKey } from '../src/render/mpmb-v13.js';

const mpmbDir = process.env.MPMB_DIR!;
const fixture = (name: string): SubclassDesign => SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8')));
const clean = (r: any, what: string) => expect([r.error, ...r.alerts, ...r.console].filter(Boolean), what).toEqual([]);

// The character's ability modifiers in these tests; the sheet's own modifier fields are calculated fields.
const MASTER_MODS = { Str: 1, Dex: 2, Con: 2, Int: 3, Wis: 2, Cha: 4 };
function sheetWithMods() {
  const sim = createMpmbSim({ mpmbDir, withWotc: true });
  sim.evaluate(Object.entries(MASTER_MODS).map(([a, v]) => `Value("${a} Mod", ${v});`).join(' '));
  return sim;
}
const pageOf = (sim: any, name: string) => sim.companions().find((p: any) => p.fields['Comp.Race'] === name);

// The simulation is only trustworthy for companion pages if it shows what the real sheet shows for official content.
describe('companion pages in the MPMB simulation', () => {
  it('adds the official Steel Defender at Battle Smith 3, follows the artificer level, and clears it below level 3', () => {
    const sim = sheetWithMods();
    clean(sim.applyClass('Battle Smith Artificer 3'), 'level 3');
    let p = pageOf(sim, 'Steel Defender');
    expect(p.fields['Comp.Use.HP.Max']).toBe(2 + 5 * 3 + 3); // 2 + five times the artificer level + Int
    expect(p.fields['Comp.Use.Proficiency Bonus']).toBe(2);
    clean(sim.applyClass('Battle Smith Artificer 15'), 'level 15');
    p = pageOf(sim, 'Steel Defender');
    expect([p.fields['Comp.Use.HP.Max'], p.fields['Comp.Use.Proficiency Bonus'], p.fields['Comp.Use.HD.Level'], p.ac]).toEqual([2 + 75 + 3, 5, 15, 17]);
    expect(p.fields['Comp.Use.Attack.2.Weapon Selection']).toBe('Deflect Attack (reaction)');
    expect(p.fields['Comp.Use.Attack.1.To Hit']).toBe('+8'); // the artificer's spell attack: Int 3 + PB 5
    clean(sim.applyClass('Battle Smith Artificer 2'), 'level 2');
    expect(sim.companions().map((c: any) => c.fields['Comp.Race'] ?? '')).toEqual(['']);
  });

  it('deletes the page of the official Drake Companion when the feature is lost, as its feature asks', () => {
    const sim = sheetWithMods();
    clean(sim.applyClass('Drakewarden Ranger 7'), 'level 7');
    const p = pageOf(sim, 'Drake Companion');
    expect([p.fields['Comp.Desc.Size'], p.fields['Comp.Use.Speed'], p.ac]).toEqual([3, '40 ft, fly 40 ft', 17]);
    clean(sim.applyClass('Drakewarden Ranger 2'), 'level 2');
    expect(sim.companions()).toEqual([]);
  });

  it('surfaces an error in a creature\'s code, with MPMB\'s own message', () => {
    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    const script = renderMpmbV13(fixture('test-ranger')).replace('var sz = ', 'throw "boom"; var sz = ');
    expect(sim.importScript(script).ok).toBe(true);
    const r = sim.applyClass('Test Stalker Ranger 3');
    expect([r.error, ...r.alerts, ...r.console].join()).toMatch(/boom/);
  });
});

/** Every creature a design brings from a feature (not from options the player picks), with the level it comes at. */
const featureCreatures = (d: SubclassDesign) => d.features.flatMap((f) => (f.creatures ?? []).map((c) => ({ c, level: f.level })));
const classText = (d: SubclassDesign, level: number) => `${d.name.replace(/^the\s+/i, '')} ${CLASS_FRAMES[d.className].name} ${level}`;

describe('generated creatures', () => {
  for (const name of ['test-artificer', 'test-ranger', 'test-patron']) {
    const design = fixture(name);
    it(`${name}: shows exactly the design's companion pages at every level, 1 to 20 and back down`, () => {
      const sim = sheetWithMods();
      expect(sim.importScript(renderMpmbV13(design))).toEqual({ ok: true, alerts: [], console: [] });
      const spellAbility = classFrame(design.className).abilitySave;
      // The test warlock's own code adds 1 to its spell save DCs (see its Test Ward feature)
      const dcBonus = design.className === 'warlock' ? 1 : 0;
      const levels = [...Array.from({ length: 20 }, (_, i) => i + 1), 14, 9, 6, 3, 1];
      for (const level of levels) {
        clean(sim.applyClass(classText(design, level)), `level ${level}`);
        const pages = sim.companions();
        for (const { c, level: from } of featureCreatures(design)) {
          const page = pages.find((p: any) => p.fields['Comp.Race'] === c.name);
          if (level < from || !c.addPage) {
            expect(page, `${c.name} not on a page at level ${level}`).toBeUndefined();
            continue;
          }
          expect(page, `${c.name} on a page at level ${level}`).toBeTruthy();
          // A creature with special companion rules is changed by them; those are tested with the rules below
          if (c.companionRules) continue;
          expect(creatureProblems(page, c, level, { mods: MASTER_MODS, spellAbility, dcBonus }), `${c.name} at level ${level}`).toEqual([]);
        }
        // A page whose creature was lost is deleted when the design asks, otherwise only cleared
        const lost = featureCreatures(design).filter(({ level: from }) => level < from);
        for (const { c } of lost) expect(pages.some((p: any) => p.fields['Comp.Race'] === c.name), `${c.name} gone at level ${level}`).toBe(false);
      }
      const keep = featureCreatures(design).filter(({ c }) => c.addPage && !c.removePageWhenLost).length;
      clean(sim.applyClass(classText(design, 1)), 'level 1');
      expect(sim.companions().length, 'pages left at level 1 (cleared, not deleted)').toBe(keep);
    });
  }

  /** The companion page as numbers and rows, leaving out names and descriptive texts. */
  const pageState = (p: any) => {
    const f = p.fields;
    const pick = (k: string) => f[k] ?? '';
    return {
      ac: p.ac, hp: pick('Comp.Use.HP.Max'), size: pick('Comp.Desc.Size'), speed: pick('Comp.Use.Speed'), prof: pick('Comp.Use.Proficiency Bonus'),
      hd: `${pick('Comp.Use.HD.Level')}d${pick('Comp.Use.HD.Die')}`, type: pick('Comp.Desc.MonsterType'), header: pick('Comp.Type'), perAction: pick('Comp.Use.Attack.perAction'),
      scores: ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'].map((a) => pick(`Comp.Use.Ability.${a}.Score`)),
      skills: Object.fromEntries(Object.entries(f).filter(([k]) => /^Text\.Comp\.Use\.Skills\.\w+\.Prof$/.test(k))),
      saves: Object.fromEntries(Object.entries(f).filter(([k]) => /^BlueText\.Comp\.Use\.Ability\.\w+\.ST\.Bonus$/.test(k))),
      senses: pick('Comp.Use.Senses'),
      attacks: [1, 2, 3].map((i) => [pick(`Comp.Use.Attack.${i}.Weapon Selection`) ? 'attack' : '', pick(`Comp.Use.Attack.${i}.To Hit`), pick(`Comp.Use.Attack.${i}.Damage`), pick(`Comp.Use.Attack.${i}.Range`)]),
    };
  };

  it('gives a creature built like the Steel Defender exactly the companion page of the official Steel Defender, levels 1 to 20', () => {
    const ours = sheetWithMods();
    const official = sheetWithMods();
    expect(ours.importScript(renderMpmbV13(fixture('test-artificer')))).toEqual({ ok: true, alerts: [], console: [] });
    for (let level = 1; level <= 20; level++) {
      clean(ours.applyClass(`Test Specialist Artificer ${level}`), `ours ${level}`);
      clean(official.applyClass(`Battle Smith Artificer ${level}`), `official ${level}`);
      const a = ours.companions().map(pageState);
      const b = official.companions().map(pageState);
      expect(a, `level ${level}`).toEqual(b);
      const desc = (sim: any) => sim.companions().map((p: any) => [p.fields['Comp.Use.Attack.1.Description'] ?? '', p.fields['Comp.Use.Attack.2.Description'] ?? '']);
      expect(desc(ours), `attack descriptions at level ${level}`).toEqual(desc(official));
    }
  });

  it('gives a creature built like the Drake Companion the companion page of the official Drake Companion, levels 1 to 20, with its max HP updated', () => {
    // The official drake sets its HP formula without forcing the update; ours updates it, so HP is checked against the rules instead.
    const ours = sheetWithMods();
    const official = sheetWithMods();
    expect(ours.importScript(renderMpmbV13(fixture('test-ranger')))).toEqual({ ok: true, alerts: [], console: [] });
    for (const level of [...Array.from({ length: 20 }, (_, i) => i + 1), 11, 3]) {
      clean(ours.applyClass(`Test Stalker Ranger ${level}`), `ours ${level}`);
      clean(official.applyClass(`Drakewarden Ranger ${level}`), `official ${level}`);
      const strip = (s: any) => ({ ...s, hp: undefined });
      // The test ranger also gets a hawk at level 7 (its page stays, cleared, below that); the Drakewarden has none
      const drakes = ours.companions().filter((p: any) => p.fields['Comp.Race'] === 'Test Drake');
      expect(drakes.map(pageState).map(strip), `level ${level}`).toEqual(official.companions().filter((p: any) => p.fields['Comp.Race'] === 'Drake Companion').map(pageState).map(strip));
      for (const p of drakes) expect(p.fields['Comp.Use.HP.Max'], `HP at level ${level}`).toBe(5 + 5 * level);
    }
  });
});

describe('generated creatures of pacts and choices', () => {
  const patron = fixture('test-patron');
  const wisp = patron.pacts!.find((p) => p.name === 'Pact of the Test')!.creatures![0];
  const gift = patron.features.find((f) => f.name === 'Second Test Gift')!;
  const dawn = gift.choices!.find((c) => c.name === 'Dawn')!;
  const moth = dawn.creatures![0];

  it('puts a pact\'s creature on a page with the special companion rules the design gives it, and clears it when the pact changes', () => {
    const sim = sheetWithMods();
    sim.importScript(renderMpmbV13(patron));
    clean(sim.applyClass('Test Patron Warlock 3'), 'level 3');
    clean(sim.chooseClassFeatureOption(['warlock', 'pact boon', 'pact of the test']), 'choosing the pact');
    const page = pageOf(sim, wisp.name);
    expect(page, 'familiar page').toBeTruthy();
    expect(page.creature.typeCompanion).toBe('pact_of_the_chain');
    expect(String(page.fields['Cnote.Left'])).toContain('Pact of the Chain');
    expect(creatureProblems(page, wisp, 3, { mods: MASTER_MODS })).toEqual([]);
    clean(sim.chooseClassFeatureOption(['warlock', 'pact boon', 'pact of the blade']), 'choosing another pact');
    expect(pageOf(sim, wisp.name)).toBeUndefined();
  });

  it('offers a creature of a chosen option in the companion pages\' race list without adding a page', () => {
    const sim = sheetWithMods();
    sim.importScript(renderMpmbV13(patron));
    clean(sim.applyClass('Test Patron Warlock 3'), 'level 3');
    const offered = () => JSON.parse(sim.evaluate('JSON.stringify(Object.keys(CreatureList).filter(function (k) { return CreatureList[k].name === ' + JSON.stringify(moth.name) + '; }))')).length;
    expect(offered()).toBe(0);
    clean(sim.chooseClassFeatureOption(['warlock', 'subclassfeature1.1', 'dawn']), 'choosing Dawn');
    expect(offered()).toBe(1);
    expect(pageOf(sim, moth.name)).toBeUndefined();
    clean(sim.chooseClassFeatureOption(['warlock', 'subclassfeature1.1', 'dusk']), 'choosing Dusk');
    expect(offered()).toBe(0);
  });
});

describe('creature design validation', () => {
  const ranger = fixture('test-ranger');
  const drake = ranger.features[0].creatures![0];
  const withDrake = (change: Partial<Creature>, design: SubclassDesign = ranger) => ({
    ...design,
    features: [{ ...ranger.features[0], creatures: [{ ...drake, ...change }] }, ...ranger.features.slice(1)],
  });
  const issues = (d: unknown) => (SubclassDesignSchema.safeParse(d).error?.issues ?? []).map((i) => i.message).join(' | ');

  it('rejects an attack note for an attack the creature does not have', () => {
    expect(issues(withDrake({ levelChanges: [{ level: 7, attackNotes: [{ attack: 'Claw', note: 'x' }] }] }))).toMatch(/"Claw" is not an attack of Test Drake/);
  });

  it('rejects a later start for an attack that is not in the attack rows', () => {
    const atk = drake.attacks[0];
    const attacks = [atk, { ...atk, name: 'B' }, { ...atk, name: 'C' }, { ...atk, name: 'D', fromLevel: 7 }];
    expect(issues(withDrake({ attacks }))).toMatch(/only the first three attacks/);
  });

  it('rejects the master\'s spell attack for a class without spellcasting', () => {
    const barbarian = { ...ranger, className: 'barbarian' as ClassKey, expandedSpells: undefined };
    const atk = { ...drake.attacks[0], masterSpellAttack: true };
    expect(issues(withDrake({ attacks: [atk] }, barbarian))).toMatch(/the Barbarian has no spell attack/);
  });

  it('rejects two creatures with the same name and modifiers outside MPMB\'s notation', () => {
    const twice = { ...ranger, features: [{ ...ranger.features[0], creatures: [drake, drake] }, ...ranger.features.slice(1)] };
    expect(issues(twice)).toMatch(/defined twice/);
    expect(issues(withDrake({ modifiers: [{ to: 'AC', add: 'Prof; alert(1)', note: 'x' }] }))).toMatch(/a modifier uses/);
    expect(issues(withDrake({ ac: '14+Level' }))).toMatch(/a number plus a modifier/);
  });

  it('keeps the design of every creature in the exported file', async () => {
    const { readDesign } = await import('../src/render/mpmb-v13.js');
    for (const name of ['test-artificer', 'test-ranger', 'test-patron']) {
      const d = JSON.parse(fs.readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8'));
      expect(readDesign(renderMpmbV13(d)), name).toEqual(SubclassDesignSchema.parse(d));
    }
  });
});

describe('generated companion rules', () => {
  const ranger = fixture('test-ranger');
  const bond = ranger.companionTemplates![0];
  const patron = fixture('test-patron');
  const thrall = patron.companionTemplates![0];

  /** A sheet with this class at a level, a new companion page, and the creatures its menu offers for companion rules. */
  function withMenu(design: SubclassDesign | null, cls: string, level: number) {
    const sim = sheetWithMods();
    if (design) expect(sim.importScript(renderMpmbV13(design))).toEqual({ ok: true, alerts: [], console: [] });
    clean(sim.applyClass(`${cls} ${level}`), `${cls} ${level}`);
    const prefix = sim.addCompanionPage();
    const menu = sim.companionMenu(prefix);
    clean(menu, 'companion menu');
    const offered = (menuName: string) => menu.entries.filter((e: any) => e.path[0].startsWith(`Create ${menuName}`)).map((e: any) => e.path[1]).sort();
    const choose = (menuName: string, creature: string) => {
      const e = menu.entries.find((x: any) => x.path[0].startsWith(`Create ${menuName}`) && x.path[1] === creature);
      expect(e, `${creature} offered for ${menuName}`).toBeTruthy();
      clean(sim.chooseCompanionOption(prefix, e.selection), `choosing ${creature}`);
      return () => sim.companions().find((p: any) => p.prefix === prefix);
    };
    return { sim, prefix, offered, choose };
  }

  it('offers exactly the creatures its filter allows: the same as the official rules with that filter', () => {
    const ours = withMenu(ranger, 'Test Stalker Ranger', 3);
    const official = withMenu(null, 'Beast Master Ranger', 3);
    const a = ours.offered(`${bond.name} (Test Stalker feature)`);
    expect(a.length).toBeGreaterThan(10);
    expect(a).toEqual(official.offered("Ranger's Companion (Beast Master feature)"));
    // Worked out from the creature list itself: every undead the sheet knows (WotC v13 content has no Undead Thralls to compare with)
    const thralls = withMenu(patron, 'Test Patron Warlock', 10);
    const undead = JSON.parse(thralls.sim.evaluate('JSON.stringify(Object.keys(CreatureList).filter(function (k) { var t = CreatureList[k].type; return !testSource(k, CreatureList[k], "creaExcl") && !(CurrentVars.extraCreatures && CurrentVars.extraCreatures[k]) && (isArray(t) ? t : [t]).some(function (x) { return /undead/i.test(x); }); }).map(function (k) { return [CreatureList[k].name].concat(CreatureList[k].nameAlt || []); }))')).flat().sort();
    expect(undead.length).toBeGreaterThan(5);
    expect(thralls.offered(`${thrall.name} (The Test Patron feature)`)).toEqual(undead);
  });

  it('changes a creature like the official Ranger\'s Companion does, at every level 3 to 20 and back, and keeps its max HP at the higher of its own and 4 × the ranger level', () => {
    const ours = withMenu(ranger, 'Test Stalker Ranger', 3);
    const official = withMenu(null, 'Beast Master Ranger', 3);
    const ourPage = ours.choose(`${bond.name} (Test Stalker feature)`, 'Wolf');
    const officialPage = official.choose("Ranger's Companion (Beast Master feature)", 'Wolf');
    expect(ourPage().creature.typeCompanion).toBe(companionRuleKey(ranger, bond.name));
    const state = (p: any) => {
      const f = p.fields;
      // Damage is checked against the rules below: sheet v13 drops the wolf's Dex from the official rules' damage, ours keeps it
      return { ac: p.ac, perAction: f['Comp.Use.Attack.perAction'], attacks: [1, 2, 3].map((i) => [f[`Comp.Use.Attack.${i}.To Hit`] ?? '', f[`Comp.Use.Attack.${i}.Description`] ?? '']), mods: Object.fromEntries(Object.entries(f).filter(([k]) => /^BlueText\.Comp\.Use\.(Skills|Ability)\..*Bonus$/.test(k))) };
    };
    for (const level of [...Array.from({ length: 18 }, (_, i) => i + 3), 11, 6, 3]) {
      clean(ours.sim.applyClass(`Test Stalker Ranger ${level}`), `ours ${level}`);
      clean(official.sim.applyClass(`Beast Master Ranger ${level}`), `official ${level}`);
      expect(state(ourPage()), `level ${level}`).toEqual(state(officialPage()));
      expect(ourPage().fields['Comp.Use.HP.Max'], `max HP at level ${level}`).toBe(Math.max(11, 4 * level)); // a wolf has 11 HP
      expect(ourPage().fields['Comp.Use.Attack.1.Damage'], `bite damage at level ${level}`).toBe(`2d4+${2 + profBonus(level)}`); // Dex 15
      const notes = String(ourPage().fields['Cnote.Left']);
      for (const n of bond.notes) expect(notes.includes(n.name), `note "${n.name}" at level ${level}`).toBe((n.minlevel ?? 1) <= level);
    }
    // Its command action goes on the 1st page
    expect(Object.values(ours.sim.fieldValues())).toContain('Test Bond (command)');
  });

  it('changes a creature like the official Undead Thralls do: max HP plus the warlock level, damage plus the proficiency bonus, its own header', () => {
    const ours = withMenu(patron, 'Test Patron Warlock', 10);
    const page = ours.choose(`${thrall.name} (The Test Patron feature)`, 'Zombie');
    for (const level of [10, 14, 20, 12]) {
      clean(ours.sim.applyClass(`Test Patron Warlock ${level}`), `level ${level}`);
      const p = page();
      // A zombie: AC 8, 22 HP, Slam +3 to hit, 1d6+1 bludgeoning
      expect([p.ac, p.fields['Comp.Use.Attack.1.To Hit'], p.fields['Comp.Use.Attack.1.Damage'], p.fields['Comp.Use.HP.Max']], `level ${level}`).toEqual([8, '+3', `1d6+${1 + profBonus(level)}`, 22 + level]);
      expect(p.fields['Comp.Type']).toBe(thrall.header);
    }
  });

  it('applies the subclass\'s own companion rules to its own creature from the start', () => {
    const sim = sheetWithMods();
    expect(sim.importScript(renderMpmbV13(ranger))).toEqual({ ok: true, alerts: [], console: [] });
    const hawk = ranger.features[1].creatures![0];
    for (const level of [7, 11, 15]) {
      clean(sim.applyClass(`Test Stalker Ranger ${level}`), `level ${level}`);
      const page = pageOf(sim, hawk.name);
      expect(page.creature.typeCompanion, `level ${level}`).toBe(companionRuleKey(ranger, bond.name));
      const atk = hawk.attacks[0];
      const pb = profBonus(level);
      const dex = evalMod('Dex', { mods: hawk.scores.map((x) => Math.floor((x - 10) / 2)), prof: 2 }, { mods: MASTER_MODS, prof: pb });
      // Its own proficiency bonus plus the master's, from the rules
      expect(page.fields['Comp.Use.Attack.1.To Hit'], `to hit at level ${level}`).toBe(`+${dex + hawk.proficiencyBonus + pb}`);
      expect(page.fields['Comp.Use.Attack.1.Damage'], `damage at level ${level}`).toBe(`${atk.damage.dice}d${atk.damage.die}+${dex + pb}`);
      expect(page.fields['Comp.Use.HP.Max'], `max HP at level ${level}`).toBe(Math.max(hawk.hp, 4 * level));
      expect(page.ac, `AC at level ${level}`).toBe(13 + pb);
      expect(page.fields['Comp.Use.Attack.perAction'], `attacks at level ${level}`).toBe(level >= 11 ? 2 : 1);
    }
  });

  it('rejects companion rules of a feature the subclass does not have, and a creature with rules nobody defines', () => {
    const issues = (d: unknown) => (SubclassDesignSchema.safeParse(d).error?.issues ?? []).map((i) => i.message).join(' | ');
    expect(issues({ ...ranger, companionTemplates: [{ ...bond, feature: 'Nope' }] })).toMatch(/"Nope" is not a feature of this subclass/);
    const hawk = { ...ranger.features[1].creatures![0], companionRules: 'Unknown Rules' };
    expect(issues({ ...ranger, features: [ranger.features[0], { ...ranger.features[1], creatures: [hawk] }, ...ranger.features.slice(2)] })).toMatch(/"Unknown Rules" is neither companion rules/);
    expect(issues({ ...ranger, companionTemplates: [bond, bond] })).toMatch(/defined twice/);
  });
});
