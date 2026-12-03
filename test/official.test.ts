import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { loadOfficialScripts, OFFICIAL_SOURCES, officialSubclasses } from '../src/wizard/official.js';
import { CLASS_FRAMES, CLASS_KEYS } from '../src/classes.js';
// @ts-expect-error plain JS module
import { WOTC_FOR_SHEET } from '../scripts/fetch-mpmb.mjs';

const mpmbDir = process.env.MPMB_DIR!;
const scripts = [
  fs.readFileSync(path.join(mpmbDir, '_variables/ListsClasses.js'), 'utf8'),
  fs.readFileSync(path.join(mpmbDir, '_variables/ListsSources.js'), 'utf8'),
  fs.readFileSync(process.env.MPMB_WOTC_FILE!, 'utf8'),
];

describe('official subclasses for step 2', () => {
  it('lists every official warlock patron, from the sheet itself and from the WotC content', () => {
    const list = officialSubclasses(scripts, 'warlock');
    expect(list.map((s) => s.key).sort()).toEqual(
      ['warlock-the archfey', 'warlock-the celestial', 'warlock-the fathomless', 'warlock-the fiend', 'warlock-the genie', 'warlock-the great old one', 'warlock-the hexblade', 'warlock-the undead', 'warlock-the undying'].sort(),
    );
    const hexblade = list.find((s) => s.key === 'warlock-the hexblade')!;
    expect(hexblade).toMatchObject({ name: 'the Hexblade', source: 'X', sourceName: "Xanathar's Guide to Everything" });
    expect(hexblade.code).toContain("Hexblade's Curse");
    // The Fiend is in the SRD and the PHB; the book is what a builder recognises
    expect(list.find((s) => s.key === 'warlock-the fiend')).toMatchObject({ name: 'the Fiend', source: 'P', sourceName: "Player's Handbook" });
  });

  it('finds subclasses for each of the 13 classes of version 1', () => {
    for (const cls of ['barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard', 'artificer']) {
      expect(officialSubclasses(scripts, cls).length, cls).toBeGreaterThan(2);
    }
  });

  it('lists the subclasses of all 13 classes in one list, each with its class, and leaves out sidekicks', () => {
    const all = officialSubclasses(scripts);
    const classes = new Set(all.map((s) => s.className));
    expect([...classes].sort()).toEqual(['artificer', 'barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard']);
    expect(all.find((s) => s.key === 'druid-circle of the stars')).toMatchObject({ name: 'Circle of the Stars', classLabel: 'Druid' });
    expect(all.find((s) => s.key === 'warlock-the hexblade')).toMatchObject({ classLabel: 'Warlock' });
    expect(all.length).toBe(new Set(all.map((s) => s.key)).size);
  });

  it('gives each subclass its features with the text the sheet shows, in level order', () => {
    const all = officialSubclasses(scripts);
    const hexblade = all.find((s) => s.key === 'warlock-the hexblade')!;
    expect(hexblade.features.map((f) => [f.level, f.name])).toEqual([[1, "Hexblade's Curse"], [1, 'Hex Warrior'], [6, 'Accursed Specter'], [10, 'Armor of Hexes'], [14, 'Master of Hexes']]);
    expect(hexblade.features[0].text).toMatch(/^As a bonus action, I can curse a creature/);
    expect(hexblade.features[0].text.split('\n').length).toBeGreaterThan(3);
    // The sheet's own SRD subclass
    expect(all.find((s) => s.key === 'warlock-the fiend')!.features[0]).toMatchObject({ level: 1, name: "Dark One's Blessing" });
    // Text the sheet composes per level with code is marked, never guessed
    expect(all.find((s) => s.key === 'ranger-swarmkeeper')!.features.find((f) => f.name === 'Gathered Swarm')).toEqual({ name: 'Gathered Swarm', level: 3, text: '', perLevel: true });
    const features = all.flatMap((s) => s.features);
    expect(features.filter((f) => !f.text && !f.perLevel)).toEqual([]);
    expect(features.filter((f) => f.perLevel).length).toBeLessThan(20);
  });

  it('puts subclass features at the levels most official subclasses of each class use', () => {
    for (const cls of CLASS_KEYS) {
      const subs = officialSubclasses(scripts, cls);
      const count = new Map<number, number>();
      for (const s of subs) for (const l of new Set(s.features.map((f) => f.level))) count.set(l, (count.get(l) ?? 0) + 1);
      const usual = [...count].filter(([, n]) => n * 2 >= subs.length).map(([l]) => l).sort((a, b) => a - b);
      expect(usual, cls).toEqual(CLASS_FRAMES[cls].subclassFeatureLevels);
    }
  });

  it('sorts by name, ignoring "the"', () => {
    const names = officialSubclasses(scripts, 'warlock').map((s) => s.name);
    expect(names[0]).toBe('the Archfey');
    expect(names[names.length - 1]).toBe('the Undying');
  });

  it('reads the code without running it', () => {
    const g = globalThis as { __ran?: boolean };
    const list = officialSubclasses(['globalThis.__ran = true; AddSubClass("warlock", "x", { subname : "X", source : [["Q", 1]] });'], 'warlock');
    expect(list.map((s) => s.name)).toEqual(['X']);
    expect(g.__ran).toBeUndefined();
  });

  it('reads the release that belongs to the sheet version the tests run against', () => {
    const wotc = WOTC_FOR_SHEET['v14.2.0'];
    expect(OFFICIAL_SOURCES.wotc.files[0]).toBe(`https://raw.githubusercontent.com/safety-orange/Imports-for-MPMB-s-Character-Sheet/${wotc.tag}/${encodeURI(wotc.file)}`);
    expect(OFFICIAL_SOURCES.sheet.files.every((f) => f.includes('/v14.2.0/'))).toBe(true);
  });

  it('lets a failed download be tried again', async () => {
    let calls = 0;
    const failing = (async () => {
      calls++;
      return new Response('', { status: 503 });
    }) as typeof fetch;
    await expect(loadOfficialScripts(failing)).rejects.toThrow(/503/);
    const working = (async () => new Response('var x = 1;')) as typeof fetch;
    // classes, sources, weapons and spells from the sheet, and the WotC content
    await expect(loadOfficialScripts(working)).resolves.toHaveLength(5);
    expect(calls).toBe(5);
  });
});
