import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmb } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES } from '../src/classes.js';

const mpmbDir = process.env.MPMB_DIR!;
const fixture = (name: string): SubclassDesign => SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8')));
const clean = (r: any, what: string) => expect([r.error, ...r.alerts, ...r.console].filter(Boolean), what).toEqual([]);

function onSheet(design: SubclassDesign | null) {
  const sim = createMpmbSim({ mpmbDir, withWotc: true });
  if (design) expect(sim.importScript(renderMpmb(design))).toEqual({ ok: true, alerts: [], console: [] });
  const level = (n: number, cls = design ? `${design.name.replace(/^the\s+/i, '')} ${CLASS_FRAMES[design.className].name}` : '') => clean(sim.applyClass(`${cls} ${n}`), `level ${n}`);
  const notes = () => String(sim.fieldValues()['Extra.Notes'] ?? '');
  /** The top-level entries of the Choose Feature menu and the submenus under them, as "name (selected x of y)". */
  const menuNames = (): string[] => {
    sim.evaluate('MakeClassMenu();');
    const out: string[] = [];
    const walk = (items: any[]) => items?.forEach((x) => { if (x.oSubMenu) { out.push(String(x.cName).split('\t')[0]); walk(x.oSubMenu); } });
    walk(JSON.parse(sim.evaluate('JSON.stringify(Menus.classfeatures || [])')));
    return out;
  };
  return { sim, level, notes, menuNames };
}

describe('generated extra choices (options the player picks several of)', () => {
  const fighter = fixture('test-fighter');
  const feature = fighter.features.find((f) => f.extraChoices)!;
  const x = feature.extraChoices!;

  it('lists the options under their name in the Choose Feature menu, with how many the player may pick at this level', () => {
    const { level, menuNames } = onSheet(fighter);
    level(feature.level);
    expect(menuNames()).toContain(`${x.name} (selected 0 of ${(x.count as number[])[feature.level - 1]})`);
    level(15);
    expect(menuNames()).toContain(`${x.name} (selected 0 of ${(x.count as number[])[14]})`);
    level(feature.level - 1);
    expect(menuNames().some((n) => n.startsWith(x.name))).toBe(false);
  });

  it('lets the player pick options from their level on, and puts each picked option on the 3rd page with its effects', () => {
    const { sim, level, notes } = onSheet(fighter);
    level(feature.level);
    const fKey = String(sim.evaluate(`(function () { var f = ClassSubList[classes.known.fighter.subclass].features; for (var k in f) if (f[k].name === ${JSON.stringify(feature.name)}) return k; })()`));
    const menu = sim.classFeatureMenu('fighter', fKey);
    clean(menu, 'menu');
    const auto = new Set((x.automatic ?? []).map((a) => a.option));
    const inMenu = x.options.filter((o) => !auto.has(o.name));
    expect(menu.entries.map((e: any) => e.name).sort()).toEqual(inMenu.map((o) => o.name).sort());
    for (const o of inMenu) {
      const e = menu.entries.find((m: any) => m.name === o.name);
      expect(e.enabled, `${o.name} at level ${feature.level}`).toBe(!o.level || o.level <= feature.level);
    }
    const parry = x.options.find((o) => o.mechanics?.uses)!;
    clean(sim.chooseClassFeatureOption(menu.entries.find((m: any) => m.name === parry.name).selection), `choosing ${parry.name}`);
    expect(notes()).toContain(parry.name);
    expect(notes()).toContain(parry.description[0]);
    expect(Object.values(sim.fieldValues()).some((v) => String(v) === parry.name)).toBe(true); // its limited feature
    const late = x.options.find((o) => o.level && o.level > feature.level)!;
    level(late.level!);
    const later = sim.classFeatureMenu('fighter', fKey);
    clean(sim.chooseClassFeatureOption(later.entries.find((m: any) => m.name === late.name).selection), `choosing ${late.name}`);
    expect(notes()).toContain(late.name);
    expect(Object.keys(sim.profs().language)).toContain(late.mechanics!.languages![0].toLowerCase());
  });

  it('gives the automatic options from their level on, and takes them away below it', () => {
    const { sim, level, notes } = onSheet(fighter);
    for (const a of x.automatic!) {
      const o = x.options.find((p) => p.name === a.option)!;
      level(a.level! - 1);
      expect(notes()).not.toContain(o.name);
      level(a.level!);
      expect(notes()).toContain(o.name);
      expect(String(sim.fieldValues()['Vision'] ?? '')).toContain(o.mechanics!.vision![0].type);
      level(a.level! - 1);
      expect(notes()).not.toContain(o.name);
      expect(String(sim.fieldValues()['Vision'] ?? '')).not.toContain(o.mechanics!.vision![0].type);
    }
  });
});

describe('generated extra picks from class features (bonusClassExtrachoices)', () => {
  const patron = fixture('test-patron');
  const step = patron.features.find((f) => f.mechanics?.extraClassChoices)!;
  const [own, other] = step.mechanics!.extraClassChoices!;

  it('raises the number of picks of a feature the character has', () => {
    const { level, menuNames } = onSheet(patron);
    level(step.level - 1);
    const before = menuNames().find((n) => n.startsWith('Eldritch Invocation'))!;
    level(step.level);
    const after = menuNames().find((n) => n.startsWith('Eldritch Invocation'))!;
    const total = (s: string) => Number(/of (\d+)\)/.exec(s)![1]);
    // A warlock gains no invocation from level 9 to 10, so the difference is ours
    expect(total(after) - total(before)).toBe(own.count);
  });

  it('offers the options of a feature of another class separately, and the player can pick them', () => {
    const { sim, level, notes, menuNames } = onSheet(patron);
    level(step.level);
    expect(menuNames()).toContain(`Bonus Battle Master Maneuver (selected 0 of ${other.count})`);
    const menu = sim.classFeatureMenu(other.className, other.feature);
    const parry = menu.entries.find((e: any) => e.name === 'Parry');
    clean(sim.chooseClassFeatureOption(parry.selection), 'choosing Parry');
    expect(notes()).toContain('Parry');
    level(step.level - 1);
    expect(menuNames().some((n) => n.startsWith('Bonus Battle Master'))).toBe(false);
  });
});

describe('generated general code and the remaining code hooks', () => {
  const patron = fixture('test-patron');
  const withCode = (k: string) => patron.features.find((f) => (f.code as any)?.[k])!;

  it('runs eval when the feature is gained and removeeval when it is lost', () => {
    const f = withCode('eval');
    const { level, notes } = onSheet(patron);
    level(f.level - 1);
    expect(notes()).not.toContain('my patron watches over me');
    level(f.level);
    expect(notes()).toContain('my patron watches over me');
    level(f.level - 1);
    expect(notes()).not.toContain('my patron watches over me');
  });

  it('runs changeeval on every level change, also when the feature is lost', () => {
    const f = withCode('changeeval');
    const { sim, level } = onSheet(patron);
    const speed = () => sim.profs().speed?.allModes?.['Test Ward: level speed'];
    level(f.level);
    expect(speed()).toBe('+5');
    level(14);
    expect(speed()).toBe('+10');
    level(f.level - 1);
    expect(speed()).toBeUndefined();
  });

  it('adds spells to the class spell list through spellList', () => {
    const list = (design: SubclassDesign | null, cls: string) => {
      const { sim, level } = onSheet(design);
      level(1, cls);
      return JSON.parse(sim.evaluate('JSON.stringify(CreateSpellList(CurrentSpells.warlock.list, false, CurrentSpells.warlock.extra, false, "warlock", CurrentSpells.warlock.typeSp))')) as string[];
    };
    const ours = list(patron, 'Test Patron Warlock');
    const official = list(null, 'Fiend Warlock');
    expect(official).not.toContain('bless');
    expect(ours).toContain('bless');
  });

  it('changes a creature on a companion page through creatureCallback, and undoes it when the creature goes', () => {
    const f = withCode('creatureCallback');
    const { sim, level } = onSheet(patron);
    level(f.level);
    const page = sim.companions().find((p: any) => p.creature === 'test shade' || /Test Shade/i.test(String(p.fields['Comp.Race'])));
    expect(page, 'Test Shade page').toBeTruthy();
    expect(String(page.fields['Comp.Use.Features'])).toContain('This undead shimmers');
    level(f.level - 1);
    expect(sim.companions().filter((p: any) => String(p.fields['Comp.Use.Features'] ?? '').includes('This undead shimmers'))).toEqual([]);
  });

  it('changes a Pact of the Chain familiar through companionCallback, and undoes it when the familiar is reset', () => {
    const f = withCode('companionCallback');
    const { sim, level } = onSheet(patron);
    level(f.level);
    clean(sim.chooseClassFeatureOption(['warlock', 'pact boon', 'pact of the chain']), 'pact of the chain');
    const prefix = sim.addCompanionPage();
    const menu = sim.companionMenu(prefix);
    const imp = menu.entries.find((e: any) => /chain/i.test(e.path[0]) && e.path[e.path.length - 1] === 'Imp');
    expect(imp, `menu: ${menu.entries.map((e: any) => e.path.join(' > ')).slice(0, 40).join(' | ')}`).toBeTruthy();
    clean(sim.chooseCompanionOption(prefix, imp.selection), 'choosing Imp');
    const page = () => sim.companions().find((p: any) => p.prefix === prefix);
    expect(String(page().fields['Comp.Use.Features'])).toContain('My familiar shares my patron');
    const reset = sim.companionMenu(prefix).entries.find((e: any) => /reset|remove|change back/i.test(e.path.join(' ')) && /chain|familiar/i.test(e.path.join(' ')));
    expect(reset, `menu: ${sim.companionMenu(prefix).entries.map((e: any) => e.path.join(' > ')).filter((t: string) => !/^Create/.test(t)).join(' | ')}`).toBeTruthy();
    clean(sim.chooseCompanionOption(prefix, reset.selection), 'resetting the familiar');
    expect(String(page().fields['Comp.Use.Features'] ?? '')).not.toContain('My familiar shares my patron');
  });
});

describe('design checks for extra choices and code', () => {
  const fighter = () => JSON.parse(fs.readFileSync(new URL('../examples/test-fighter.json', import.meta.url), 'utf8'));
  const messages = (d: unknown) => { const r = SubclassDesignSchema.safeParse(d); return r.success ? [] : r.error.issues.map((i) => i.message); };
  const withX = (change: (x: any) => void) => { const d = fighter(); change(d.features.find((f: any) => f.extraChoices).extraChoices); return d; };

  it('rejects an option whose name the sheet uses for a feature attribute', () => {
    expect(messages(withX((x) => { x.options[0].name = 'Description'; }))).toContainEqual(expect.stringContaining('feature attribute'));
  });
  it('rejects an automatic option that is not one of the options', () => {
    expect(messages(withX((x) => { x.automatic[0].option = 'Test Nothing'; }))).toContainEqual(expect.stringContaining('is not an option'));
  });
  it('rejects options that start before the feature', () => {
    expect(messages(withX((x) => { x.options[0].level = 2; }))).toContainEqual(expect.stringContaining('cannot start earlier'));
  });
  it('rejects general code that is not valid JavaScript', () => {
    const d = fighter();
    d.features[0].code = { changeeval: { code: 'if (lvl[1] > 3 {', explanation: 'broken' } };
    expect(messages(d)).toContainEqual(expect.stringContaining('changeeval code is not valid JavaScript'));
  });
});
