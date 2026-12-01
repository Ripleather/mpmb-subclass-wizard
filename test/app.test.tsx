// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { App } from '../src/web/App.js';
import { renderMpmbV13 } from '../src/render/mpmb-v13.js';
import { openScript } from '../src/wizard/draft.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';

const mpmbDir = process.env.MPMB_DIR!;
const testPatron: SubclassDesign = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../examples/test-patron.json'), 'utf8'));
const officialScripts = [
  fs.readFileSync(path.join(mpmbDir, '_variables/ListsClasses.js'), 'utf8'),
  fs.readFileSync(path.join(mpmbDir, '_variables/ListsSources.js'), 'utf8'),
  fs.readFileSync(process.env.MPMB_WOTC_FILE!, 'utf8'),
];

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size; } };
}

function setup(opts: { storage?: Storage; loadScripts?: () => Promise<string[]>; lang?: 'en' | 'nl' } = {}) {
  const download = vi.fn<(name: string, content: string) => void>();
  const storage = opts.storage ?? memoryStorage();
  const view = render(<App storage={storage} download={download} loadScripts={opts.loadScripts ?? (async () => officialScripts)} lang={opts.lang ?? 'en'} />);
  return { download, storage, view };
}

const type = (label: string | RegExp, value: string, index = 0) => fireEvent.input(screen.getAllByLabelText(label)[index], { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const step = (name: string) => fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: new RegExp(name) }));

async function openFile(content: string, name = 'Warlock - The Test Patron.js') {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  const file = new File([content], name, { type: 'text/javascript' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

afterEach(cleanup);

describe('the wizard', () => {
  it('walks a new subclass through the four steps and only exports once it is complete', async () => {
    const { download } = setup();
    click(/Start a new subclass/);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sketch the subclass');

    click(/Next: Reference/);
    await screen.findByRole('radio', { name: /the Hexblade/ });
    expect((screen.getByRole('radio', { name: /No reference/ }) as HTMLInputElement).checked).toBe(true);
    type('Search', 'nothing like this');
    expect(screen.getByText('No official subclass matches this search.')).toBeTruthy();

    step('Export');
    expect(screen.getByText('The subclass has no name.')).toBeTruthy();
    expect(screen.getByText('The subclass has no features yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Download/ })).toBeNull();

    click(/Go to Sketch/);
    type('Name of the subclass', 'The Coven');
    type('Concept and theme', 'Drie heksen in één patroon');
    type('Source name', 'My Homebrew');
    type('Abbreviation', 'MHB');

    step('Level by level');
    expect(screen.getAllByText('No feature at this level yet.')).toHaveLength(4);
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a feature' })[0]);
    type('Feature name', 'Coven Magic');
    type('Text on the sheet', 'I learn the hex spell\nIt counts as a warlock spell for me');

    step('Export');
    click('Download Warlock - The Coven.js');
    expect(download).toHaveBeenCalledOnce();
    const [fileName, content] = download.mock.calls[0];
    expect(fileName).toBe('Warlock - The Coven.js');
    const back = openScript(content);
    expect(back.ok && back.draft).toMatchObject({
      name: 'The Coven', concept: 'Drie heksen in één patroon', source: { name: 'My Homebrew', abbreviation: 'MHB' },
      features: [{ name: 'Coven Magic', level: 1, description: ['I learn the hex spell', 'It counts as a warlock spell for me'] }],
    });
    expect(back.ok && 'reference' in back.draft).toBe(false);
    expect(screen.getByText('Type "The Coven Warlock 1" in the class field. The sheet shows Coven Magic.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Report a problem' }).getAttribute('href')).toMatch(/^https:\/\/github\.com\/Ripleather\/mpmb-subclass-wizard\/issues\/new\?/);
  });

  it('opens the cumulative test subclass, edits it, and exports a file that works in the sheet', async () => {
    const { download } = setup();
    await openFile(renderMpmbV13(testPatron));
    await screen.findByDisplayValue('The Test Patron');
    expect((screen.getByLabelText('Concept and theme') as HTMLTextAreaElement).value).toBe(testPatron.concept);

    step('Reference');
    const hexblade = (await screen.findByRole('radio', { name: /the Hexblade/ })) as HTMLInputElement;
    expect(hexblade.checked).toBe(true);
    // Balance is judged across classes, so the reference may come from any class
    expect(screen.getByRole('radio', { name: /Twilight Domain.*Cleric/ })).toBeTruthy();
    type('Search', 'stars druid');
    expect(screen.getAllByRole('radio').map((r) => r.closest('label')!.textContent)).toEqual(['No reference', "Circle of the StarsDruid, Tasha's Cauldron of Everything", "the HexbladeWarlock, Xanathar's Guide to Everything"]);
    fireEvent.click(screen.getByRole('radio', { name: /Circle of the Stars/ }));

    step('Level by level');
    // The chosen reference is shown at every level; the druid's level 2 features under level 1, where the warlock has reached them
    const refs = screen.getAllByRole('region', { name: 'Reference: Circle of the Stars' });
    expect(refs).toHaveLength(4);
    expect(refs[0].textContent).toMatch(/Star Map level 2/);
    expect(refs[0].textContent).toMatch(/Starry Form level 2/);
    expect(refs[3].textContent).toMatch(/Full of Stars level 14/);
    const choices = testPatron.features.find((f) => f.choices)!.choices!.length;
    expect(screen.getByText(`Also has, kept as it is: ${choices} choices`)).toBeTruthy();
    expect(screen.getByText(testPatron.pacts!.map((p) => p.name).join(', '))).toBeTruthy();
    expect(screen.getByText(testPatron.invocations!.map((v) => v.name).join(', '))).toBeTruthy();
    const names = screen.getAllByLabelText('Feature name') as HTMLInputElement[];
    const ward = names.findIndex((n) => n.value === 'Test Ward');
    type('Feature name', 'Test Ward Renamed', ward);
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a feature' })[3]);
    const last = screen.getAllByLabelText('Feature name').length - 1;
    type('Feature name', 'Wizard Capstone', last);
    type('Text on the sheet', 'Added at level 14 in the wizard', last);

    step('Export');
    click('Download Warlock - The Test Patron.js');
    const [, content] = download.mock.calls[0];
    const back = openScript(content);
    if (!back.ok) throw new Error('could not reopen');
    const orig = SubclassDesignSchema.parse(testPatron);
    expect(back.draft.reference).toEqual({ key: 'druid-circle of the stars', name: 'Circle of the Stars' });
    expect(back.draft.pacts).toEqual(orig.pacts);
    expect(back.draft.invocations).toEqual(orig.invocations);
    expect(back.draft.newSpells).toEqual(orig.newSpells);
    expect(back.draft.features.find((f) => f.name === 'Test Ward Renamed')).toEqual({ ...orig.features.find((f) => f.name === 'Test Ward'), name: 'Test Ward Renamed' });
    expect(back.draft.features.at(-1)).toEqual({ name: 'Wizard Capstone', level: 14, description: ['Added at level 14 in the wizard'] });

    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    expect(sim.importScript(content)).toEqual({ ok: true, alerts: [], console: [] });
    for (let level = 1; level <= 20; level++) {
      const a = sim.applyClass(`Test Patron Warlock ${level}`);
      expect([a.error, ...a.alerts, ...a.console].filter(Boolean), `level ${level}`).toEqual([]);
      for (const f of back.draft.features) expect(a.classFeatures.includes(f.name), `${f.name} at level ${level}`).toBe(f.level <= level);
    }
  });

  it('refuses a file that was not made with the wizard', async () => {
    setup();
    await openFile('AddSubClass("warlock", "x", {});', 'other.js');
    expect((await screen.findByRole('alert')).textContent).toMatch(/not made with this wizard/);
  });

  it('picks up saved work on the next visit, in the step where the builder left off', async () => {
    const storage = memoryStorage();
    setup({ storage });
    click(/Start a new subclass/);
    type('Name of the subclass', 'The Coven');
    step('Level by level');
    cleanup();

    setup({ storage });
    click(/Continue with The Coven/);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Level by level');
  });

  it('does not let an untouched new subclass replace saved work', () => {
    const storage = memoryStorage();
    setup({ storage });
    click(/Start a new subclass/);
    type('Name of the subclass', 'The Coven');
    click('Close');
    click(/Start a new subclass/);
    click('Close');
    expect(screen.getByRole('button', { name: /Continue with The Coven/ })).toBeTruthy();
  });

  it('offers a retry when the official subclasses cannot be loaded', async () => {
    let fail = true;
    setup({ loadScripts: async () => { if (fail) throw new Error('offline'); return officialScripts; } });
    click(/Start a new subclass/);
    step('Reference');
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be loaded/);
    fail = false;
    click('Try again');
    await screen.findByRole('radio', { name: /the Hexblade/ });
  });

  it('speaks Dutch when asked, and the sheet text stays English', async () => {
    setup({ lang: 'nl' });
    click(/Nieuwe subclass maken/);
    expect(screen.getByText(/In het Engels, zoals de sheet hem toont/)).toBeTruthy();
    click('English');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sketch the subclass');
  });
});
