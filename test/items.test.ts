import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmb } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { sheetNames, unknownSheetNames, findSheetEntry } from '../src/wizard/sheetNames.js';
import { CLASS_KEYS } from '../src/classes.js';

const mpmbDir = process.env.MPMB_DIR!;
const fixture = (name: string): SubclassDesign => SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8')));
const clean = (r: any, what: string) => expect([r.error, ...r.alerts, ...r.console].filter(Boolean), what).toEqual([]);
const patron = fixture('test-patron');
const fighter = fixture('test-fighter');

// The same sources the artifact build reads
const names = sheetNames(
  ['.cache/mpmb/v14.2.0/_variables/ListsGear.js', '.cache/mpmb/v14.2.0/_variables/ListsMagicItems.js', '.cache/mpmb/v14.2.0/_variables/ListsFeats.js', '.cache/wotc/v2.1.0/WotC 5e/all_WotC_5e_published.js'].map((f) => fs.readFileSync(f, 'utf8')),
);

describe('the names the sheet knows', () => {
  it('reads the weapons, armor, ammunition, magic items and feats of the sheet and the WotC content', () => {
    expect(findSheetEntry(names, 'weapons', 'Longsword')?.key).toBe('longsword');
    expect(findSheetEntry(names, 'armor', 'Plate')).toBeTruthy();
    expect(findSheetEntry(names, 'ammo', 'Arrows')).toBeTruthy();
    expect(findSheetEntry(names, 'magicItems', 'Bag of Holding')).toBeTruthy();
    expect(findSheetEntry(names, 'feats', 'Alert')).toBeTruthy();
    expect(names.feats.find((f) => f.key === 'magic initiate')?.choices).toContain('wizard');
    expect(Object.values(names).every((l) => l.length > 5)).toBe(true);
  });

  it('finds nothing unknown in the test subclasses, and flags a name or feat choice the sheet does not know', () => {
    for (const k of CLASS_KEYS) expect(unknownSheetNames(fixture(k === 'warlock' ? 'test-patron' : `test-${k}`), names), k).toEqual([]);
    const typo = { ...patron, features: patron.features.map((f) => (f.name === 'Test Mastery' ? { ...f, items: { magicItems: [{ name: 'Bag of Holdin' }], feats: [{ name: 'Magic Initiate', choice: 'barbarian' }] } } : f)) };
    expect(unknownSheetNames(typo, names).map((p) => p.message)).toEqual(['the sheet does not know "Bag of Holdin"', expect.stringMatching(/"barbarian" is not a choice of Magic Initiate/)]);
  });
});

describe('generated items and feats', () => {
  /** What the 1st page and the other item sections show for a feature's items. */
  function itemsOnSheet(sim: any, items: NonNullable<SubclassDesign['features'][number]['items']>): Record<string, boolean> {
    const f = sim.fieldValues();
    const values = Object.entries(f);
    const inField = (re: RegExp, value: string) => values.some(([k, v]) => re.test(k) && String(v) === value);
    const out: Record<string, boolean> = {};
    for (const w of items.weapons ?? []) if (w.selectNow) out[`weapon ${w.name}`] = inField(/^Attack\.\d+\.Weapon Selection$/, w.name);
    for (const w of items.addWeapons ?? []) out[`attack ${w}`] = inField(/^Attack\.\d+\.Weapon Selection$/, w);
    for (const a of items.armor ?? []) if (a.selectNow) out[`armor ${a.name}`] = f['AC Armor Description'] === a.name;
    if (items.shield) out['shield'] = f['AC Shield Bonus Description'] === items.shield.name && Number(f['AC Shield Bonus']) === items.shield.ac;
    for (const a of items.addAmmo ?? []) out[`ammo ${a.name}`] = values.some(([k, v]) => /^AmmoLeftDisplay(\.\d)?\.Name$/.test(k) && v === a.name) && values.some(([k, v]) => /^AmmoLeftDisplay(\.\d)?\.Amount$/.test(k) && Number(v) === a.amount);
    for (const m of items.magicItems ?? []) out[`magic item ${m.name}`] = inField(/^Extra\.Magic Item \d+$/, m.name);
    for (const ft of items.feats ?? []) out[`feat ${ft.name}`] = values.some(([k, v]) => /^Feat Name \d+$/.test(k) && String(v).toLowerCase().startsWith(ft.name.toLowerCase()) && (!ft.choice || String(v).toLowerCase().includes(`[${ft.choice.toLowerCase()}]`)));
    return out;
  }
  const all = (o: Record<string, boolean>, v: boolean) => Object.fromEntries(Object.keys(o).map((k) => [k, v]));

  it('puts each feature\'s items and feats on the sheet from its level on, and takes them off below it', () => {
    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    expect(sim.importScript(renderMpmb(patron))).toEqual({ ok: true, alerts: [], console: [] });
    const withItems = patron.features.filter((f) => f.items);
    expect(withItems.length).toBeGreaterThan(3);
    for (const level of [1, 5, 6, 10, 14, 20, 13, 9, 5, 1]) {
      clean(sim.applyClass(`Test Patron Warlock ${level}`), `level ${level}`);
      for (const f of withItems) {
        const seen = itemsOnSheet(sim, f.items!);
        expect(seen, `${f.name} at level ${level}`).toEqual(all(seen, f.level <= level));
      }
    }
  });

  it('calculates a feature\'s own attack: the class\'s spell attack, and a natural weapon by its other name', () => {
    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    sim.evaluate('Value("Str Mod", 3); Value("Cha Mod", 4);');
    expect(sim.importScript(renderMpmb(patron))).toEqual({ ok: true, alerts: [], console: [] });
    clean(sim.applyClass('Test Patron Warlock 5'), 'warlock 5');
    const bolt = sim.attack('Test Hex Bolt');
    clean(bolt, 'Test Hex Bolt');
    expect([bolt.toHit, bolt.damage]).toEqual(['+7', '1d10']); // Cha 4 + PB 3; no ability to damage

    const f = createMpmbSim({ mpmbDir, withWotc: true });
    // Claws are finesse: the sheet takes the higher of Str and Dex
    f.evaluate('Value("Str", 16); Value("Dex", 10); Value("Str Mod", 3); Value("Dex Mod", 0);');
    expect(f.importScript(renderMpmb(fighter))).toEqual({ ok: true, alerts: [], console: [] });
    const words = fighter.name.replace(/^the\s+/i, '');
    clean(f.applyClass(`${words} Fighter ${fighter.features[0].level}`), 'fighter');
    const claws = f.attack('Test Talons');
    clean(claws, 'Test Talons');
    // The sheet keys a feature's own weapon by its feature, ending in the weapon's name
    expect(f.evaluate('CurrentWeapons.known[0][0]'), 'recognized as Test Claws').toMatch(/-test claws$/);
    expect([claws.toHit, claws.damage]).toEqual(['+5', '1d6+3']); // Str 3 + PB 2, always proficient
  });
});
