import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmb } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';

const mpmbDir = process.env.MPMB_DIR!;
const druid: SubclassDesign = SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL('../examples/test-druid.json', import.meta.url), 'utf8')));
const clean = (r: any, what: string) => expect([r.error, ...r.alerts, ...r.console].filter(Boolean), what).toEqual([]);
const pageFeature = druid.features.find((f) => f.wildShapePage)!;
const form = druid.features.flatMap((f) => (f.creatures ?? []).map((c) => ({ c, level: f.level }))).find(({ c }) => c.wildShape)!;
const callback = druid.features.find((f) => f.code?.wildshapeCallback)!;

// The Wild Shape page needs the character's mental scores (it keeps those in a wild shape)
function sheet(withDesign: boolean) {
  const sim = createMpmbSim({ mpmbDir, withWotc: true });
  sim.evaluate('Value("Int", 10); Value("Wis", 16); Value("Cha", 8); Value("Int Mod", 0); Value("Wis Mod", 3); Value("Cha Mod", -1);');
  if (withDesign) expect(sim.importScript(renderMpmb(druid))).toEqual({ ok: true, alerts: [], console: [] });
  return sim;
}
const info = (sim: any) => {
  const f = sim.fieldValues();
  return { uses: f['Wildshapes.Info.Uses'] ?? '', duration: f['Wildshapes.Info.Duration'] ?? '', limitations: f['Wildshapes.Info.Limitations'] ?? '' };
};
const at = (v: string | string[] | undefined, level: number) => (v === undefined ? '' : Array.isArray(v) ? v[level - 1] : v);

/** The entries of the Wild Shape page's "Add Wild Shape" menu, as "submenu > creature". */
function wildShapeMenu(sim: any, prefix: string): string[] {
  sim.evaluate(`event = { target: tDoc.getField(${JSON.stringify(prefix + 'Wildshape.Race.1')}) }; MakeWildshapeMenu();`);
  const out: string[] = [];
  const walk = (items: any[], path: string[]) => {
    for (const x of items ?? []) {
      if (x.oSubMenu) walk(x.oSubMenu, [...path, x.cName]);
      else if (path[0] === 'Add Wild Shape') out.push([...path.slice(1), x.cName].join(' > '));
    }
  };
  walk(JSON.parse(sim.evaluate('JSON.stringify(Menus.wildshape)')), []);
  return out;
}

describe('the Wild Shape page in the MPMB simulation', () => {
  it('shows the official Circle of the Moon\'s uses, duration and limitations at every druid level', () => {
    const sim = sheet(false);
    const moon = JSON.parse(sim.evaluate('JSON.stringify(ClassSubList["druid-circle of the moon"].features["subclassfeature2.wild shape"].wildshapePageInfo)'));
    for (let level = 2; level <= 20; level++) {
      clean(sim.applyClass(`Circle of the Moon Druid ${level}`), `level ${level}`);
      expect(info(sim), `level ${level}`).toEqual({ uses: moon.uses[level - 1], duration: moon.duration[level - 1], limitations: moon.limitations[level - 1] });
    }
  });

  it('fills a form when the player picks one, with the official Brown Bear\'s AC of 11', () => {
    const sim = sheet(false);
    clean(sim.applyClass('Circle of the Moon Druid 6'), 'level 6');
    const prefix = sim.evaluate('DoTemplate("WSfront", "Add")');
    sim.evaluate(`Value(${JSON.stringify(prefix + 'Wildshape.Race.1')}, "Brown Bear");`);
    const f = sim.fieldValues();
    expect([f[`${prefix}Wildshape.1.AC`], f[`${prefix}Wildshape.1.HP Max`], f[`${prefix}Wildshape.1.CR`]]).toEqual([11, 34, '1']);
  });
});

describe('generated wild shape parts', () => {
  it('shows the design\'s uses, duration and limitations on the Wild Shape page from the feature\'s level on, and clears them below it', () => {
    const sim = sheet(true);
    for (const level of [...Array.from({ length: 20 }, (_, i) => i + 1), 9, 2, 1]) {
      clean(sim.applyClass(`Circle of Tests Druid ${level}`), `level ${level}`);
      const w = pageFeature.wildShapePage!;
      const want = level < pageFeature.level ? { uses: '', duration: '', limitations: '' } : { uses: at(w.uses, level), duration: at(w.duration, level), limitations: at(w.limitations, level) };
      expect(info(sim), `level ${level}`).toEqual(want);
    }
  });

  it('keeps one Wild Shape feature on the sheet, with a note that follows the design\'s limitations and duration', () => {
    const sim = sheet(true);
    const w = pageFeature.wildShapePage!;
    for (const level of [2, 10, 20]) {
      const r = sim.applyClass(`Circle of Tests Druid ${level}`);
      clean(r, `level ${level}`);
      expect(r.classFeatures.match(/#◆ Wild Shape#/g), `level ${level}`).toHaveLength(1);
      expect(r.classFeatures, `level ${level}`).toContain(`#[${at(w.limitations, level)}; ${at(w.duration, level)}`);
    }
  });

  it('matches the official Circle of the Moon when built with its values', () => {
    const ours = sheet(true);
    const official = sheet(false);
    for (let level = 2; level <= 20; level++) {
      clean(ours.applyClass(`Circle of Tests Druid ${level}`), `ours ${level}`);
      clean(official.applyClass(`Circle of the Moon Druid ${level}`), `official ${level}`);
      expect(info(ours), `level ${level}`).toEqual(info(official));
    }
  });

  it('offers a creature as a wild shape form under its submenu while the feature is there, and takes it away when the feature goes', () => {
    const sim = sheet(true);
    clean(sim.applyClass(`Circle of Tests Druid ${form.level - 1}`), 'before the feature');
    const prefix = sim.evaluate('DoTemplate("WSfront", "Add")');
    const entry = `${form.c.wildShape!.submenu} > ${form.c.name}`;
    expect(wildShapeMenu(sim, prefix)).not.toContain(entry);
    clean(sim.applyClass(`Circle of Tests Druid ${form.level}`), 'with the feature');
    expect(wildShapeMenu(sim, prefix)).toContain(entry);
    expect(sim.companions().some((p: any) => p.fields['Comp.Race'] === form.c.name), 'not on a companion page').toBe(false);

    sim.evaluate(`Value(${JSON.stringify(prefix + 'Wildshape.Race.1')}, ${JSON.stringify(form.c.name)});`);
    const f = sim.fieldValues();
    expect(f[`${prefix}Wildshape.1.HP Max`]).toBe(form.c.hp);
    // The form's trait shows its shorter wild shape text
    const trait = form.c.traits!.find((t) => typeof t.wildShapeText === 'string')!;
    expect(String(f[`${prefix}Wildshape.1.Traits`])).toContain(`##${trait.name}##. ${trait.wildShapeText}`);
    expect(String(f[`${prefix}Wildshape.1.Traits`])).not.toContain(trait.description);

    clean(sim.applyClass(`Circle of Tests Druid ${form.level - 1}`), 'losing the feature');
    expect(wildShapeMenu(sim, prefix)).not.toContain(entry);
    expect(sim.fieldValues()[`${prefix}Wildshape.Race.1`] ?? '', 'the form is taken off the page').not.toBe(form.c.name);
  });

  it('changes every wild shape with the design\'s code from the feature\'s level on: AC 13 + Wis when that is higher', () => {
    const sim = sheet(true);
    clean(sim.applyClass('Circle of Tests Druid 1'), 'level 1');
    const prefix = sim.evaluate('DoTemplate("WSfront", "Add")');
    sim.evaluate(`Value(${JSON.stringify(prefix + 'Wildshape.Race.1')}, "Brown Bear");`);
    const ac = () => sim.fieldValues()[`${prefix}Wildshape.1.AC`];
    expect(ac(), 'without the feature: the bear\'s own AC').toBe(11);
    clean(sim.applyClass(`Circle of Tests Druid ${callback.level}`), 'with the feature');
    expect(ac(), 'with the feature: 13 + Wis 3').toBe(16);
    expect(sim.evaluate(`Who(${JSON.stringify(prefix + 'Wildshape.1.AC')})`)).toContain('Circle of Tests: Test Forms');
    clean(sim.applyClass('Circle of Tests Druid 1'), 'back to level 1');
    expect(ac(), 'without the feature again').toBe(11);
  });

  it('sets the Wild Shape page directly for a class without a Wild Shape feature of its own', () => {
    const barbarian: SubclassDesign = SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL('../examples/test-barbarian.json', import.meta.url), 'utf8')));
    const shape = { ...barbarian, features: barbarian.features.map((f, i) => (i === 0 ? { ...f, wildShapePage: { uses: '1× per long rest', duration: '10 minutes', limitations: 'a beast of CR 1 or lower' } } : f)) };
    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    expect(sim.importScript(renderMpmb(shape))).toEqual({ ok: true, alerts: [], console: [] });
    const words = barbarian.name.replace(/^the\s+/i, '');
    clean(sim.applyClass(`${words} Barbarian ${shape.features[0].level}`), 'with the feature');
    expect(info(sim)).toEqual({ uses: '1× per long rest', duration: '10 minutes', limitations: 'a beast of CR 1 or lower' });
    clean(sim.applyClass(`${words} Barbarian 1`), 'without');
    expect(info(sim)).toEqual({ uses: '', duration: '', limitations: '' });
  });

  it('rejects a per-level wild shape text without 20 entries', () => {
    const bad = { ...druid, features: druid.features.map((f) => (f === pageFeature ? { ...f, wildShapePage: { limitations: ['max CR 1'] } } : f)) };
    expect(SubclassDesignSchema.safeParse(bad).success).toBe(false);
  });
});
