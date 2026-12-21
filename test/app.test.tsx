// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { App } from '../src/web/App.js';
import { renderMpmb } from '../src/render/mpmb.js';
import { openScript } from '../src/wizard/draft.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';

const mpmbDir = process.env.MPMB_DIR!;
const testPatron: SubclassDesign = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../examples/test-patron.json'), 'utf8'));
const officialScripts = [
  fs.readFileSync(path.join(mpmbDir, '_variables/ListsClasses.js'), 'utf8'),
  fs.readFileSync(path.join(mpmbDir, '_variables/ListsSources.js'), 'utf8'),
  fs.readFileSync(path.join(mpmbDir, '_variables/ListsGear.js'), 'utf8'),
  fs.readFileSync(path.join(mpmbDir, '_variables/ListsSpells.js'), 'utf8'),
  fs.readFileSync(process.env.MPMB_WOTC_FILE!, 'utf8'),
];

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size; } };
}

type Saved = { savedAs: string } | { declined: true };
function setup(opts: { storage?: Storage; loadScripts?: () => Promise<string[]>; lang?: 'en' | 'nl'; askClaude?: (p: string) => Promise<string>; inArtifact?: boolean; declineDownload?: boolean } = {}) {
  const download = vi.fn(async (name: string, _content: string): Promise<Saved> => (opts.declineDownload ? { declined: true } : { savedAs: opts.inArtifact ? name.replace(/\.js$/, '.txt') : name }));
  const storage = opts.storage ?? memoryStorage();
  const view = render(
    <App storage={storage} download={download} loadScripts={opts.loadScripts ?? (async () => officialScripts)} lang={opts.lang ?? 'en'} askClaude={opts.askClaude ?? null} inArtifact={opts.inArtifact} />,
  );
  return { download, storage, view };
}

const type = (label: string | RegExp, value: string, index = 0) => fireEvent.input(screen.getAllByLabelText(label)[index], { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const hitsList = () => within(document.getElementById('reference-hits')!).queryAllByRole('listitem');
const step = (name: string) => fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: new RegExp(name) }));

async function openFile(content: string, name = 'Warlock - The Test Patron.js') {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  const file = new File([content], name, { type: 'text/javascript' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

const BALANCE_KEYS = ['warlock-the hexblade', 'warlock-the fiend', 'warlock-the genie', 'rogue-swashbuckler', 'ranger-gloom stalker', 'druid-circle of the stars', 'paladin-oath of vengeance'];

afterEach(cleanup);

describe('the wizard', () => {
  it('walks a new subclass through the four steps and only exports once it is complete', async () => {
    const { download } = setup();
    click(/Start a new subclass/);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sketch the subclass');

    click(/Next: Reference/);
    await screen.findByLabelText('Search');
    // No reference until the builder picks one, and no long list: hits appear while typing
    expect(screen.getByText(/No reference chosen/)).toBeTruthy();
    expect(document.getElementById('reference-hits')).toBeNull();
    type('Search', 'nothing like this');
    expect(screen.getByText('No official subclass matches this search.')).toBeTruthy();
    type('Search', 'domain');
    expect(hitsList()).toHaveLength(8);
    expect(screen.getByText(/more\. Type more to narrow it down\./)).toBeTruthy();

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
    expect(await screen.findByText('Type "The Coven Warlock 1" in the class field. The sheet shows Coven Magic.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Report a problem' }).getAttribute('href')).toMatch(/^https:\/\/github\.com\/Ripleather\/mpmb-subclass-wizard\/issues\/new\?/);
  });

  it('opens the cumulative test subclass, edits it, and exports a file that works in the sheet', async () => {
    const { download } = setup();
    await openFile(renderMpmb(testPatron));
    await screen.findByDisplayValue('The Test Patron');
    expect((screen.getByLabelText('Concept and theme') as HTMLTextAreaElement).value).toBe(testPatron.concept);

    step('Reference');
    // The chosen reference shows alone, with a way to change it
    expect((await screen.findByText("Warlock, Xanathar's Guide to Everything")).closest('.chosen')!.textContent).toMatch(/the Hexblade/);
    click('Choose another');
    // Balance is judged across classes, so the reference may come from any class
    type('Search', 'twilight');
    expect(screen.getByRole('button', { name: /Twilight Domain.*Cleric/ })).toBeTruthy();
    type('Search', 'stars druid');
    expect(hitsList().map((b) => b.textContent)).toEqual(["Circle of the StarsDruid, Tasha's Cauldron of Everything"]);
    fireEvent.click(screen.getByRole('button', { name: /Circle of the Stars/ }));
    expect(screen.getByText("Druid, Tasha's Cauldron of Everything").closest('.chosen')).toBeTruthy();

    step('Level by level');
    // The chosen reference is shown at every level; the druid's level 2 features under level 1, where the warlock has reached them
    const refs = screen.getAllByRole('region', { name: 'Reference: Circle of the Stars' });
    expect(refs).toHaveLength(4);
    expect(refs[0].textContent).toMatch(/Star Map level 2/);
    expect(refs[0].textContent).toMatch(/Starry Form level 2/);
    expect(refs[3].textContent).toMatch(/Full of Stars level 14/);
    // Each feature with options keeps them; the test warlock has two such features with three options each
    const withChoices = testPatron.features.filter((f) => f.choices);
    expect(withChoices.map((f) => f.choices!.length)).toEqual([3, 3]);
    expect(screen.getAllByText('Also has, kept as it is: 3 choices')).toHaveLength(2);
    // A feature's creatures stay in the design as they are
    expect(screen.getByText(/Also has, kept as it is: .*1 creature, items and feats$/)).toBeTruthy();
    expect(screen.getByText(testPatron.companionTemplates!.map((t) => t.name).join(', '))).toBeTruthy();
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
    await screen.findByText(/Downloaded/);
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

  it('talks a feature through with Claude, sets it up for the sheet, and lets the builder review and confirm it', async () => {
    const prompts: string[] = [];
    let talks = 0;
    const askClaude = async (p: string) => {
      prompts.push(p);
      if (p.includes('Your part in this conversation')) {
        talks++;
        return talks === 1
          ? '{"reply": "Hoe vaak mag je dit doen, en wanneer komt het terug?", "ready": false}'
          : '{"reply": "Als bonus action vervloek je een wezen binnen 30 ft voor 1 minuut, proficiency bonus keer per long rest. Je wapenaanvallen doen dan 1d6 extra necrotic damage tegen dat wezen.", "ready": true}';
      }
      if (p.includes('You turn a conversation')) {
        return JSON.stringify({
          feature: {
            name: 'Coven Curse', level: 1,
            description: ['As a bonus action, I can curse a creature I can see within 30 ft for 1 minute', 'My weapon attacks deal +1d6 necrotic damage to the cursed creature'],
            mechanics: { action: 'bonus action', uses: { count: 'proficiency bonus', recovery: 'long rest' }, attackEffects: [{ attacks: 'weapons', note: '+1d6 necrotic vs. cursed target' }] },
          },
          parts: {},
          questions: [],
        });
      }
      if (p.includes('edited the sheet text')) return '{"differences": ["De tekst noemt 1d8, de sheet rekent met 1d6."]}';
      if (p.includes('First pick what to compare it with')) return JSON.stringify({ keys: BALANCE_KEYS, outliers: ['cleric-twilight domain'] });
      if (p.includes('Give balance feedback')) {
        return JSON.stringify({ findings: [{ level: 1, verdict: 'strong', finding: 'Elke wapenaanval doet 1d6 extra, zonder kosten per aanval.', comparison: "Hexblade's Curse van the Hexblade geeft je proficiency bonus aan damage, één keer per short rest.", advice: 'Beperk de extra damage tot één aanval per beurt.' }] });
      }
      return 'unexpected';
    };
    setup({ askClaude, lang: 'nl' });
    click(/Nieuwe subclass maken/);
    type('Naam van de subclass', 'The Coven');
    step('Per level');
    fireEvent.click(screen.getAllByRole('button', { name: 'Feature toevoegen' })[0]);
    type('Naam van de feature', 'Coven Curse');
    type('Beschrijf de feature in je eigen woorden, in elke taal', 'Als bonus action vervloek ik een wezen binnen 30 ft, 1 minuut lang. Mijn wapens doen dan extra necrotic damage.');
    click('Versturen');
    expect(await screen.findByText('Hoe vaak mag je dit doen, en wanneer komt het terug?')).toBeTruthy();
    expect(prompts[0]).toContain('Builder: Als bonus action vervloek ik een wezen');
    expect(prompts[0]).toContain('level 1, "Coven Curse"');
    type('Je antwoord', 'Proficiency bonus keer per long rest, 1d6 necrotic');
    click('Versturen');
    // Claude is ready, so the wizard sets the feature up with the full schema
    expect(await screen.findByText('Deze feature bevestigen')).toBeTruthy();
    expect(prompts[2]).toContain('export const FeatureSchema');
    expect(prompts[2]).toContain('Builder: Proficiency bonus keer per long rest, 1d6 necrotic');
    const sheetText = screen.getByLabelText('Tekst op de sheet (Engels)') as HTMLTextAreaElement;
    expect(sheetText.value).toBe('As a bonus action, I can curse a creature I can see within 30 ft for 1 minute\nMy weapon attacks deal +1d6 necrotic damage to the cursed creature');
    const automation = screen.getByText('Wat de sheet automatisch doet').nextElementSibling!.textContent;
    expect(automation).toContain('Staat bij de bonus actions op pagina 1.');
    expect(automation).toContain('Gebruik: je proficiency bonus per long rest (Limited Features).');
    expect(automation).toContain('Aanvallen (wapens): notitie "+1d6 necrotic vs. cursed target".');
    // Unchanged text: confirming asks Claude nothing
    click('Deze feature bevestigen');
    expect(await screen.findByText('Bevestigd.')).toBeTruthy();
    // Confirming starts the balance check of this level and up: first the selection, then the judgement with sheet text
    expect(await screen.findByText('Duidelijk sterk')).toBeTruthy();
    expect(prompts).toHaveLength(5);
    expect(prompts[3]).toContain('warlock-the hexblade | the Hexblade | Warlock');
    expect(prompts[4]).toContain("## the Hexblade (Warlock, Xanathar's Guide to Everything)");
    expect(prompts[4]).toContain("Hexblade's Curse");
    expect(prompts[4]).toContain('Judge these levels only: 1.');
    expect(prompts[4]).toContain('in Dutch');
    const balance = screen.getByRole('region', { name: 'Balans op level 1' }).textContent!;
    expect(balance).toContain('Beperk de extra damage tot één aanval per beurt.');
    expect(balance).toContain('Dit is advies. Jij beslist wat je ermee doet.');
    expect(balance).toContain('Buiten de meetlat gelaten als uitschieter: Twilight Domain (Cleric');
    // An edit takes the confirmation away, and the balance feedback of this level lapses with it; confirming then has Claude compare the text with the automation
    type('Tekst op de sheet (Engels)', 'As a bonus action, I can curse a creature I can see within 30 ft for 1 minute\nMy weapon attacks deal +1d8 necrotic damage to the cursed creature');
    click('Deze feature bevestigen');
    expect(await screen.findByText('De tekst noemt 1d8, de sheet rekent met 1d6.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Balans op level 1' })).toBeNull();
    expect(prompts[5]).toContain('+1d8 necrotic damage');
    click('Toch bevestigen');
    expect(await screen.findByText('Bevestigd.')).toBeTruthy();
    // ... and is judged again on the new text
    expect(await screen.findByText('Duidelijk sterk')).toBeTruthy();
    expect(prompts).toHaveLength(8);
    expect(prompts[7]).toContain('+1d8 necrotic damage');
  });

  it('checks the balance of the whole progression once before the download, without ever blocking it', async () => {
    const prompts: string[] = [];
    let usable = false;
    const askClaude = async (p: string) => {
      prompts.push(p);
      if (p.includes('First pick what to compare it with')) return usable ? JSON.stringify({ keys: BALANCE_KEYS, outliers: [] }) : 'no idea';
      if (p.includes('Give balance feedback')) return '{"findings": []}';
      return 'unexpected';
    };
    const { download } = setup({ askClaude, lang: 'nl' });
    await openFile(renderMpmb(SubclassDesignSchema.parse(testPatron)));
    await screen.findByLabelText('Naam van de subclass');
    step('Export');
    // the download waits for the check
    const dl = () => screen.getByRole('button', { name: /^Download/ }) as HTMLButtonElement;
    expect(dl().disabled).toBe(true);
    await screen.findByRole('button', { name: 'Controleer de balans' });
    click('Controleer de balans');
    // no usable answer: say so, offer a retry, and let the builder download anyway
    expect(await screen.findByText(/Claude gaf geen bruikbaar balansoordeel/)).toBeTruthy();
    expect(dl().disabled).toBe(false);
    usable = true;
    click('Opnieuw proberen');
    expect(await screen.findByText('Claude heeft hier geen opmerkingen over de balans.')).toBeTruthy();
    const judged = prompts[prompts.length - 1];
    expect(judged).toContain('Judge the whole progression from level 1 to 20');
    expect(dl().disabled).toBe(false);
    fireEvent.click(dl());
    await screen.findByText(/Gedownload/);
    // the check travels in the file, so a reopened file does not ask again
    const content = download.mock.calls[0][1];
    const reopened = openScript(content);
    expect(reopened.ok && reopened.draft.balance?.whole?.findings).toEqual([]);
  });

  it('discusses the subclass parts on their own, and shows the ones a feature brought along', async () => {
    const prompts: string[] = [];
    const askClaude = async (p: string) => {
      prompts.push(p);
      if (p.includes('Your part in this conversation')) return '{"reply": "Je ziet onzichtbare wezens binnen 30 ft. Klopt dat?", "ready": true}';
      if (p.includes('one object that fits InvocationSchema')) return JSON.stringify({ part: { name: 'Witch Sight', description: ['I can see invisible creatures within 30 ft'], mechanics: { vision: [{ type: 'See invisible', range: 30 }] } }, questions: [] });
      if (p.includes('You turn a conversation about one feature')) {
        return JSON.stringify({
          feature: { name: 'Coven Curse', level: 1, description: ['I learn the Hag Bolt spell'], spells: [{ spell: 'hag bolt', frequency: 'known' }] },
          parts: { newSpells: [{ name: 'Hag Bolt', classes: ['warlock'], level: 1, school: 'Evoc', time: '1 a', range: '60 ft', components: 'V,S', duration: 'Instantaneous', description: 'Spell atk, 3d6 Necrotic dmg', descriptionFull: ['A bolt of necrotic energy.'] }] },
          questions: [],
        });
      }
      return 'unexpected';
    };
    setup({ askClaude, lang: 'nl' });
    click(/Nieuwe subclass maken/);
    type('Naam van de subclass', 'The Coven');
    step('Per level');
    expect(screen.getByRole('heading', { name: 'Onderdelen van de subclass' })).toBeTruthy();
    // a new invocation, discussed on its own
    click('Nieuwe invocation');
    type('Beschrijf het in je eigen woorden, in elke taal', 'Ik zie onzichtbare wezens binnen 30 ft');
    click('Versturen');
    expect(await screen.findByText('Bevestigen')).toBeTruthy();
    expect(prompts[0]).toContain('a new eldritch invocation (new)');
    expect(screen.getByText('See invisible 30 ft.')).toBeTruthy();
    click('Bevestigen');
    expect(await screen.findByText('Bevestigd.')).toBeTruthy();
    expect(screen.getByText('bevestigd')).toBeTruthy();
    // a feature that needs a new spell brings it along; the block shows where it came from
    fireEvent.click(screen.getAllByRole('button', { name: 'Feature toevoegen' })[0]);
    type('Naam van de feature', 'Coven Curse');
    // the feature comes before the parts block, so its message box and button come first
    type('Beschrijf de feature in je eigen woorden, in elke taal', 'Ik leer de spell Hag Bolt', 0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Versturen' })[0]);
    expect(await screen.findByText('uit de feature Coven Curse')).toBeTruthy();
    expect(screen.getByText('Hag Bolt')).toBeTruthy();
    expect(screen.getByText('Nieuwe spells: Hag Bolt.')).toBeTruthy();
  });

  it('checks the examples of own attack code in the review, and holds the download until they match', async () => {
    const code = (damage: number) => ({
      atkCalc: {
        code: 'if (v.isMeleeWeapon) output.extraDmg += 2;',
        explanation: 'My melee weapons deal 2 extra damage',
        examples: [
          { attack: 'Longsword', level: 1, scores: { Str: 16 }, expect: { damageBonusChange: damage } },
          { attack: 'Shortbow', level: 1, expect: { unchanged: true } },
        ],
      },
    });
    let damage = 3;
    const askClaude = async (p: string) => {
      if (p.includes('Your part in this conversation')) return '{"reply": "Melee-wapens doen 2 extra damage.", "ready": true}';
      return JSON.stringify({ feature: { name: 'Coven Fury', level: 1, description: ['My melee weapon attacks deal +2 damage'], code: code(damage) }, parts: {}, questions: [] });
    };
    setup({ askClaude, lang: 'nl' });
    click(/Nieuwe subclass maken/);
    type('Naam van de subclass', 'The Coven');
    type('Naam van de bron', 'Testboek');
    type('Afkorting', 'TB');
    step('Per level');
    fireEvent.click(screen.getAllByRole('button', { name: 'Feature toevoegen' })[0]);
    type('Naam van de feature', 'Coven Fury');
    type('Beschrijf de feature in je eigen woorden, in elke taal', 'Mijn melee-wapens doen 2 extra damage');
    click('Versturen');
    expect(await screen.findByText('Voorbeelden bij eigen aanvalscode, nagerekend')).toBeTruthy();
    const examples = screen.getByText('Voorbeelden bij eigen aanvalscode, nagerekend').parentElement!.textContent!;
    // the example says +3, the code adds 2
    expect(examples).toContain('Longsword, level 1: klopt niet.');
    // a warlock is not proficient with a longsword: Str +3 only
    expect(examples).toContain('Zonder de code: +3, 1d8+3, Slashing (Versatile (1d10))');
    expect(examples).toContain('Met de code: +3, 1d8+5, Slashing (Versatile (1d10))');
    expect(examples).toContain('Damage gaat van 1d8+3 naar 1d8+5; het voorbeeld verwacht +3.');
    expect(examples).toContain('Shortbow, level 1: klopt.');
    step('Export');
    expect(screen.getByText('Coven Fury: het voorbeeld "Longsword" op level 1 klopt niet met wat de code doet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Download/ })).toBeNull();
    // with a correct example the download is free
    damage = 2;
    step('Per level');
    type('Je antwoord', 'Het is +2');
    click('Versturen');
    expect(await screen.findByText('Longsword, level 1:')).toBeTruthy();
    await screen.findAllByText('klopt.', { exact: false });
    step('Export');
    expect(await screen.findByRole('button', { name: /Download/ })).toBeTruthy();
  });

  it('removes a feature only after the builder confirms it', async () => {
    setup({ lang: 'nl' });
    await openFile(renderMpmb(SubclassDesignSchema.parse(testPatron)));
    await screen.findByLabelText('Naam van de subclass');
    step('Per level');
    const count = () => screen.getAllByLabelText('Naam van de feature').length;
    const before = count();
    const first = testPatron.features[0].name;
    fireEvent.click(screen.getAllByRole('button', { name: 'Feature verwijderen' })[0]);
    expect(screen.getByText(`${first} verwijderen? Het gesprek en de tekst gaan mee weg.`)).toBeTruthy();
    expect(count()).toBe(before);
    click('Behouden');
    expect(count()).toBe(before);
    fireEvent.click(screen.getAllByRole('button', { name: 'Feature verwijderen' })[0]);
    click('Ja, verwijderen');
    expect(count()).toBe(before - 1);
    expect((screen.getAllByLabelText('Naam van de feature')[0] as HTMLInputElement).value).not.toBe(first);
  });

  it('says so when Claude gives no usable answer', async () => {
    setup({ askClaude: async () => 'Sorry, I cannot help with that.' });
    click(/Start a new subclass/);
    step('Level by level');
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a feature' })[0]);
    type('Describe the feature in your own words, in any language', 'some text');
    click('Send');
    expect((await screen.findByRole('alert')).textContent).toMatch(/no usable answer/);
  });

  it('offers the conversation only where Claude can be asked', () => {
    setup();
    click(/Start a new subclass/);
    step('Level by level');
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a feature' })[0]);
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    expect(screen.getByLabelText('Text on the sheet')).toBeTruthy();
  });

  it('saves as .txt inside Claude, reopens that file, and reports a cancelled download', async () => {
    const { download } = setup({ inArtifact: true });
    await openFile(renderMpmb(testPatron), 'Warlock - The Test Patron.txt');
    await screen.findByDisplayValue('The Test Patron');
    step('Export');
    click('Download Warlock - The Test Patron.txt');
    expect(download.mock.calls[0][0]).toBe('Warlock - The Test Patron.js');
    expect(await screen.findByText(/Downloaded/)).toBeTruthy();
    cleanup();
    setup({ inArtifact: true, declineDownload: true });
    await openFile(renderMpmb(testPatron), 'Warlock - The Test Patron.txt');
    await screen.findByDisplayValue('The Test Patron');
    step('Export');
    click('Download Warlock - The Test Patron.txt');
    expect(await screen.findByText(/download was cancelled/)).toBeTruthy();
  });

  it('builds a subclass for another class, with its own levels and a feature at another level', async () => {
    const { download } = setup();
    click(/Start a new subclass/);
    fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'artificer' } });
    expect(screen.getByText(/The Artificer is an add-on class/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'cleric' } });
    expect(screen.queryByText(/add-on class/)).toBeNull();
    type('Name of the subclass', 'Test Domain');
    type('Source name', 'Tests');
    type('Abbreviation', 'TST');
    step('Level by level');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.getAttribute('aria-label')).filter(Boolean)).toEqual(['Level 1', 'Level 2', 'Level 6', 'Level 8', 'Level 17']);
    fireEvent.change(screen.getByLabelText('Add a feature at another level'), { target: { value: '5' } });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.getAttribute('aria-label')).filter(Boolean)).toContain('Level 5');
    type('Feature name', 'Fifth Level Gift');
    type('Text on the sheet', 'I gain a gift at 5th level');
    step('Export');
    click('Download Cleric - Test Domain.js');
    await screen.findByText(/Downloaded/);
    expect(screen.getByText('Type "Test Domain Cleric 5" in the class field. The sheet shows Fifth Level Gift.')).toBeTruthy();
    const back = openScript(download.mock.calls[0][1]);
    expect(back.ok && back.draft).toMatchObject({ className: 'cleric', features: [{ name: 'Fifth Level Gift', level: 5 }] });
    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    expect(sim.importScript(download.mock.calls[0][1])).toEqual({ ok: true, alerts: [], console: [] });
    for (const level of [4, 5]) expect(sim.applyClass(`Test Domain Cleric ${level}`).classFeatures.includes('Fifth Level Gift'), `level ${level}`).toBe(level === 5);
  });

  it('opens a subclass with spellcasting, shows what it keeps, and exports it unchanged and working', async () => {
    const fighter: SubclassDesign = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../examples/test-fighter.json'), 'utf8'));
    const { download } = setup();
    await openFile(renderMpmb(fighter), 'Fighter - Test Champion.js');
    await screen.findByDisplayValue('Test Champion');
    step('Level by level');
    expect(screen.getByText('Spellcasting')).toBeTruthy();
    expect(screen.getByText('Intelligence, wizard')).toBeTruthy();
    expect(screen.getByText(/Also has, kept as it is: spells to pick, a note per level, mechanics/)).toBeTruthy();
    step('Export');
    click('Download Fighter - Test Champion.js');
    await screen.findByText(/Downloaded/);
    const back = openScript(download.mock.calls[0][1]);
    if (!back.ok) throw new Error('could not reopen');
    const orig = SubclassDesignSchema.parse(fighter);
    expect(back.draft.spellcasting).toEqual(orig.spellcasting);
    expect(back.draft.features).toEqual(orig.features);
    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    expect(sim.importScript(download.mock.calls[0][1])).toEqual({ ok: true, alerts: [], console: [] });
    expect(sim.applyClass('Test Champion Fighter 3').console).toEqual([]);
    expect(sim.fieldValues()['SpellSlots.CheckboxesSet.lvl1']).toBe(2);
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
    await screen.findByLabelText('Search');
    type('Search', 'hexblade');
    expect(screen.getByRole('button', { name: /the Hexblade/ })).toBeTruthy();
  });

  it('speaks Dutch when asked, and the sheet text stays English', async () => {
    setup({ lang: 'nl' });
    click(/Nieuwe subclass maken/);
    expect(screen.getByText(/In het Engels, zoals de sheet hem toont/)).toBeTruthy();
    click('English');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sketch the subclass');
  });
});
