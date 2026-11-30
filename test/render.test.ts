import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { readDesign, renderMpmbV13 } from '../src/render/mpmb-v13.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES } from '../src/classes.js';

const mpmbDir = process.env.MPMB_DIR!;
const testPatron: SubclassDesign = JSON.parse(fs.readFileSync(new URL('../examples/test-patron.json', import.meta.url), 'utf8'));

function imported(design: SubclassDesign) {
  const sim = createMpmbSim({ mpmbDir });
  const script = renderMpmbV13(design);
  return { sim, script, result: sim.importScript(script) };
}

describe('generated warlock subclass', () => {
  it('imports into the sheet without errors or warnings', () => {
    const { result } = imported(testPatron);
    expect(result).toEqual({ ok: true, alerts: [], console: [] });
  });

  it('is found from the class field and shows exactly the features up to each level, 1 to 20', () => {
    const { sim } = imported(testPatron);
    for (let level = 1; level <= 20; level++) {
      const r = sim.applyClass(`Test Patron Warlock ${level}`);
      expect(r.error, `level ${level}`).toBeNull();
      expect(r.alerts, `level ${level}`).toEqual([]);
      expect(r.console, `level ${level}`).toEqual([]);
      expect(r.known.warlock.subclass, `level ${level}`).toBe('warlock-the test patron');
      for (const f of testPatron.features) {
        if (f.level <= level) expect(r.classFeatures, `${f.name} at level ${level}`).toContain(f.name);
        else expect(r.classFeatures, `${f.name} not yet at level ${level}`).not.toContain(f.name);
      }
    }
  });

  it('uses only expanded spells that exist in the base sheet', () => {
    const { sim } = imported(testPatron);
    const missing = (testPatron.expandedSpells ?? []).filter((s) => !sim.SpellsList[s.toLowerCase()]);
    expect(missing).toEqual([]);
    expect(sim.ClassSubList['warlock-the test patron'].spellcastingExtra).toHaveLength(CLASS_FRAMES.warlock.expandedSpellCount);
  });

  it('registers its source', () => {
    const { sim } = imported(testPatron);
    expect(sim.SourceList.SWT.name).toBe('Subclass Wizard Test');
  });

  it('carries its own design, so the wizard can reopen the file', () => {
    expect(readDesign(renderMpmbV13(testPatron))).toEqual(SubclassDesignSchema.parse(testPatron));
  });

  it('survives text that could break JavaScript or the design block', () => {
    const tricky: SubclassDesign = {
      ...testPatron,
      name: "The Seer's \"Eye\"",
      features: [{ name: 'Odd */ Name', level: 1, description: ['Back\\slash, "quotes", */ and a line\nbreak', '</script> and ${template}'] }],
    };
    const { sim, script, result } = imported(tricky);
    expect(result).toEqual({ ok: true, alerts: [], console: [] });
    expect(readDesign(script)).toEqual(SubclassDesignSchema.parse(tricky));
    const r = sim.applyClass(`Seer's "Eye" Warlock 1`);
    expect(r.error).toBeNull();
    expect(r.console).toEqual([]);
    expect(r.classFeatures).toContain('Odd */ Name');
  });
});

describe('design validation', () => {
  it('rejects a warlock feature at a level where warlocks gain no subclass feature', () => {
    const bad = { ...testPatron, features: [{ name: 'X', level: 3, description: ['y'] }] };
    expect(() => SubclassDesignSchema.parse(bad)).toThrow(/levels 1, 6, 10, 14/);
  });

  it('rejects an expanded spell list of the wrong size', () => {
    const bad = { ...testPatron, expandedSpells: ['fly'] };
    expect(() => SubclassDesignSchema.parse(bad)).toThrow(/10 spells/);
  });
});
