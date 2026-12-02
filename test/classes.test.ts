import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmbV13 } from '../src/render/mpmb-v13.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES, CLASS_KEYS, type ClassKey } from '../src/classes.js';
import { all, mechanicsOnSheet } from './sheet-checks.js';

const mpmbDir = process.env.MPMB_DIR!;
const others = CLASS_KEYS.filter((k) => k !== 'warlock');
const fixture = (cls: ClassKey): SubclassDesign => JSON.parse(fs.readFileSync(new URL(`../examples/test-${cls}.json`, import.meta.url), 'utf8'));

describe('subclasses for every class of version 1', () => {
  it('has a frame for each of the 13 classes, and the sheet knows each class (the Artificer with the WotC content loaded)', () => {
    expect([...CLASS_KEYS].sort()).toEqual(['artificer', 'barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard']);
    const base = createMpmbSim({ mpmbDir });
    const withWotc = createMpmbSim({ mpmbDir, withWotc: true });
    for (const k of CLASS_KEYS) {
      if ('needsAddOn' in CLASS_FRAMES[k]) expect(base.ClassList[k], `${k} is an add-on`).toBeFalsy();
      else expect(base.ClassList[k], `${k} in the base sheet`).toBeTruthy();
      expect(withWotc.ClassList[k], `${k} with WotC content`).toBeTruthy();
      expect(withWotc.ClassList[k].name).toBe(CLASS_FRAMES[k].name);
    }
  });

  for (const cls of others) {
    describe(cls, () => {
      const design = fixture(cls);

      it('has a test subclass with a feature at each subclass level of the class', () => {
        expect(design.className).toBe(cls);
        for (const level of CLASS_FRAMES[cls].subclassFeatureLevels) expect(design.features.some((f) => f.level === level), `level ${level}`).toBe(true);
      });

      it('imports with the WotC content loaded and shows exactly the features up to each level, 1 to 20, without errors', () => {
        const sim = createMpmbSim({ mpmbDir, withWotc: true });
        expect(sim.importScript(renderMpmbV13(design))).toEqual({ ok: true, alerts: [], console: [] });
        const words = design.name.replace(/^the\s+/i, '');
        for (let level = 1; level <= 20; level++) {
          const r = sim.applyClass(`${words} ${CLASS_FRAMES[cls].name} ${level}`);
          expect([r.error, ...r.alerts, ...r.console].filter(Boolean), `level ${level}`).toEqual([]);
          for (const f of design.features) {
            expect(r.classFeatures.includes(f.name), `${f.name} at level ${level}`).toBe(f.level <= level);
            // What a feature automates is on the sheet from its level on, and not before
            if (f.mechanics) {
              const seen = mechanicsOnSheet(sim, f.name, f.mechanics);
              expect(seen, `${f.name} automation at level ${level}`).toEqual(all(seen, f.level <= level));
            }
          }
        }
        const sub = sim.ClassSubList[`${cls}-${design.name.toLowerCase()}`];
        expect(sub, 'registered under the class').toBeTruthy();
        for (const s of design.expandedSpells ?? []) expect(sim.SpellsList[s], `spell "${s}" exists`).toBeTruthy();
      });
    });
  }

  it('keeps pact boons and invocations for warlock subclasses', () => {
    const cleric = fixture('cleric');
    const r = SubclassDesignSchema.safeParse({ ...cleric, invocations: [{ name: 'X', description: ['x'] }] });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toMatch(/only a warlock subclass can add invocations/);
  });

  it('allows a feature at a level outside the usual subclass levels, from the first subclass level up to 20', () => {
    const druid = fixture('druid');
    expect(druid.features.some((f) => f.level === 3)).toBe(true);
    expect(SubclassDesignSchema.safeParse({ ...druid, features: [{ name: 'Too early', level: 1, description: ['x'] }] }).success).toBe(false);
    expect(SubclassDesignSchema.safeParse({ ...druid, features: [{ name: 'Late', level: 20, description: ['x'] }] }).success).toBe(true);
  });
});
