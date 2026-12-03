import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { SubclassDesignSchema } from '../src/design.js';
import { emptyDraft } from '../src/wizard/draft.js';
import { applyPart, convertPart, convertPartPrompt, partKindsFor, partNotes, recordOrigin, talkPartPrompt } from '../src/wizard/parts.js';

const patron = SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL('../examples/test-patron.json', import.meta.url), 'utf8')));
const draft = () => ({ ...emptyDraft('warlock'), name: 'The Coven', features: patron.features.slice(0, 1), pacts: patron.pacts });
const turns = [{ role: 'builder' as const, text: 'Een invocation: ik zie onzichtbare wezens binnen 30 ft' }, { role: 'claude' as const, text: 'Klaar.' }];
const sight = { name: 'Witch Sight', description: ['I can see invisible creatures within 30 ft'], mechanics: { vision: [{ type: 'See invisible', range: 30 }] } };

describe('the subclass parts', () => {
  it('offers the parts a class can have', () => {
    expect(partKindsFor('warlock')).toEqual(['expandedSpells', 'pacts', 'invocations', 'newSpells', 'companionTemplates']);
    expect(partKindsFor('fighter')).toEqual(['spellcasting', 'newSpells', 'companionTemplates']);
    expect(partKindsFor('cleric')).toEqual(['expandedSpells', 'newSpells', 'companionTemplates']);
  });

  it('tells Claude which part it is about, what it is now and where it came from', () => {
    const d = recordOrigin(draft(), 'Test Gift', { pacts: patron.pacts });
    const p = talkPartPrompt(d, 'pacts', patron.pacts![0].name, turns);
    expect(p).toContain(`a new pact boon, now named "${patron.pacts![0].name}"`);
    expect(p).toContain('It came from the conversation about the feature "Test Gift".');
    expect(p).toContain(JSON.stringify(patron.pacts![0]));
    expect(talkPartPrompt(d, 'invocations', undefined, turns)).toContain('a new eldritch invocation (new)');
    expect(convertPartPrompt(d, 'invocations', undefined, turns)).toContain('one object that fits InvocationSchema');
  });

  it('sets up a new item, with its conversation in its own notes', async () => {
    const out = await convertPart(draft(), 'invocations', undefined, turns, async () => JSON.stringify({ part: sight, questions: [] }));
    expect(out.kind).toBe('done');
    if (out.kind !== 'done') return;
    expect(out.name).toBe('Witch Sight');
    expect(out.draft.invocations?.map((i) => i.name)).toEqual(['Witch Sight']);
    expect(partNotes(out.draft, 'invocations', 'Witch Sight')).toEqual({ turns, convertedText: sight.description, confirmed: false });
  });

  it('gives Claude the problems of this part only, and takes the corrected answer', async () => {
    const answers = [JSON.stringify({ part: ['bless'], questions: [] }), JSON.stringify({ part: patron.expandedSpells, questions: [] })];
    const prompts: string[] = [];
    // another, broken invocation in the draft does not stop the spell list
    const d = { ...draft(), invocations: [{ name: 'Broken', description: [] }] as any };
    const out = await convertPart(d, 'expandedSpells', undefined, turns, async (p) => { prompts.push(p); return answers.shift()!; });
    expect(out.kind).toBe('done');
    expect(prompts[1]).toContain('expandedSpells: Warlock expanded spell lists have 10 spells');
    expect(prompts[1]).not.toContain('invocations.0');
  });

  it('renames an item in place and takes its notes along', () => {
    const d = recordOrigin({ ...draft(), invocations: [sight] }, 'Hag Sight', { invocations: [sight] });
    const { draft: next, name } = applyPart(d, 'invocations', 'Witch Sight', { ...sight, name: 'Hag Eyes' });
    expect(name).toBe('Hag Eyes');
    expect(next.invocations?.map((i) => i.name)).toEqual(['Hag Eyes']);
    expect(partNotes(next, 'invocations', 'Hag Eyes')?.origin).toBe('Hag Sight');
    expect(partNotes(next, 'invocations', 'Witch Sight')).toBeUndefined();
  });

  it('brings questions back to the conversation', async () => {
    expect(await convertPart(draft(), 'newSpells', undefined, turns, async () => '{"part": null, "questions": ["Welke school?"]}')).toEqual({ kind: 'questions', questions: ['Welke school?'] });
  });

  it('remembers which feature a part came from, and keeps the first one', () => {
    let d = recordOrigin(draft(), 'Coven Curse', { newSpells: [{ name: 'Hag Bolt' }], expandedSpells: ['bless'] });
    d = recordOrigin(d, 'Other Feature', { newSpells: [{ name: 'Hag Bolt' }] });
    expect(partNotes(d, 'newSpells', 'Hag Bolt')?.origin).toBe('Coven Curse');
    expect(partNotes(d, 'expandedSpells')?.origin).toBe('Coven Curse');
  });
});
