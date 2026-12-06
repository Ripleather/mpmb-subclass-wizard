import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { checkDesign } from './check-design.js';
import { renderMpmb } from '../src/render/mpmb.js';
import { CLASS_KEYS } from '../src/classes.js';

const fixture = (k: string) => JSON.parse(fs.readFileSync(new URL(`../examples/test-${k === 'warlock' ? 'patron' : k}.json`, import.meta.url), 'utf8'));

describe('the check for any design', () => {
  for (const k of CLASS_KEYS) {
    it(`finds no problems in the ${k} test subclass, on every level and for every option`, () => {
      const r = checkDesign(fixture(k));
      expect(r.problems).toEqual([]);
      expect(r.runs.length).toBeGreaterThan(0);
    });
  }

  it('goes through every option of every choice, every pact, every group of invocations and every extra option', () => {
    expect(checkDesign(fixture('warlock')).runs).toEqual([
      'levels 1-20 and back with Second Test Gift: Dawn',
      'levels 1-20 and back with Second Test Gift: Dusk',
      'levels 1-20 and back with Second Test Gift: Night',
      'each pact boon at level 3',
      'invocations with Pact of the Test',
      'invocations',
      'invocations with Pact of the Chain',
    ]);
    expect(checkDesign(fixture('fighter')).runs.some((r) => r.startsWith('each option of'))).toBe(true);
  });

  // Each fault is made in the script by hand; the check must name it
  const patron = fixture('warlock');
  const script = renderMpmb(patron);
  const faults: [string, (s: string) => string, RegExp][] = [
    ['a later choice that does not follow', (s) => s.replace(/\t\t\tchoiceDependencies : [^\n]*\n/, ''), /level 6: Test Echo: Dawn is shown 0 times/],
    ['missing expertise', (s) => s.replace('["Persuasion", "full"]', '"Persuasion"'), /Test Echo: Dawn does should be on the sheet but is missing: expertise Persuasion/],
    ['a feature one level early', (s) => s.replace(/("subclassfeature6" : \{[\s\S]*?minlevel : )6/, '$15'), /level 5: Test Ward is shown 1 times/],
    ['a note one level early', (s) => s.replace(/(notes from 6" : \{[\s\S]*?minlevel : )6/, '$15'), /level 5: the note "Test Gift \(from 6th level\)" is already there/],
    ['a spell one level early', (s) => s.replace('times : [0, 0, 0, 0, 0, 0, 0, 0, 1', 'times : [0, 0, 0, 0, 0, 0, 0, 1, 1'), /level 8: Test Gift gives Clairvoyance 1 times, the design says 0/],
    ['an option without its feature name', (s) => s.replace('name : "Second Test Gift: Night",', 'name : "Night",'), /Second Test Gift: Night is shown 0 times/],
    ['a text that changes a level late', (s) => s.replace('var from = [1, 6];', 'var from = [1, 7];'), /level 6: Test Gift: the text from level 6 is missing/],
    ['code that fails on the sheet', (s) => s.replace('minlevel : 10,', 'minlevel : 10,\n\t\t\teval : function () { undefinedThing(); },'), /level 10: changing the level: the sheet reports/],
  ];
  for (const [name, change, found] of faults) {
    it(`finds ${name}`, () => {
      const broken = change(script);
      expect(broken).not.toBe(script);
      const r = checkDesign(patron, { script: broken });
      expect(r.problems.some((p) => found.test(p)), r.problems.slice(0, 3).join('\n')).toBe(true);
    });
  }
});
