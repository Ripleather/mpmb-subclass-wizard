import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { SubclassDesignSchema } from '../src/design.js';
import { sheetData } from '../src/calc/sheetData.js';
import { exportScript, codeProblems } from '../src/wizard/draft.js';
import { examplesFor, examplesOf } from '../src/wizard/examplesView.js';

const dir = process.env.MPMB_DIR!;
const data = sheetData([...['ListsSources.js', 'ListsClasses.js', 'ListsGear.js', 'ListsSpells.js'].map((f) => fs.readFileSync(`${dir}/_variables/${f}`, 'utf8')), fs.readFileSync(process.env.MPMB_WOTC_FILE!, 'utf8')]);
const read = (n: string) => SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL(`../examples/${n}.json`, import.meta.url), 'utf8')));
const ready = { state: 'ready' as const, data };

describe('own attack code and the download', () => {
  it('lets a design without own attack code through, whatever the data does', () => {
    const fighter = read('test-fighter');
    expect(examplesFor(fighter, { state: 'loading' })).toBeNull();
    expect(codeProblems(fighter, { state: 'failed' })).toEqual([]);
  });

  it('holds the download while the data loads or when it failed, and frees it when every example matches', () => {
    const patron = read('test-patron');
    expect(exportScript(patron, undefined, { state: 'loading' })).toMatchObject({ ok: false, problems: [{ code: 'examplesLoading' }] });
    expect(exportScript(patron, undefined, { state: 'failed' })).toMatchObject({ ok: false, problems: [{ code: 'examplesUnavailable' }] });
    expect(exportScript(patron, undefined, ready).ok).toBe(true);
  });

  it('holds it for attack code without examples, and for an example that does not match', () => {
    const patron = read('test-patron');
    const gift = patron.features.find((f) => f.name === 'Test Gift')!;
    const noExamples = { ...patron, features: patron.features.map((f) => (f === gift ? { ...f, code: { ...f.code, atkAdd: { ...f.code!.atkAdd!, examples: undefined } } } : f)) };
    expect(codeProblems(noExamples, ready)).toEqual([{ step: 3, code: 'attackCodeUnchecked', owner: 'Test Gift', hook: 'atkAdd' }]);
    const wrong = { ...patron, features: patron.features.map((f) => (f === gift ? { ...f, code: { ...f.code, atkAdd: { ...f.code!.atkAdd!, examples: [{ attack: 'Longsword', level: 3, expect: { description: 'glows' } }] } } } : f)) };
    expect(codeProblems(wrong, ready)).toEqual([{ step: 3, code: 'exampleFails', owner: 'Test Gift', attack: 'Longsword', level: 3 }]);
  });

  it('gives each review the results of its own code', () => {
    const view = examplesFor(read('test-patron'), ready)!;
    expect(view.state).toBe('ready');
    const gift = examplesOf(view, 'Test Gift');
    expect(gift && gift.state === 'ready' && gift.results.map((r) => r.example.attack)).toEqual(['Eldritch Blast', 'Longsword']);
    expect(examplesOf(view, 'Test Ward')).toBeNull();
  });
});
