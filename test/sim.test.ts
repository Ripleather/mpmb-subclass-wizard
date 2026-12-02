import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { CLASS_FRAMES } from '../src/classes.js';

const mpmbDir = process.env.MPMB_DIR!;
const lolth = fs.readFileSync(
  path.join(mpmbDir, 'additional content/Subclasses', "Warlock - Lolth [Mike Mearls' tweet, transcribed by MPMB].js"),
  'utf8',
);

// The simulation is only trustworthy if it accepts what works in the real sheet and rejects what does not.
describe('MPMB simulation', () => {
  it('imports and applies a published warlock subclass without errors', () => {
    const sim = createMpmbSim({ mpmbDir });
    expect(sim.importScript(lolth)).toEqual({ ok: true, alerts: [], console: [] });
    const r = sim.applyClass('Lolth Warlock 14');
    expect(r.error).toBeNull();
    expect(r.alerts).toEqual([]);
    expect(r.console).toEqual([]);
    expect(r.known.warlock.subclass).toBe('warlock-lolth');
    expect(r.classFeatures).toContain("Spider Queen's Chosen");
  });

  it('rejects a script with a syntax error, with MPMB\'s own message', () => {
    const sim = createMpmbSim({ mpmbDir });
    const r = sim.importScript(lolth.slice(0, -40));
    expect(r.ok).toBe(false);
    expect(r.alerts.join()).toMatch(/faulty/);
  });

  it('rejects a script that fails when run', () => {
    const sim = createMpmbSim({ mpmbDir });
    const r = sim.importScript('AddSubClass("warlock", "x", { features : undefinedThing });');
    expect(r.ok).toBe(false);
    expect(r.alerts.join()).toMatch(/undefinedThing/);
  });

  it('surfaces errors that only appear when the subclass is chosen on the sheet', () => {
    const sim = createMpmbSim({ mpmbDir });
    const broken = lolth.replace(/"subclassfeature1"\s*:\s*\{/, '"subclassfeature1" : { eval : function () { throw "boom"; },');
    expect(broken).not.toBe(lolth);
    expect(sim.importScript(broken).ok).toBe(true);
    const r = sim.applyClass('Lolth Warlock 3');
    expect([r.error, ...r.alerts, ...r.console].join()).toMatch(/(produced an error|produces the error)[\s\S]*boom/); // v13 and v14 word it differently
  });

  it('class frames match MPMB\'s ClassList', () => {
    const sim = createMpmbSim({ mpmbDir });
    // Add-on classes (the Artificer) are checked with the WotC content loaded in classes.test.ts
    for (const key of (Object.keys(CLASS_FRAMES) as (keyof typeof CLASS_FRAMES)[]).filter((k) => !('needsAddOn' in CLASS_FRAMES[k]))) {
      expect(sim.ClassList[key], `${key} exists in the base sheet`).toBeTruthy();
    }
  });
});
