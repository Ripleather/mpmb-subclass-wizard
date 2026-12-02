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

function onSheet(design: SubclassDesign) {
  const sim = createMpmbSim({ mpmbDir, withWotc: true });
  expect(sim.importScript(renderMpmb(design))).toEqual({ ok: true, alerts: [], console: [] });
  const level = (n: number) => clean(sim.applyClass(`${design.name.replace(/^the\s+/i, '')} ${CLASS_FRAMES[design.className].name} ${n}`), `level ${n}`);
  /** The columns of the sheet's Ability Scores dialog, by type: [Str, Dex, Con, Int, Wis, Cha]. */
  const stats = () => Object.fromEntries((JSON.parse(sim.evaluate('JSON.stringify(typeof CurrentStats === "object" && CurrentStats.cols || [])')) as any[]).map((c) => [c.type, c.scores.slice(0, 6)]));
  return { sim, level, stats };
}

describe('generated ability scores, hit points and uses', () => {
  const barbarian = fixture('test-barbarian');
  const patron = fixture('test-patron');
  const raise = barbarian.features.find((f) => f.mechanics?.abilityScores?.increase)!;
  const fix = barbarian.features.find((f) => f.mechanics?.abilityScores?.setTo)!;

  it('adds ability score increases, fixed values and maximums to the Ability Scores dialog from the feature\'s level on', () => {
    const { level, stats } = onSheet(barbarian);
    level(raise.level - 1);
    expect(stats().classes ?? [0, 0, 0, 0, 0, 0]).toEqual([0, 0, 0, 0, 0, 0]);
    level(fix.level);
    expect(stats().classes).toEqual(raise.mechanics!.abilityScores!.increase);
    expect(stats().override).toEqual(fix.mechanics!.abilityScores!.setTo);
    level(raise.level - 1);
    expect(stats().override).toEqual([0, 0, 0, 0, 0, 0]);

    const mastery = patron.features.find((f) => f.mechanics?.abilityScores?.maximum)!;
    const p = onSheet(patron);
    p.level(mastery.level);
    expect(p.stats().maximum).toEqual(mastery.mechanics!.abilityScores!.maximum!.map((m) => (typeof m === 'number' && m > 0 ? m : 20)));
  });

  it('limits an increase to the maximum the design sets, as the sheet explains it', () => {
    const { sim, level } = onSheet(barbarian);
    level(raise.level);
    const txt = JSON.parse(sim.evaluate('JSON.stringify(CurrentStats.txts.classes)'));
    expect(Object.entries(txt).find(([k]) => k.includes(raise.name))?.[1]).toMatch(/\+2 Strength to a maximum of 24.*\+2 Constitution to a maximum of 24/);
  });

  it('adds the design\'s extra hit points: a fixed number plus a number per class level', () => {
    const { sim, level } = onSheet(barbarian);
    const hp = barbarian.features.find((f) => f.mechanics?.extraHp)!;
    const extra = hp.mechanics!.extraHp!;
    for (const n of [hp.level, 17, 20]) {
      level(n);
      expect(sim.hitPoints().tooltip, `level ${n}`).toContain(`+ ${(extra.flat ?? 0) + (extra.perClassLevel ?? 0) * n} from ${hp.name}`);
    }
    level(hp.level - 1);
    expect(sim.hitPoints().tooltip).not.toContain(hp.name);
  });

  it('gives a number of uses per class level, with the other way to use it in the recovery column', () => {
    const { sim, level } = onSheet(barbarian);
    const f = barbarian.features.find((x) => Array.isArray(x.mechanics?.uses?.count))!;
    const u = f.mechanics!.uses!;
    for (let n = f.level; n <= 20; n++) {
      level(n);
      const fields = sim.fieldValues();
      const row = Object.keys(fields).find((k) => /^Limited Feature \d+$/.test(k) && fields[k] === u.name)!.split(' ').pop();
      expect([Number(fields[`Limited Feature Max Usages ${row}`]), fields[`Limited Feature Recovery ${row}`]], `level ${n}`).toEqual([(u.count as number[])[n - 1], `Day/${u.alsoWith}`]);
    }
  });
});
