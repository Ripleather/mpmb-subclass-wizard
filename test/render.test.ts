import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { readDesign, renderMpmb } from '../src/render/mpmb.js';
import { SPELL_FREQUENCIES, SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES } from '../src/classes.js';
import { all, creatureProblems, mechanicsOnSheet, spellChoiceEntries, spellListProblems } from './sheet-checks.js';

const mpmbDir = process.env.MPMB_DIR!;
const testPatron: SubclassDesign = JSON.parse(fs.readFileSync(new URL('../examples/test-patron.json', import.meta.url), 'utf8'));

// Generated content is always tested with MPMB's WotC content loaded (PHB, XGtE, TCoE, ...), as players use the sheet.
function imported(design: SubclassDesign) {
  const sim = createMpmbSim({ mpmbDir, withWotc: true });
  const script = renderMpmb(design);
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

  it('uses only expanded spells that exist in the sheet', () => {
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
    expect(readDesign(renderMpmb(testPatron))).toEqual(SubclassDesignSchema.parse(testPatron));
  });

  it('survives text that could break JavaScript or the design block', () => {
    const tricky: SubclassDesign = {
      ...testPatron,
      name: "The Seer's \"Eye\"",
      features: [{ name: 'Odd */ Name', level: 1, description: ['Back\\slash, "quotes", */ and a line\nbreak', '</script> and ${template}'] }],
      companionTemplates: undefined, // its companion rules belong to a feature that is gone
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
  it('accepts a feature at any level the subclass has, and rejects levels outside 1 to 20', () => {
    expect(SubclassDesignSchema.safeParse({ ...testPatron, companionTemplates: undefined, features: [{ name: 'X', level: 3, description: ['y'] }] }).success).toBe(true);
    for (const level of [0, 21, 2.5]) {
      expect(() => SubclassDesignSchema.parse({ ...testPatron, companionTemplates: undefined, features: [{ name: 'X', level, description: ['y'] }] }), `level ${level}`).toThrow(/from level 1 up to 20/);
    }
  });

  it('rejects an expanded spell list of the wrong size', () => {
    const bad = { ...testPatron, expandedSpells: ['fly'] };
    expect(() => SubclassDesignSchema.parse(bad)).toThrow(/10 spells/);
  });
});

describe('generated pacts and invocations', () => {
  const menu = (sim: any, feature: string) => {
    const m = sim.classFeatureMenu('warlock', feature);
    expect(m.error).toBeNull();
    expect(m.console).toEqual([]);
    return m.entries as { name: string; enabled: boolean; selection: string[] }[];
  };
  const entry = (sim: any, feature: string, name: string) => {
    const e = menu(sim, feature).find((x) => x.name.startsWith(name));
    expect(e, `${name} in the ${feature} menu`).toBeTruthy();
    return e!;
  };
  const choose = (sim: any, e: { selection: string[] }) => {
    const r = sim.chooseClassFeatureOption(e.selection);
    expect(r.error).toBeNull();
    expect(r.alerts).toEqual([]);
    expect(r.console).toEqual([]);
    return r;
  };

  it('adds the new pact to the Pact Boon choices, and choosing it puts it on the sheet', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 3');
    const r = choose(sim, entry(sim, 'pact boon', 'Pact of the Test'));
    expect(r.classFeatures).toContain('Pact of the Test');
  });

  it('greys out an invocation until both its level and its pact are met', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 5');
    expect(entry(sim, 'eldritch invocations', 'Test Bond').enabled, 'level 5 without the pact').toBe(false);
    choose(sim, entry(sim, 'pact boon', 'Pact of the Test'));
    expect(entry(sim, 'eldritch invocations', 'Test Bond').enabled, 'level 5 with the pact').toBe(true);
    sim.applyClass('Test Patron Warlock 4');
    expect(entry(sim, 'eldritch invocations', 'Test Bond').enabled, 'level 4 with the pact').toBe(false);
  });

  it('offers a patron-only invocation to this subclass and to no other', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Fiend Warlock 5');
    expect(entry(sim, 'eldritch invocations', 'Test Whisper').enabled, 'the Fiend').toBe(false);
    sim.applyClass('Test Patron Warlock 5');
    expect(entry(sim, 'eldritch invocations', 'Test Whisper').enabled, 'The Test Patron').toBe(true);
  });

  it('checks an official pact as a prerequisite', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Fiend Warlock 3');
    expect(entry(sim, 'eldritch invocations', 'Test Chain Link').enabled).toBe(false);
    choose(sim, entry(sim, 'pact boon', 'Pact of the Chain'));
    expect(entry(sim, 'eldritch invocations', 'Test Chain Link').enabled).toBe(true);
  });

  it('puts each chosen invocation on the sheet without errors', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 20');
    choose(sim, entry(sim, 'pact boon', 'Pact of the Test'));
    for (const inv of testPatron.invocations ?? []) {
      if (inv.prerequisites?.pact === 'Pact of the Chain') continue; // needs a different pact
      const e = entry(sim, 'eldritch invocations', inv.name);
      expect(e.enabled, inv.name).toBe(true);
      expect(choose(sim, e).extraNotes).toContain(inv.name);
    }
  });

  it('rejects an invocation that requires a pact nobody defines', () => {
    const bad = { ...testPatron, invocations: [{ name: 'X', description: ['y'], prerequisites: { pact: 'Pact of the Nothing' } }] };
    expect(() => SubclassDesignSchema.parse(bad)).toThrow(/Pact of the Nothing/);
  });
});

describe('generated spell grants', () => {
  // Fixed spells: entries with a selection. Spells to pick from a list have none.
  const grants = (sim: any) => (Object.values(sim.bonusSpells('warlock')).flat() as { name: string; selection?: string[]; firstCol?: string }[]).filter((g): g is { name: string; selection: string[]; firstCol?: string } => !!g.selection);

  it('uses only granted spells that exist in the sheet', () => {
    const { sim } = imported(testPatron);
    const all = [...testPatron.features, ...(testPatron.invocations ?? [])].flatMap((x) => x.spells ?? []);
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((g) => !sim.SpellsList[g.spell.toLowerCase()])).toEqual([]);
  });

  it('adds a feature\'s spells from the feature\'s level on, marked with how often they can be cast', () => {
    const { sim } = imported(testPatron);
    const expected = (level: number) =>
      Object.fromEntries(
        testPatron.features
          .filter((f) => f.level <= level)
          .flatMap((f) => f.spells ?? [])
          .map((g) => [g.spell.toLowerCase(), SPELL_FREQUENCIES[g.frequency] ?? undefined]),
      );
    for (const level of [5, 6, 5]) {
      const r = sim.applyClass(`Test Patron Warlock ${level}`);
      expect(r.console).toEqual([]);
      expect(Object.fromEntries(grants(sim).map((g) => [g.selection[0], g.firstCol])), `level ${level}`).toEqual(expected(level));
    }
    expect(Object.keys(expected(6)).length).toBeGreaterThan(Object.keys(expected(5)).length);
  });

  it('adds an invocation\'s spell once the invocation is chosen', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 5');
    const spark = sim.classFeatureMenu('warlock', 'eldritch invocations').entries.find((e: any) => e.name.startsWith('Test Spark'));
    const r = sim.chooseClassFeatureOption(spark.selection);
    expect(r.console).toEqual([]);
    expect(grants(sim).find((g) => g.selection[0] === 'levitate')?.firstCol).toBe('oncesr');
  });
});

describe('generated spells to pick', () => {
  const stepChoices = testPatron.features.find((f) => f.name === 'Test Step')!.spellChoices!;
  const spark = testPatron.invocations!.find((i) => i.name === 'Test Spark')!;

  it('offers a feature\'s spell to pick from the feature\'s level on, from exactly the list the designer set', () => {
    const { sim } = imported(testPatron);
    for (const level of [9, 10, 9]) {
      expect(sim.applyClass(`Test Patron Warlock ${level}`).console).toEqual([]);
      const e = spellChoiceEntries(sim, 'warlock', stepChoices)['Test Step Cantrip'];
      expect(!!e, `level ${level}`).toBe(level >= 10);
      if (e) expect(spellListProblems(sim, e, stepChoices[0].from).problems).toEqual([]);
    }
  });

  it('offers an invocation\'s spells to pick once the invocation is chosen, as often as set and marked with how often they can be cast', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 5');
    const c = spark.spellChoices![0];
    expect(spellChoiceEntries(sim, 'warlock', [c])[c.name]).toBeUndefined();
    const entry = sim.classFeatureMenu('warlock', 'eldritch invocations').entries.find((e: any) => e.name.startsWith('Test Spark'));
    expect(sim.chooseClassFeatureOption(entry.selection).console).toEqual([]);
    const e = spellChoiceEntries(sim, 'warlock', [c])[c.name];
    expect(e.times).toBe(c.count);
    expect(e.firstCol).toBe(SPELL_FREQUENCIES[c.frequency!]);
    const { problems, spells } = spellListProblems(sim, e, c.from);
    expect(problems).toEqual([]);
    expect(spells).toContain('find familiar');
  });

  it('shows a per-level note after the feature name, changing with the level', () => {
    const { sim } = imported(testPatron);
    const ward = testPatron.features.find((f) => f.name === 'Test Ward')!;
    for (const level of [6, 10, 14]) {
      const r = sim.applyClass(`Test Patron Warlock ${level}`);
      expect(r.classFeatures, `level ${level}`).toContain((ward.additional as string[])[level - 1]);
    }
  });

  it('rejects spellcasting for a subclass of a class that has its own', () => {
    const r = SubclassDesignSchema.safeParse({ ...testPatron, spellcasting: { ability: 'Cha', slots: { kind: 'standard', factor: 3 }, known: { cantrips: 2 }, list: { classes: ['wizard'] } } });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toMatch(/has spellcasting of its own/);
  });
});

describe('generated new and changed spells', () => {
  const spell = (sim: any, key: string) => sim.spell(key);
  const warlockList = (sim: any, level: number) => JSON.parse(sim.evaluate(`JSON.stringify(CreateSpellList({ "class" : "warlock", level : [${level}, ${level}] }))`)) as string[];

  it('adds new spells without overwriting an existing spell', () => {
    const fresh = createMpmbSim({ mpmbDir, withWotc: true });
    for (const s of testPatron.newSpells ?? []) expect(fresh.SpellsList[s.name.toLowerCase()], `${s.name} is new`).toBeUndefined();
    const { sim } = imported(testPatron);
    expect(sim.SpellsList['test bolt'].name).toBe('Test Bolt');
    expect(sim.SpellsList['test bolt'].source).toEqual([['SWT', 0]]);
  });

  it('puts a new spell on the spell lists of the classes the designer chose, and only there', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 5');
    expect(warlockList(sim, 1)).toContain('test bolt');
    expect(warlockList(sim, 0)).not.toContain('test ward light');
  });

  it('shows a new spell on the sheet with the fields the designer set', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 5');
    const s = spell(sim, 'test bolt');
    expect([s.level, s.school, s.time, s.range, s.components, s.duration, s.save]).toEqual([1, 'Evoc', '1 a', '60 ft', 'V,S', 'Instantaneous', 'Dex']);
    expect(s.description).toBe('1 crea 3d6+1d6/SL Force dmg; save halves');
  });

  it('grants a new spell like any other spell', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 1');
    const bonus = Object.values(sim.bonusSpells('warlock')).flat() as any[];
    expect(bonus.find((b) => b.selection[0] === 'test ward light')?.firstCol).toBe('atwill');
  });

  it('changes an existing spell from the feature\'s level on, and explains the change', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 5');
    expect(spell(sim, 'misty step').time).toBe('1 bns');
    expect(sim.applyClass('Test Patron Warlock 6').console).toEqual([]);
    const s = spell(sim, 'misty step');
    expect(s.time).toBe('1 rea');
    expect(Object.values(s.changesObj).join()).toContain('as a reaction when a creature I can see hits me');
    sim.applyClass('Test Patron Warlock 5');
    expect(spell(sim, 'misty step').time).toBe('1 bns');
  });

  it('changes an existing spell once an invocation is chosen', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 5');
    expect(spell(sim, 'eldritch blast').range).toBe('120 ft');
    const spark = sim.classFeatureMenu('warlock', 'eldritch invocations').entries.find((e: any) => e.name.startsWith('Test Spark'));
    expect(sim.chooseClassFeatureOption(spark.selection).console).toEqual([]);
    expect(spell(sim, 'eldritch blast').range).toBe('300 ft');
  });

  it('rejects a spell change that changes nothing', () => {
    const bad = { ...testPatron, features: [{ name: 'X', level: 1, description: ['y'], spellChanges: [{ spell: 'shield', changes: 'nothing' }] }] };
    expect(() => SubclassDesignSchema.parse(bad)).toThrow(/at least one of/);
  });
});

describe('the WotC content in the simulation', () => {
  it('applies the official Hexblade cleanly, so the WotC content itself is sound in the simulation', () => {
    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    for (const level of [1, 6, 10, 14, 20]) {
      const r = sim.applyClass(`Hexblade Warlock ${level}`);
      expect([r.error, ...r.alerts, ...r.console].filter(Boolean), `level ${level}`).toEqual([]);
      expect(r.known.warlock.subclass).toMatch(/^warlock-(the )?hexblade$/); // v14 renamed the key
    }
  });
});

describe('a PHB spell changed by a feature', () => {
  const spell = (sim: any, key: string) => sim.spell(key);

  it('changes Hex from the feature\'s level on, and explains the change', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 9');
    const original = spell(sim, 'hex');
    expect(original.range).toBe('90 ft');
    expect(sim.applyClass('Test Patron Warlock 10').console).toEqual([]);
    const changed = spell(sim, 'hex');
    expect(changed.range).toBe('60 ft');
    expect(changed.description).toContain('or bless');
    expect(Object.values(changed.changesObj).join()).toContain('bless a willing creature');
    sim.applyClass('Test Patron Warlock 9');
    expect(spell(sim, 'hex')).toEqual(original);
  });
});

// Every step adds to the same test subclass; this checks that all of it works at the same time.
describe('everything together', () => {
  it('works at level 20 with the new pact and every invocation chosen', () => {
    const { sim, result } = imported(testPatron);
    expect(result).toEqual({ ok: true, alerts: [], console: [] });
    const clean = (r: any, what: string) => expect([r.error, ...r.alerts, ...r.console].filter(Boolean), what).toEqual([]);
    const spell = (key: string) => sim.spell(key);
    const menu = (feature: string, name: string) => {
      const m = sim.classFeatureMenu('warlock', feature);
      clean(m, `${feature} menu`);
      return m.entries.find((e: any) => e.name.startsWith(name));
    };

    const r = sim.applyClass('Test Patron Warlock 20');
    clean(r, 'level 20');
    for (const f of testPatron.features) expect(r.classFeatures, f.name).toContain(f.name);

    const pact = sim.chooseClassFeatureOption(menu('pact boon', 'Pact of the Test').selection);
    clean(pact, 'choosing the pact');
    expect(pact.classFeatures).toContain('Pact of the Test');

    let notes = '';
    for (const inv of testPatron.invocations ?? []) {
      if (inv.prerequisites?.pact === 'Pact of the Chain') {
        expect(menu('eldritch invocations', inv.name).enabled, `${inv.name} needs another pact`).toBe(false);
        continue;
      }
      const e = menu('eldritch invocations', inv.name);
      expect(e.enabled, inv.name).toBe(true);
      const c = sim.chooseClassFeatureOption(e.selection);
      clean(c, `choosing ${inv.name}`);
      notes = c.extraNotes;
    }
    for (const inv of (testPatron.invocations ?? []).filter((i) => i.prerequisites?.pact !== 'Pact of the Chain')) {
      expect(notes, inv.name).toContain(inv.name);
    }

    const bonus = Object.fromEntries((Object.values(sim.bonusSpells('warlock')).flat() as any[]).filter((b) => b.selection).map((b) => [b.selection[0], b.firstCol]));
    for (const g of [...testPatron.features, ...(testPatron.invocations ?? [])].flatMap((x) => x.spells ?? [])) {
      expect(bonus[g.spell.toLowerCase()], `granted ${g.spell}`).toBe(SPELL_FREQUENCIES[g.frequency] ?? undefined);
    }

    const allChoices = [...testPatron.features, ...(testPatron.invocations ?? [])].flatMap((x) => x.spellChoices ?? []);
    expect(allChoices.length).toBeGreaterThan(1);
    const picks = spellChoiceEntries(sim, 'warlock', allChoices);
    for (const c of allChoices) {
      expect(picks[c.name], `spell to pick ${c.name}`).toBeTruthy();
      expect(spellListProblems(sim, picks[c.name], c.from).problems, `${c.name} list`).toEqual([]);
    }
    for (const f of testPatron.features.filter((x) => Array.isArray(x.additional))) expect(r.classFeatures, `${f.name} note`).toContain((f.additional as string[])[19]);

    const list1 = JSON.parse(sim.evaluate('JSON.stringify(CreateSpellList({ "class" : "warlock", level : [1, 1] }))'));
    expect(list1).toContain('test bolt');
    expect(spell('misty step').time).toBe('1 rea');
    expect(spell('eldritch blast').range).toBe('300 ft');
    expect(spell('hex').range).toBe('60 ft');
    expect(spell('fly').description).toContain('+10 ft (Test Mastery)');
    const eb = sim.attack('Eldritch Blast');
    clean(eb, 'Eldritch Blast attack');
    expect(eb.description).toContain('Target glows (Test Gift)');
    expect(eb.damage).toMatch(/\+2$/);

    const choice = testPatron.features.flatMap((f) => f.choices ?? []).find((c) => c.name === 'Night')!;
    const night = sim.classFeatureMenu('warlock', 'subclassfeature1.1').entries.find((e: any) => e.name === 'Night');
    clean(sim.chooseClassFeatureOption(night.selection), 'choosing Night');
    const nightSeen = mechanicsOnSheet(sim, choice.name, choice.mechanics!, 20);
    expect(nightSeen, 'Night at level 20').toEqual(all(nightSeen, true));
    // The 6th-level feature follows the choice of Second Test Gift, with its own mechanics
    const echoNight = testPatron.features.find((f) => f.name === 'Test Echo')!.choices!.find((c) => c.name === 'Night')!;
    const echoSeen = mechanicsOnSheet(sim, `Test Echo: ${echoNight.name}`, echoNight.mechanics!, 20);
    expect(echoSeen, 'Test Echo: Night at level 20').toEqual(all(echoSeen, true));

    const owners = [...testPatron.features, ...(testPatron.pacts ?? []), ...(testPatron.invocations ?? []).filter((i) => i.prerequisites?.pact !== 'Pact of the Chain')];
    for (const o of owners.filter((x) => x.mechanics)) {
      const seen = mechanicsOnSheet(sim, o.name, o.mechanics!, 20);
      expect(seen, `${o.name} mechanics at level 20`).toEqual(all(seen, true));
    }

    // Creatures: the features' creatures and the new pact's familiar, each on its own companion page
    const parsed = SubclassDesignSchema.parse(testPatron);
    const creatures = [...parsed.features.flatMap((f) => f.creatures ?? []), ...(parsed.pacts ?? []).flatMap((p) => p.creatures ?? [])].filter((c) => c.addPage);
    expect(creatures.length).toBeGreaterThan(1);
    const pages = sim.companions();
    for (const c of creatures) {
      const page = pages.find((p: any) => p.fields['Comp.Race'] === c.name);
      expect(page, `${c.name} on a companion page`).toBeTruthy();
      // The test warlock's code adds 1 to its spell save DCs
      expect(creatureProblems(page, c, 20, { mods: {}, spellAbility: 'Cha', dcBonus: 1 }), `${c.name} at level 20`).toEqual([]);
    }
  });
});

describe('invocation menu grouping', () => {
  it('groups each invocation under what it is specific to: a pact first, then this patron', () => {
    const script = renderMpmb(testPatron);
    const submenuOf = (name: string) => new RegExp(`AddWarlockInvocation\\("${name}[^"]*", \\{[^}]*?submenu : "([^"]+)"`).exec(script)?.[1];
    expect(submenuOf('Test Bond')).toBe('[improves Pact of the Test]');
    expect(submenuOf('Test Chain Link')).toBe('[improves Pact of the Chain]');
    expect(submenuOf('Test Whisper')).toBe('[The Test Patron only]');
    expect(submenuOf('Test Spark')).toBeUndefined();
  });
});

describe('generated feature mechanics', () => {
  it('puts each feature\'s mechanics on the sheet from its level on, and removes them below it', () => {
    const { sim } = imported(testPatron);
    const withMechanics = testPatron.features.filter((f) => f.mechanics);
    expect(withMechanics.length).toBeGreaterThan(2);
    for (const level of [1, 5, 6, 9, 10, 13, 14, 20, 13, 9, 5]) {
      const r = sim.applyClass(`Test Patron Warlock ${level}`);
      expect([r.error, ...r.alerts, ...r.console].filter(Boolean), `level ${level}`).toEqual([]);
      for (const f of withMechanics) {
        const seen = mechanicsOnSheet(sim, f.name, f.mechanics!, level);
        expect(seen, `${f.name} at level ${level}`).toEqual(all(seen, f.level <= level));
      }
    }
  });

  it('puts a pact\'s mechanics on the sheet once the pact is chosen', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 3');
    const pact = testPatron.pacts![0];
    const before = mechanicsOnSheet(sim, pact.name, pact.mechanics!, 3);
    expect(before).toEqual(all(before, false));
    const e = sim.classFeatureMenu('warlock', 'pact boon').entries.find((x: any) => x.name.startsWith(pact.name));
    expect(sim.chooseClassFeatureOption(e.selection).console).toEqual([]);
    const after = mechanicsOnSheet(sim, pact.name, pact.mechanics!, 3);
    expect(after).toEqual(all(after, true));
  });

  it('puts an invocation\'s mechanics on the sheet once it is chosen', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 5');
    const pactEntry = sim.classFeatureMenu('warlock', 'pact boon').entries.find((x: any) => x.name.startsWith('Pact of the Test'));
    sim.chooseClassFeatureOption(pactEntry.selection);
    for (const inv of (testPatron.invocations ?? []).filter((i) => i.mechanics)) {
      const before = mechanicsOnSheet(sim, inv.name, inv.mechanics!, 5);
      expect(before, `${inv.name} before`).toEqual(all(before, false));
      const e = sim.classFeatureMenu('warlock', 'eldritch invocations').entries.find((x: any) => x.name.startsWith(inv.name));
      expect(sim.chooseClassFeatureOption(e.selection).console).toEqual([]);
      const after = mechanicsOnSheet(sim, inv.name, inv.mechanics!, 5);
      expect(after, `${inv.name} after`).toEqual(all(after, true));
    }
  });
});

describe('generated custom code', () => {
  const choose = (sim: any, feature: string, name: string) => {
    const e = sim.classFeatureMenu('warlock', feature).entries.find((x: any) => x.name.startsWith(name));
    const r = sim.chooseClassFeatureOption(e.selection);
    expect([r.error, ...r.alerts, ...r.console].filter(Boolean)).toEqual([]);
  };
  const clean = (r: any) => expect([r.error, ...r.alerts, ...r.console].filter(Boolean)).toEqual([]);

  it('changes what an attack shows (atkAdd) from the feature\'s level on', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 1');
    const eb = sim.attack('Eldritch Blast');
    clean(eb);
    expect(eb.description).toContain('Target glows (Test Gift)');
  });

  it('changes how an attack is calculated (atkCalc) once the invocation is chosen', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 5');
    const before = sim.attack('Eldritch Blast');
    clean(before);
    expect(before.damage).not.toMatch(/\+2$/);
    choose(sim, 'eldritch invocations', 'Test Spark');
    const after = sim.attack('Eldritch Blast');
    clean(after);
    expect(after.damage).toBe(`${before.damage}+2`);
  });

  it('adds to spell save DCs (spellCalc) from the feature\'s level on, and stops below it', () => {
    const { sim } = imported(testPatron);
    const dc = (level: number) => {
      sim.applyClass(`Test Patron Warlock ${level}`);
      const r = sim.attack('Poison Spray');
      clean(r);
      return Number(r.toHit);
    };
    const at5 = dc(5);
    expect(dc(6)).toBe(at5 + 1);
    expect(dc(5)).toBe(at5);
  });

  it('changes a spell on the spell sheet (spellAdd) from the feature\'s level on, and stops below it', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 13');
    expect(sim.spell('fly').description).not.toContain('Test Mastery');
    sim.applyClass('Test Patron Warlock 14');
    expect(sim.spell('fly').description).toContain('+10 ft (Test Mastery)');
    sim.applyClass('Test Patron Warlock 13');
    expect(sim.spell('fly').description).not.toContain('Test Mastery');
  });

  it('rejects code that is not valid JavaScript before it ever reaches the sheet', () => {
    const bad = { ...testPatron, features: [{ name: 'X', level: 1, description: ['y'], code: { atkCalc: { code: 'if (v.isSpell { output.extraDmg += 1; }', explanation: 'z' } } }] };
    expect(() => SubclassDesignSchema.parse(bad)).toThrow(/not valid JavaScript/);
  });
});

describe('generated feature choices', () => {
  const feature = testPatron.features.find((f) => f.choices)!;
  const featureKey = 'subclassfeature1.1';
  const optionOnSheet = (sim: any, c: NonNullable<typeof feature.choices>[number], r: any) => {
    const parts: Record<string, boolean> = { description: r.classFeatures.includes(c.description[0]) };
    if (c.mechanics) Object.assign(parts, mechanicsOnSheet(sim, c.name, c.mechanics));
    for (const g of c.spells ?? []) {
      parts[`spell ${g.spell}`] = (Object.values(sim.bonusSpells('warlock')).flat() as any[]).some((b) => b.name === c.name && b.selection?.[0] === g.spell.toLowerCase());
    }
    return parts;
  };

  it('offers every option in the Choose Feature menu', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 1');
    const names = sim.classFeatureMenu('warlock', featureKey).entries.map((e: any) => e.name);
    expect(names).toEqual(feature.choices!.map((c) => c.name));
  });

  it('puts the chosen option on the sheet, and swaps it completely when the player chooses another', () => {
    const { sim } = imported(testPatron);
    sim.applyClass('Test Patron Warlock 1');
    for (const chosen of feature.choices!) {
      const e = sim.classFeatureMenu('warlock', featureKey).entries.find((x: any) => x.name === chosen.name);
      const r = sim.chooseClassFeatureOption(e.selection);
      expect([r.error, ...r.alerts, ...r.console].filter(Boolean), `choosing ${chosen.name}`).toEqual([]);
      for (const c of feature.choices!) {
        const seen = optionOnSheet(sim, c, r);
        expect(seen, `${c.name} while ${chosen.name} is chosen`).toEqual(all(seen, c === chosen));
      }
    }
  });
});
