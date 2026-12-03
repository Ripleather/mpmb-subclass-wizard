import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { SubclassDesignSchema } from '../src/design.js';
import { convert, convertPrompt, parseTalk, talkPrompt, textEdited, SCHEMA_TEXT, type FeatureContext } from '../src/wizard/conversation.js';
import { emptyDraft, emptyFeature } from '../src/wizard/draft.js';

const patron = SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL('../examples/test-patron.json', import.meta.url), 'utf8')));

/** A draft of a new warlock subclass with one feature still to discuss, next to the test patron's other parts. */
function context(): FeatureContext {
  const draft = { ...emptyDraft('warlock'), name: 'The Coven', pacts: patron.pacts, features: [emptyFeature(1), { ...emptyFeature(6), name: 'Hag Sight' }] };
  draft.features[0] = { ...draft.features[0], name: 'Coven Curse' };
  return { draft, index: 0, reference: { name: 'the Hexblade', features: [{ name: "Hexblade's Curse", level: 1, text: 'As a bonus action, I curse a creature' }] } };
}
const turns = [{ role: 'builder' as const, text: 'Bonus action vloek, 30 ft, 1 minuut' }, { role: 'claude' as const, text: 'Klaar.' }];
const good = { name: 'Coven Curse', level: 1, description: ['As a bonus action, I curse a creature within 30 ft for 1 minute'], mechanics: { action: 'bonus action' } };

describe('the conversation per feature', () => {
  it('gives Claude the subclass, the reference and the conversation, and asks one question at a time', () => {
    const p = talkPrompt(context(), turns);
    expect(p).toContain('Class: Warlock. Subclass: The Coven.');
    expect(p).toContain('level 1, "Coven Curse"');
    expect(p).toContain('- Level 6, Hag Sight: (no text yet)');
    expect(p).toContain("- Level 1, Hexblade's Curse: As a bonus action, I curse a creature");
    expect(p).toContain('Builder: Bonus action vloek, 30 ft, 1 minuut');
    expect(p).toContain('Ask one question at a time');
    expect(p).not.toContain('export const FeatureSchema');
  });

  it('reads the reply, and only a usable one', () => {
    expect(parseTalk('Sure: {"reply": "Hoe vaak?", "ready": false}')).toEqual({ reply: 'Hoe vaak?', ready: false });
    expect(parseTalk('{"reply": "Klaar", "ready": true}')).toEqual({ reply: 'Klaar', ready: true });
    expect(parseTalk('{"ready": true}')).toBeNull();
    expect(parseTalk('no json')).toBeNull();
  });

  it('sends the full schema and the current parts with the conversion', () => {
    const p = convertPrompt(context(), turns);
    expect(p).toContain(SCHEMA_TEXT);
    expect(SCHEMA_TEXT).not.toMatch(/^import /m);
    expect(p).toContain('"Pact of the Test"');
  });

  it('gives Claude the schema problems back and takes the corrected answer', async () => {
    const prompts: string[] = [];
    const answers = [
      JSON.stringify({ feature: { ...good, mechanics: { action: 'free action' } }, parts: {}, questions: [] }),
      JSON.stringify({ feature: good, parts: { newSpells: [] }, questions: [] }),
    ];
    const out = await convert(context(), turns, async (p) => { prompts.push(p); return answers.shift()!; });
    expect(out.kind).toBe('done');
    expect(prompts[1]).toContain('Your previous answer did not fit the schema');
    expect(prompts[1]).toMatch(/features\.0\.mechanics\.action: /);
    if (out.kind !== 'done') return;
    expect(out.feature.description).toEqual(good.description);
    expect(out.feature.wizard).toEqual({ turns: [], convertedText: good.description, confirmed: false });
  });

  it('keeps the builder\'s name and level, and merges the parts by name', async () => {
    // a warlock's expanded spell list has ten spells; the schema checks that for parts too
    const ten = ['bane', 'bless', 'hold person', 'silence', 'bestow curse', 'fear', 'blight', 'confusion', 'contagion', 'dominate person'];
    const pact = { ...patron.pacts![0], description: ['Changed'] };
    const out = await convert(context(), turns, async () => JSON.stringify({ feature: { ...good, name: 'Other', level: 3 }, parts: { pacts: [pact], expandedSpells: ten }, questions: [] }));
    expect(out.kind).toBe('done');
    if (out.kind !== 'done') return;
    expect([out.feature.name, out.feature.level]).toEqual(['Coven Curse', 1]);
    expect(out.draft.pacts).toHaveLength(patron.pacts!.length);
    expect(out.draft.pacts![0].description).toEqual(['Changed']);
    expect(out.draft.expandedSpells).toEqual(ten);
    expect(out.partsChanged).toEqual(['expandedSpells', 'pacts']);
  });

  it('brings Claude\'s questions back to the conversation', async () => {
    const out = await convert(context(), turns, async () => '{"feature": null, "parts": {}, "questions": ["Welke saving throw?"]}');
    expect(out).toEqual({ kind: 'questions', questions: ['Welke saving throw?'] });
  });

  it('stops after three tries and says what is wrong', async () => {
    let n = 0;
    const out = await convert(context(), turns, async () => { n++; return 'no json'; });
    expect(n).toBe(3);
    expect(out).toEqual({ kind: 'failed', problems: ['the answer is not the JSON asked for'] });
  });

  it('notices when the builder edited the sheet text after the conversion', () => {
    const f = { ...good, wizard: { turns: [], convertedText: good.description } } as any;
    expect(textEdited(f)).toBe(false);
    expect(textEdited({ ...f, description: [...good.description, ''] })).toBe(false);
    expect(textEdited({ ...f, description: ['Other text'] })).toBe(true);
  });
});
