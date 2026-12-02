import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmbV13 } from '../src/render/mpmb-v13.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES, CLASS_KEYS, classFrame, type ClassKey } from '../src/classes.js';
import { all, expectedSlots, mechanicsOnSheet, slotsOnSheet, spellChoiceEntries, spellListProblems } from './sheet-checks.js';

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
      expect(!!classFrame(k).spellcaster, `${k} has spellcasting`).toBe(!!withWotc.ClassList[k].spellcastingFactor);
      const save = withWotc.ClassList[k].abilitySave;
      expect(classFrame(k).abilitySave, `${k} save DC ability`).toBe(save ? ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'][save - 1] : undefined);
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

      const choices = design.features.flatMap((f) => (f.spellChoices ?? []).map((c) => ({ c, level: f.level })));
      if (choices.length) {
        it('offers each spell to pick from its feature\'s level on, from exactly the list the designer set', () => {
          const sim = createMpmbSim({ mpmbDir, withWotc: true });
          sim.importScript(renderMpmbV13(design));
          const words = design.name.replace(/^the\s+/i, '');
          for (let level = 1; level <= 20; level++) {
            sim.applyClass(`${words} ${CLASS_FRAMES[cls].name} ${level}`);
            const entries = spellChoiceEntries(sim, cls, choices.map((x) => x.c));
            for (const { c, level: from } of choices) {
              const e = entries[c.name];
              expect(!!e, `${c.name} at level ${level}`).toBe(level >= from);
              if (!e) continue;
              expect(e.times ?? 1, `${c.name} count`).toEqual(c.count ?? 1);
              expect(spellListProblems(sim, e, c.from).problems, `${c.name} list`).toEqual([]);
            }
          }
        });
      }

      const sc = design.spellcasting;
      if (sc) {
        it('casts spells from the subclass level on: the spell slots of the rules, the chosen ability, the spells known and the chosen list', () => {
          const sim = createMpmbSim({ mpmbDir, withWotc: true });
          sim.importScript(renderMpmbV13(design));
          const words = design.name.replace(/^the\s+/i, '');
          const ability = { Int: 4, Wis: 5, Cha: 6 }[sc.ability];
          // The class's own save DC stays on the 1st page; a class without one shows the spell save DC there.
          const pageOne = { Int: 4, Wis: 5, Cha: 6 }[classFrame(cls).abilitySave ?? sc.ability];
          for (let level = CLASS_FRAMES[cls].subclassFeatureLevels[0]; level <= 20; level++) {
            const r = sim.applyClass(`${words} ${CLASS_FRAMES[cls].name} ${level}`);
            expect([r.error, ...r.alerts, ...r.console].filter(Boolean), `level ${level}`).toEqual([]);
            expect(slotsOnSheet(sim), `spell slots at level ${level}`).toEqual(expectedSlots(sc.slots, level));
            const cs = JSON.parse(sim.evaluate(`JSON.stringify(CurrentSpells[${JSON.stringify(cls)}])`));
            expect(cs.ability, `spellcasting ability at level ${level}`).toBe(ability);
            expect(sim.fieldValues()['Spell DC 1 Mod'], `save DC on the 1st page at level ${level}`).toBe(pageOne);
            expect(cs.known).toEqual(sc.known);
            expect(cs.typeSp).toBe(typeof sc.known.spells === 'string' ? sc.known.spells : 'known');
          }
          const cs = JSON.parse(sim.evaluate(`JSON.stringify(CurrentSpells[${JSON.stringify(cls)}])`));
          expect(spellListProblems(sim, cs.list, sc.list).problems).toEqual([]);
        });
      }
    });
  }

  it('gives a subclass built like the Eldritch Knight exactly the spellcasting of the official Eldritch Knight, levels 1 to 20', () => {
    // The fighter test subclass copies the Eldritch Knight's spellcasting; the sheet must treat both the same.
    const design = fixture('fighter');
    const ours = createMpmbSim({ mpmbDir, withWotc: true });
    const official = createMpmbSim({ mpmbDir, withWotc: true });
    expect(ours.importScript(renderMpmbV13(design))).toEqual({ ok: true, alerts: [], console: [] });
    const state = (sim: any, cls: string) => {
      const cs = JSON.parse(sim.evaluate('JSON.stringify(CurrentSpells.fighter || null)'));
      if (!cs) return { slots: slotsOnSheet(sim), spellcasting: null };
      const list = (o: unknown) => JSON.parse(sim.evaluate(`JSON.stringify(CreateSpellList(${JSON.stringify(o)}))`)).sort();
      const bonus = (Object.values(cs.bonus) as any[]).flat().map((b) => ({ times: b.times, spells: list(b) }));
      return { slots: slotsOnSheet(sim), spellcasting: { ability: cs.ability, known: cs.known, typeSp: cs.typeSp, factor: cs.factor, spellsTable: cs.spellsTable, list: list(cs.list), bonus }, dc: sim.fieldValues()['Spell DC 1 Mod'], cls };
    };
    for (let level = 1; level <= 20; level++) {
      ours.applyClass(`Test Champion Fighter ${level}`);
      official.applyClass(`Eldritch Knight Fighter ${level}`);
      expect(state(ours, 'fighter'), `level ${level}`).toEqual(state(official, 'fighter'));
    }
    const ek = official.ClassSubList['fighter-eldritch knight'];
    expect(design.features[0].additional).toEqual(ek.features.subclassfeature3.additional);
  });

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
