import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { renderMpmbV13 } from '../src/render/mpmb-v13.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { clearWork, emptyDraft, emptyFeature, exportScript, loadWork, openScript, problems, saveWork } from '../src/wizard/draft.js';

const mpmbDir = process.env.MPMB_DIR!;
const testPatron: SubclassDesign = JSON.parse(fs.readFileSync(new URL('../examples/test-patron.json', import.meta.url), 'utf8'));
const today = new Date('2026-12-01T12:00:00Z');

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size; } };
}

describe('reopening an exported file', () => {
  it('gives back the full design, and exporting it again gives the same file', () => {
    const file = renderMpmbV13(testPatron, today);
    const opened = openScript(file);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.draft).toEqual(SubclassDesignSchema.parse(testPatron));
    const again = exportScript(opened.draft, today);
    expect(again).toEqual({ ok: true, fileName: 'Warlock - The Test Patron.js', content: file });
  });

  it('still opens after an editor changed the line endings to Windows style', () => {
    const opened = openScript(renderMpmbV13(testPatron, today).replace(/\n/g, '\r\n'));
    expect(opened.ok && opened.draft).toEqual(SubclassDesignSchema.parse(testPatron));
  });

  it('says so when a file was not made by the wizard', () => {
    expect(openScript('AddSubClass("warlock", "x", {});')).toEqual({ ok: false, reason: 'notFromWizard' });
  });

  it('says so when the design in a file is damaged', () => {
    const file = renderMpmbV13(testPatron, today).replace('"schemaVersion": 1', '"schemaVersion": 1,,');
    expect(openScript(file)).toMatchObject({ ok: false, reason: 'damaged' });
  });
});

describe('editing in the wizard', () => {
  // The cumulative test subclass, opened from its file, edited the way the wizard edits, exported and checked in the sheet.
  function editedTestPatron() {
    const opened = openScript(renderMpmbV13(testPatron, today));
    if (!opened.ok) throw new Error('could not open');
    const d = opened.draft;
    const features = d.features.map((f) => (f.name === 'Test Ward' ? { ...f, description: [...f.description, '', 'Edited in the wizard', ''] } : f));
    const at10 = features.findIndex((f) => f.level === 10);
    features.splice(at10 + 1, 0, { ...emptyFeature(10), name: 'Wizard Added', description: ['A feature added in step 3'] });
    return { ...d, concept: 'Bewerkt in de wizard', features };
  }

  it('keeps every part it does not edit, and drops blank lines', () => {
    const r = exportScript(editedTestPatron(), today);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const back = openScript(r.content);
    if (!back.ok) throw new Error('could not reopen');
    const { features, concept, ...rest } = back.draft;
    const { features: origFeatures, concept: _c, ...origRest } = SubclassDesignSchema.parse(testPatron);
    expect(rest).toEqual(origRest);
    expect(concept).toBe('Bewerkt in de wizard');
    expect(features.find((f) => f.name === 'Test Ward')).toEqual({ ...origFeatures.find((f) => f.name === 'Test Ward'), description: [...origFeatures.find((f) => f.name === 'Test Ward')!.description, 'Edited in the wizard'] });
    expect(features.filter((f) => !['Test Ward', 'Wizard Added'].includes(f.name))).toEqual(origFeatures.filter((f) => f.name !== 'Test Ward'));
  });

  it('exports a file that works in the sheet with the WotC content loaded, levels 1 to 20, together with everything else', () => {
    const edited = editedTestPatron();
    const r = exportScript(edited, today);
    if (!r.ok) throw new Error(JSON.stringify(r.problems));
    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    expect(sim.importScript(r.content)).toEqual({ ok: true, alerts: [], console: [] });
    for (let level = 1; level <= 20; level++) {
      const a = sim.applyClass(`Test Patron Warlock ${level}`);
      expect(a.error, `level ${level}`).toBeNull();
      expect(a.alerts, `level ${level}`).toEqual([]);
      expect(a.console, `level ${level}`).toEqual([]);
      for (const f of edited.features) {
        if (f.level <= level) expect(a.classFeatures, `${f.name} at level ${level}`).toContain(f.name);
        else expect(a.classFeatures, `${f.name} not yet at level ${level}`).not.toContain(f.name);
      }
    }
    expect(sim.ClassSubList['warlock-the test patron'].features['subclassfeature10.1'].name).toBe('Wizard Added');
  });
});

describe('what stops the export', () => {
  it('lists what a new, empty subclass still needs, by step', () => {
    expect(problems(emptyDraft()).map((p) => [p.step, p.code])).toEqual([
      [1, 'nameMissing'], [1, 'sourceNameMissing'], [1, 'abbreviationMissing'], [3, 'noFeatures'],
    ]);
  });

  it('names an unnamed feature by its place, and a feature without text by its name', () => {
    const d = { ...emptyDraft(), name: 'X', source: { name: 'Y', abbreviation: 'Y' }, features: [{ ...emptyFeature(6), name: 'Named' }, { ...emptyFeature(6), description: ['text'] }] };
    expect(problems(d)).toEqual([
      { step: 3, code: 'featureTextMissing', level: 6, feature: 'Named' },
      { step: 3, code: 'featureNameMissing', level: 6, position: 2 },
    ]);
  });

  it('checks the abbreviation the way the sheet needs it', () => {
    const d = { ...testPatron, source: { name: 'S', abbreviation: 'My Book' } };
    expect(problems(d)).toEqual([{ step: 1, code: 'abbreviationInvalid' }]);
  });

  it('reports problems in parts this version does not edit, at step 3', () => {
    const d = { ...testPatron, invocations: [{ ...testPatron.invocations![0], prerequisites: { pact: 'Pact of Nothing' } }] };
    expect(problems(d)).toMatchObject([{ step: 3, code: 'other', where: expect.stringContaining('invocations') }]);
  });

  it('accepts the cumulative test subclass as it is', () => {
    expect(problems(testPatron)).toEqual([]);
  });
});

describe('saving in the browser', () => {
  it('keeps the work and the step, and forgets it on request', () => {
    const storage = memoryStorage();
    expect(loadWork(storage)).toBeNull();
    saveWork({ draft: testPatron, step: 3 }, storage);
    expect(loadWork(storage)).toMatchObject({ draft: testPatron, step: 3 });
    clearWork(storage);
    expect(loadWork(storage)).toBeNull();
  });

  it('carries on when the browser blocks storage', () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } } as unknown as Storage;
    expect(() => saveWork({ draft: testPatron, step: 1 }, blocked)).not.toThrow();
    expect(loadWork(blocked)).toBeNull();
  });

  it('ignores saved data it does not recognise', () => {
    const storage = memoryStorage();
    storage.setItem('mpmb-subclass-wizard:draft', '{"draft":{"schemaVersion":99}}');
    expect(loadWork(storage)).toBeNull();
  });
});
