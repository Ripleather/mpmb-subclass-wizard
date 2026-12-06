// The corrections the Coven subclass needed after generation (its patch script), now made by the generator itself.
// Each one is part of the cumulative test warlock (examples/test-patron.json) and checked here on every level it touches.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmb } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';

const mpmbDir = process.env.MPMB_DIR!;
const raw = () => JSON.parse(fs.readFileSync(new URL('../examples/test-patron.json', import.meta.url), 'utf8'));
const patron: SubclassDesign = SubclassDesignSchema.parse(raw());
const feature = (name: string) => patron.features.find((f) => f.name === name)!;
const clean = (r: any, what: string) => expect([r.error, ...(r.alerts ?? []), ...(r.console ?? [])].filter(Boolean), what).toEqual([]);

function onSheet(design: SubclassDesign = patron) {
  const sim = createMpmbSim({ mpmbDir, withWotc: true });
  expect(sim.importScript(renderMpmb(design))).toEqual({ ok: true, alerts: [], console: [] });
  const level = (n: number) => { const r = sim.applyClass(`Test Patron Warlock ${n}`); clean(r, `level ${n}`); return String(r.classFeatures); };
  const choose = (key: string, option: string) => { const r = sim.chooseClassFeatureOption(['warlock', key, option]); clean(r, `choosing ${option}`); return String(r.classFeatures); };
  const notes = () => String(sim.fieldValues()['Extra.Notes'] ?? '');
  const skillSources = (abbr: string) => JSON.stringify(sim.profs().skill?.[abbr] ?? []);
  const expertiseBox = (abbr: string) => !!sim.evaluate(`tDoc.getField("${abbr} Exp").isBoxChecked(0)`);
  return { sim, level, choose, notes, skillSources, expertiseBox };
}
const messages = (d: unknown) => { const r = SubclassDesignSchema.safeParse(d); return r.success ? [] : r.error.issues.map((i) => i.message); };

describe('a chosen option is shown under the name of its feature', () => {
  it('shows "Feature: Option" in the Class Features section, as the official subclasses do', () => {
    const { level, choose } = onSheet();
    level(1);
    expect(choose('subclassfeature1.1', 'night')).toContain('◆ Second Test Gift: Night#');
  });

  it('keeps the option\'s own name in Limited Features and among the actions', () => {
    const d = raw();
    const night = d.features.find((f: any) => f.name === 'Second Test Gift').choices.find((c: any) => c.name === 'Night');
    night.mechanics.action = 'bonus action';
    night.mechanics.uses = { count: 2, recovery: 'long rest' };
    const { sim, level, choose } = onSheet(SubclassDesignSchema.parse(d));
    level(1);
    choose('subclassfeature1.1', 'night');
    const f = sim.fieldValues();
    expect(Object.entries(f).some(([k, v]) => /^Limited Feature \d+$/.test(k) && v === 'Night')).toBe(true);
    expect(Object.entries(f).some(([k, v]) => /^Bonus Action \d+$/.test(k) && v === 'Night')).toBe(true);
  });
});

describe('a later feature follows the choice of an earlier one (choicesFollow)', () => {
  it('selects the same option when the later feature arrives, and moves along when the player changes the choice', () => {
    const { level, choose, skillSources } = onSheet();
    level(1);
    choose('subclassfeature1.1', 'dawn');
    expect(level(5)).not.toContain('Test Echo');
    expect(level(6)).toContain('◆ Test Echo: Dawn#');
    expect(skillSources('Pers')).toContain('Test Echo: Dawn');
    // Changing the choice at a higher level changes the later feature too, also after the level went down and up again
    level(3);
    level(12);
    const cf = choose('subclassfeature1.1', 'dusk');
    expect(cf).toContain('◆ Second Test Gift: Dusk#');
    expect(cf).toContain('◆ Test Echo: Dusk#');
    expect(cf).not.toContain('Test Echo: Dawn');
    expect(skillSources('Pers')).not.toContain('Test Echo');
    expect(skillSources('Ste')).toContain('Test Echo: Dusk');
  });

  it('rejects a follower without the same options, a follower of a later feature, and a feature that is not there', () => {
    const d = raw();
    const echo = d.features.find((f: any) => f.name === 'Test Echo');
    echo.choices[2].name = 'Midnight';
    expect(messages(d)).toContainEqual(expect.stringContaining('need options with the same names'));
    const e = raw();
    e.features.find((f: any) => f.name === 'Second Test Gift').choicesFollow = 'Test Echo';
    expect(messages(e)).toContainEqual(expect.stringContaining('can only follow an earlier or same-level choice'));
    const g = raw();
    g.features.find((f: any) => f.name === 'Test Echo').choicesFollow = 'Test Nothing';
    expect(messages(g)).toContainEqual(expect.stringContaining('is not a feature of this subclass'));
  });
});

describe('expertise in a skill', () => {
  it('ticks the expertise box from the feature\'s level, gives proficiency where the character had none, and undoes both below it', () => {
    const { level, choose, skillSources, expertiseBox } = onSheet();
    level(1);
    choose('subclassfeature1.1', 'dawn');
    level(5);
    expect(expertiseBox('Pers')).toBe(false);
    level(6);
    expect(expertiseBox('Pers')).toBe(true);
    // Dusk gave no Stealth proficiency before, so its expertise brings proficiency too
    choose('subclassfeature1.1', 'dusk');
    expect(expertiseBox('Ste')).toBe(true);
    expect(skillSources('Ste')).toContain('Test Echo: Dusk');
    expect(expertiseBox('Pers')).toBe(false);
    level(5);
    expect(expertiseBox('Ste')).toBe(false);
    expect(skillSources('Ste')).not.toContain('Test Echo');
  });
});

describe('a feature text that changes at a later level', () => {
  const gift = feature('Test Gift');
  const [first, later] = [gift.description[0], gift.descriptionFromLevel![0].description[0]];

  it('shows the text of the current level on every level 1-20, also when the level goes down again', () => {
    const { level } = onSheet();
    for (const n of [...Array.from({ length: 20 }, (_, i) => i + 1), 9, 5, 1]) {
      const cf = level(n);
      expect(cf.includes(first), `first text at level ${n}`).toBe(n < 6);
      expect(cf.includes(later), `later text at level ${n}`).toBe(n >= 6);
      expect(cf.split('◆ Test Gift#').length - 1, `Test Gift once at level ${n}`).toBe(1);
    }
  });

  it('changes the text of a chosen option at its level', () => {
    const dawn = feature('Test Echo').choices!.find((c) => c.name === 'Dawn')!;
    const { level, choose } = onSheet();
    level(1);
    choose('subclassfeature1.1', 'dawn');
    expect(level(9)).toContain(dawn.description[0]);
    const cf = level(10);
    expect(cf).toContain(dawn.descriptionFromLevel![0].description[0]);
    expect(cf).not.toContain(dawn.description[0]);
  });

  it('rejects a later text at or before the feature\'s own level', () => {
    const d = raw();
    d.features.find((f: any) => f.name === 'Test Gift').descriptionFromLevel[0].level = 1;
    expect(messages(d)).toContainEqual(expect.stringContaining('would never show'));
  });
});

describe('the line that tells how to choose', () => {
  it('is added once, also when the feature text already says it', () => {
    const script = renderMpmb(patron);
    const line = 'Choose Dawn, Dusk or Night using the \\"Choose Feature\\" button above';
    // Second Test Gift has the line in its own text: the generator adds no second one
    const gift = /"subclassfeature1\.1" : \{[\s\S]*?\n\t\t\}/.exec(script)![0];
    expect(gift.split(line).length - 1).toBe(1);
    // Test Echo does not have it: the generator adds it
    const echo = /"subclassfeature6\.1" : \{[\s\S]*?\n\t\t\}/.exec(script)![0];
    expect(echo).toContain('Choose Dawn, Dusk or Night using the \\"Choose Feature\\" button above');
    const { level } = onSheet();
    expect(level(1).split('Choose Dawn, Dusk or Night using the "Choose Feature" button above').length - 1).toBe(1);
  });
});

describe('a spell given from a later level', () => {
  // How many times the sheet applies a "Bonus Spells" entry at the current level, by the sheet's own rule
  // (FunctionsSpells.js: times per class level, 1 without times)
  const times = (sim: any, spell: string) => {
    const lvl = Number(sim.evaluate('CurrentSpells.warlock.level'));
    const e = (Object.values(sim.bonusSpells('warlock')).flat() as any[]).find((b) => b.selection?.[0] === spell);
    if (!e) return 0;
    return !e.times ? 1 : Array.isArray(e.times) ? e.times[Math.min(e.times.length, lvl) - 1] : e.times;
  };

  it('gives a feature\'s spell only from that level on, with its frequency', () => {
    const { sim, level } = onSheet();
    for (const n of [1, 8, 9, 20, 8]) {
      level(n);
      expect(times(sim, 'clairvoyance'), `clairvoyance at level ${n}`).toBe(n >= 9 ? 1 : 0);
    }
    level(9);
    expect((Object.values(sim.bonusSpells('warlock')).flat() as any[]).find((b) => b.selection?.[0] === 'clairvoyance').firstCol).toBe('oncelr');
  });

  it('does the same for an invocation\'s spell', () => {
    const { sim, level } = onSheet();
    level(5);
    const menu = sim.classFeatureMenu('warlock', 'eldritch invocations');
    const spark = menu.entries.find((e: any) => e.name.startsWith('Test Spark'));
    clean(sim.chooseClassFeatureOption(spark.selection), 'choosing Test Spark');
    expect(times(sim, 'levitate')).toBe(1);
    expect(times(sim, 'locate object')).toBe(0);
    level(9);
    expect(times(sim, 'locate object')).toBe(1);
  });
});

describe('a note on the 3rd page from a later level', () => {
  const note = feature('Test Gift').mechanics!.notes!.find((n) => n.fromLevel)!;

  it('is on the 3rd page from its level on, and gone below it, without an extra entry in Class Features', () => {
    const { level, notes } = onSheet();
    for (const n of [1, 5, 6, 14, 20, 5, 6, 1]) {
      const cf = level(n);
      const count = notes().split(`#◆ ${note.name}#`).length - 1;
      expect(count, `note at level ${n}`).toBe(n >= note.fromLevel! ? 1 : 0);
      if (count) expect(notes()).toContain(note.lines[0]);
      expect(cf.split('◆ Test Gift#').length - 1, `one Test Gift entry at level ${n}`).toBe(1);
    }
  });

  it('can only belong to a feature, after its own level', () => {
    const d = raw();
    d.features.find((f: any) => f.name === 'Test Gift').mechanics.notes[0].fromLevel = 1;
    expect(messages(d)).toContainEqual(expect.stringContaining('Number must be greater than or equal to 2'));
    const e = raw();
    e.pacts[0].mechanics = { ...(e.pacts[0].mechanics ?? {}), notes: [{ name: 'x', lines: ['y'], fromLevel: 9 }] };
    expect(messages(e)).toContainEqual(expect.stringContaining('can only belong to a feature of the subclass'));
  });
});

describe('a spell to pick from a list of one', () => {
  it('is selected by the sheet itself, from the level its count starts', () => {
    const d = raw();
    const spark = d.invocations.find((v: any) => v.name === 'Test Spark');
    spark.spells = spark.spells.filter((g: any) => g.spell !== 'Locate Object');
    spark.spellChoices = [{ name: 'Seeing far', from: { spells: ['Clairvoyance'] }, count: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], frequency: 'once per long rest' }];
    const design = SubclassDesignSchema.parse(d);
    expect(renderMpmb(design)).toContain('{ name : "Seeing far", spells : ["clairvoyance"], selection : ["clairvoyance"], times : [0, 0, 0, 0, 0, 0, 0, 0, 1');
    // A list with a choice in it keeps the choice to the player
    expect(renderMpmb(patron)).not.toMatch(/name : "Test Step Cantrip"[^}]*selection/);
  });
});
