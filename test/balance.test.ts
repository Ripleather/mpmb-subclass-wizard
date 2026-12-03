import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { SubclassDesignSchema } from '../src/design.js';
import { assess, assessPrompt, feedbackAt, fullyAssessed, levelsFrom, parseAssessment, parseSelection, selectPrompt, withFeedback } from '../src/wizard/balance.js';
import type { OfficialSubclass } from '../src/wizard/official.js';

const patron = SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL('../examples/test-patron.json', import.meta.url), 'utf8')));
const sub = (key: string, classLabel: string, name: string, source: string): OfficialSubclass => ({ key, className: classLabel.toLowerCase(), classLabel, name, source, features: [{ name: `${name} feature`, level: 1, text: 'Does a thing' }] });
const official = [sub('warlock-the hexblade', 'Warlock', 'the Hexblade', 'X'), sub('paladin-oath of vengeance', 'Paladin', 'Oath of Vengeance', 'P'), sub('cleric-twilight domain', 'Cleric', 'Twilight Domain', 'T')];

describe('balance feedback', () => {
  it('assesses the levels where the subclass has a feature, from a level on', () => {
    expect(levelsFrom(patron, 1)).toEqual([1, 6, 10, 14]);
    expect(levelsFrom(patron, 6)).toEqual([6, 10, 14]);
  });

  it('lets Claude pick comparable subclasses from the published list, and always keeps the reference', () => {
    const p = selectPrompt(patron, [6, 10, 14], official, official[0]);
    expect(p).toContain('Cleric: Twilight Domain (T)');
    expect(p).toContain("Always include the builder's reference: Warlock: the Hexblade (X).");
    expect(parseSelection('{"subclasses": ["Paladin: Oath of Vengeance (P)", "Made: Up (Z)"]}', official, official[0]).map((s) => s.key)).toEqual(['warlock-the hexblade', 'paladin-oath of vengeance']);
  });

  it('gives the judgement the real sheet text of the selection, the rules of the measure, and the language', () => {
    const p = assessPrompt(patron, [6], official.slice(0, 2), 'nl');
    expect(p).toContain('  Level 1, the Hexblade feature: Does a thing');
    expect(p).toContain('Unearthed Arcana does not count');
    expect(p).toContain('When you are not sure, the verdict is "fine".');
    expect(p).toContain('in Dutch');
  });

  it('reads the judgement: unknown levels are dropped, missing levels count as fine, fine has no text', () => {
    const fb = parseAssessment('{"levels": [{"level": 6, "verdict": "too weak", "feedback": "Te zwak", "comparisons": ["A"], "advice": "Meer"}, {"level": 10, "verdict": "fine", "feedback": "ok hoor"}, {"level": 3, "verdict": "too strong"}]}', [6, 10, 14], patron)!;
    expect(fb.map((f) => [f.level, f.verdict, f.feedback])).toEqual([[6, 'too weak', 'Te zwak'], [10, 'fine', ''], [14, 'fine', '']]);
    expect(parseAssessment('no json', [6], patron)).toBeNull();
  });

  it('drops feedback when the design up to its level changes, and keeps it for changes above it', async () => {
    const out = await assess(patron, 1, official, official[0], 'nl', async (p) => (p.includes('Pick 6 to 10') ? '{"subclasses": []}' : '{"levels": [{"level": 6, "verdict": "too strong", "feedback": "Te sterk", "comparisons": [], "advice": "Minder"}]}'));
    expect(out.kind).toBe('done');
    if (out.kind !== 'done') return;
    const d = withFeedback(patron, out.feedback);
    expect(fullyAssessed(d)).toBe(true);
    expect(feedbackAt(d, 6)?.verdict).toBe('too strong');
    // a change at level 10 leaves level 6 as it was, and takes away 10 and 14
    const changed10 = { ...d, features: d.features.map((f) => (f.level === 10 ? { ...f, description: ['Changed'] } : f)) };
    expect([feedbackAt(changed10, 6)?.verdict, feedbackAt(changed10, 10), feedbackAt(changed10, 14)]).toEqual(['too strong', undefined, undefined]);
    expect(fullyAssessed(changed10)).toBe(false);
    // a change at level 1 takes all of it away
    const changed1 = { ...d, features: d.features.map((f) => (f.level === 1 ? { ...f, description: ['Changed'] } : f)) };
    expect(feedbackAt(changed1, 6)).toBeUndefined();
  });

  it('keeps the feedback small in the design: a fingerprint of what was assessed', async () => {
    const out = await assess(patron, 1, official, undefined, 'en', async (p) => (p.includes('Pick 6 to 10') ? '{"subclasses": ["Cleric: Twilight Domain (T)"]}' : '{"levels": []}'));
    expect(out.kind === 'done' && out.feedback.every((f) => f.basis.length < 16)).toBe(true);
  });
});
